"""Quiz contests: hunt answers on the site, earn credits for correct picks."""

from __future__ import annotations

import json
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.miogames import MiogamesPartner, MiogamesQuizAnswer
from app.models.user import User
from app.schemas.miogames import (
    MiogamesQuizAnswerIn,
    MiogamesQuizAnswerOut,
    MiogamesQuizConfigIn,
    MiogamesQuizQuestionPublicOut,
    MiogamesQuizStateOut,
)
from app.services import credits_service


def validate_and_dump_quiz(config: MiogamesQuizConfigIn | None, *, theme: str) -> str | None:
    if theme != "quiz":
        return None
    if config is None or not config.questions:
        raise HTTPException(status_code=400, detail="Для квиза нужны вопросы (5–10)")
    n = len(config.questions)
    if n < 1 or n > 20:
        raise HTTPException(status_code=400, detail="В квизе от 1 до 20 вопросов")
    seen: set[str] = set()
    payload: dict[str, Any] = {
        "attempts_per_question": int(config.attempts_per_question),
        "questions": [],
    }
    for q in config.questions:
        qid = (q.id or "").strip()
        if not qid or qid in seen:
            raise HTTPException(status_code=400, detail="У каждого вопроса должен быть уникальный id")
        seen.add(qid)
        opts = [str(o).strip()[:200] for o in (q.options or []) if str(o).strip()]
        if len(opts) < 2:
            raise HTTPException(status_code=400, detail=f"Вопрос {qid}: минимум 2 варианта")
        if q.correct_index < 0 or q.correct_index >= len(opts):
            raise HTTPException(status_code=400, detail=f"Вопрос {qid}: неверный correct_index")
        payload["questions"].append(
            {
                "id": qid[:64],
                "text": q.text.strip()[:500],
                "options": opts,
                "correct_index": int(q.correct_index),
                "hint": (q.hint or "").strip()[:240],
                "reward_credits": max(1, int(q.reward_credits)),
            }
        )
    return json.dumps(payload, ensure_ascii=False)


def _load_config(partner: MiogamesPartner) -> dict[str, Any]:
    raw = (getattr(partner, "quiz_config", None) or "").strip()
    if not raw:
        raise HTTPException(status_code=400, detail="У этого состязания нет квиза")
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=500, detail="Повреждён конфиг квиза") from exc
    if not isinstance(data, dict) or not isinstance(data.get("questions"), list):
        raise HTTPException(status_code=500, detail="Повреждён конфиг квиза")
    return data


def _attempts_cap(cfg: dict[str, Any]) -> int:
    return max(1, min(5, int(cfg.get("attempts_per_question") or 1)))


def get_quiz_state(db: Session, partner: MiogamesPartner, user: User) -> MiogamesQuizStateOut:
    if (partner.theme or "").strip().lower() != "quiz":
        raise HTTPException(status_code=400, detail="Это не квиз")
    if partner.status not in ("active", "settled"):
        raise HTTPException(status_code=400, detail="Квиз недоступен")

    cfg = _load_config(partner)
    cap = _attempts_cap(cfg)
    rows = list(
        db.scalars(
            select(MiogamesQuizAnswer).where(
                MiogamesQuizAnswer.partner_id == partner.id,
                MiogamesQuizAnswer.user_id == user.id,
            )
        ).all()
    )
    by_q: dict[str, list[MiogamesQuizAnswer]] = {}
    for r in rows:
        by_q.setdefault(r.question_id, []).append(r)

    public: list[MiogamesQuizQuestionPublicOut] = []
    earned_total = 0
    solved_count = 0
    for q in cfg["questions"]:
        qid = str(q.get("id") or "")
        attempts = sorted(by_q.get(qid, []), key=lambda a: int(a.attempt_no))
        used = len(attempts)
        solved = any(int(a.correct) == 1 for a in attempts)
        earned = sum(int(a.credits_awarded or 0) for a in attempts)
        earned_total += earned
        if solved:
            solved_count += 1
        locked = solved or used >= cap or partner.status != "active"
        public.append(
            MiogamesQuizQuestionPublicOut(
                id=qid,
                text=str(q.get("text") or ""),
                options=[str(o) for o in (q.get("options") or [])],
                hint=str(q.get("hint") or ""),
                reward_credits=int(q.get("reward_credits") or 0),
                attempts_used=used,
                attempts_left=max(0, cap - used) if not solved else 0,
                solved=solved,
                locked=locked,
                earned_credits=earned,
            )
        )

    return MiogamesQuizStateOut(
        partner_slug=partner.slug,
        partner_name=partner.name,
        status=str(partner.status or ""),
        attempts_per_question=cap,
        questions=public,
        earned_total=earned_total,
        solved_count=solved_count,
        questions_count=len(public),
        pool_remaining=max(0, int(partner.pool_value or 0)),
    )


def submit_answer(
    db: Session,
    partner: MiogamesPartner,
    user: User,
    payload: MiogamesQuizAnswerIn,
) -> MiogamesQuizAnswerOut:
    if (partner.theme or "").strip().lower() != "quiz":
        raise HTTPException(status_code=400, detail="Это не квиз")
    if partner.status != "active":
        raise HTTPException(status_code=400, detail="Квиз уже завершён")

    cfg = _load_config(partner)
    cap = _attempts_cap(cfg)
    qid = (payload.question_id or "").strip()
    question = next((q for q in cfg["questions"] if str(q.get("id")) == qid), None)
    if question is None:
        raise HTTPException(status_code=404, detail="Вопрос не найден")

    opts = list(question.get("options") or [])
    if payload.option_index < 0 or payload.option_index >= len(opts):
        raise HTTPException(status_code=400, detail="Неверный вариант ответа")

    prior = list(
        db.scalars(
            select(MiogamesQuizAnswer).where(
                MiogamesQuizAnswer.partner_id == partner.id,
                MiogamesQuizAnswer.user_id == user.id,
                MiogamesQuizAnswer.question_id == qid,
            )
        ).all()
    )
    if any(int(a.correct) == 1 for a in prior):
        raise HTTPException(status_code=400, detail="Вопрос уже решён")
    if len(prior) >= cap:
        raise HTTPException(status_code=400, detail="Попытки закончились")

    attempt_no = len(prior) + 1
    correct = int(payload.option_index) == int(question.get("correct_index"))
    reward = max(1, int(question.get("reward_credits") or 1))
    awarded = 0
    if correct:
        remaining = max(0, int(partner.pool_value or 0))
        if remaining <= 0:
            raise HTTPException(status_code=409, detail="Пул наград исчерпан")
        awarded = min(reward, remaining)
        partner.pool_value = float(remaining - awarded)
        db.add(partner)
        credits_service.grant_credits(
            db,
            user,
            amount=awarded,
            reason="quiz_correct",
            note=f"Квиз {partner.slug}: {qid}",
            idempotency_key=f"quiz:{partner.id}:{user.id}:{qid}",
        )

    row = MiogamesQuizAnswer(
        partner_id=partner.id,
        user_id=user.id,
        question_id=qid,
        attempt_no=attempt_no,
        option_index=int(payload.option_index),
        correct=1 if correct else 0,
        credits_awarded=awarded,
    )
    db.add(row)
    db.commit()
    db.refresh(partner)

    used = attempt_no
    left = max(0, cap - used)
    locked = correct or left == 0
    msg = (
        f"Верно! +{awarded} б."
        if correct
        else ("Неверно. Попытки закончились." if locked else "Неверно. Есть ещё попытка.")
    )
    return MiogamesQuizAnswerOut(
        question_id=qid,
        correct=correct,
        credits_awarded=awarded,
        attempts_used=used,
        attempts_left=0 if correct else left,
        solved=correct,
        locked=locked,
        balance=credits_service.get_balance(db, user),
        pool_remaining=max(0, int(partner.pool_value or 0)),
        message=msg,
    )
