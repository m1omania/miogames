import { useCallback, useEffect, useMemo, useState } from "react";
import {
  answerMiogamesQuiz,
  fetchMiogamesQuiz,
  type MiogamesQuizQuestionState,
  type MiogamesQuizState,
} from "../api/client";
import type { AuthUser } from "../lib/auth";
import { SolarShell } from "../components/SolarShell";

type Props = {
  user?: AuthUser | null;
  partnerSlug: string;
  onNavigate: (to: string) => void;
  onLogin?: () => void;
  onLogout?: () => void;
  onUserChange?: (user: AuthUser | null) => void;
  onOpenGames?: () => void;
  onBack?: () => void;
};

const LETTERS = ["A", "B", "C", "D", "E", "F"];

function formatEndsAt(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  try {
    return new Intl.DateTimeFormat("ru-RU", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(t));
  } catch {
    return null;
  }
}

export function SolarQuizPage({
  user,
  partnerSlug,
  onNavigate,
  onLogin,
  onLogout,
  onUserChange,
  onOpenGames,
  onBack,
}: Props) {
  const [state, setState] = useState<MiogamesQuizState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [index, setIndex] = useState(0);

  const load = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const next = await fetchMiogamesQuiz(partnerSlug);
      setState(next);
      setIndex((prev) => {
        if (!next.questions.length) return 0;
        return Math.min(prev, next.questions.length - 1);
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить квиз");
    }
  }, [partnerSlug, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const questions = state?.questions || [];
  const question: MiogamesQuizQuestionState | null = questions[index] ?? null;
  const endsLabel = useMemo(() => formatEndsAt(state?.ends_at), [state?.ends_at]);
  const done = Boolean(state && questions.length > 0 && questions.every((q) => q.solved || q.locked));

  async function onPick(q: MiogamesQuizQuestionState, optionIndex: number) {
    if (!user || q.locked || busy) return;
    setBusy(true);
    setFlash(null);
    try {
      const res = await answerMiogamesQuiz(partnerSlug, q.id, optionIndex);
      setFlash(res.message);
      await load();
    } catch (err) {
      setFlash(err instanceof Error ? err.message : "Ошибка ответа");
    } finally {
      setBusy(false);
    }
  }

  function goPrev() {
    setFlash(null);
    setIndex((i) => Math.max(0, i - 1));
  }

  function goNext() {
    setFlash(null);
    setIndex((i) => Math.min(questions.length - 1, i + 1));
  }

  if (!user) {
    return (
      <SolarShell
        user={user}
        activeNav="promo-games"
        onNavigate={onNavigate}
        onLogin={onLogin}
        onLogout={onLogout}
        onUserChange={onUserChange}
        onOpenGames={onOpenGames}
      >
        <h1 className="solar-page-title">Квиз</h1>
        <p className="solar-how-lead">Войдите, чтобы пройти викторину и получить бонусы.</p>
        <button type="button" className="solar-btn solar-btn-yellow" onClick={onLogin}>
          Войти
        </button>
      </SolarShell>
    );
  }

  return (
    <SolarShell
      user={user}
      activeNav="promo-games"
      onNavigate={onNavigate}
      onLogin={onLogin}
      onLogout={onLogout}
      onUserChange={onUserChange}
      onOpenGames={onOpenGames}
    >
      <div className="solar-quiz-head">
        <button
          type="button"
          className="solar-back-link"
          onClick={() => (onBack ? onBack() : onNavigate("/promo/games"))}
        >
          ← К играм
        </button>
        <h1 className="solar-page-title">{state?.partner_name || "Квиз"}</h1>
        {state ? (
          <p className="solar-quiz-meta">
            Решено {state.solved_count} / {state.questions_count}
            {state.earned_total > 0 ? ` · заработано ${state.earned_total} б.` : ""}
            {endsLabel ? ` · до ${endsLabel}` : ""}
          </p>
        ) : null}
      </div>

      {error ? <p className="solar-wallet-msg is-error">{error}</p> : null}
      {flash ? <p className="solar-wallet-msg">{flash}</p> : null}

      {!state ? <p className="solar-how-lead">Загрузка…</p> : null}

      {state && question ? (
        <article
          className={`solar-quiz-card solar-quiz-card--focus${question.solved ? " is-solved" : ""}${
            question.locked && !question.solved ? " is-locked" : ""
          }`}
        >
          <header className="solar-quiz-card-head">
            <span className="solar-wallet-card-tag">
              Вопрос {index + 1} из {questions.length}
            </span>
            <span className="solar-quiz-reward">+{question.reward_credits} б.</span>
          </header>
          <p className="solar-quiz-text">{question.text}</p>
          {question.hint ? <p className="solar-quiz-hint">Где искать: {question.hint}</p> : null}
          <div className="solar-quiz-options" role="group" aria-label={`Варианты вопроса ${index + 1}`}>
            {question.options.map((opt, oi) => (
              <button
                key={`${question.id}-${oi}`}
                type="button"
                className="solar-btn solar-btn-blue-soft solar-quiz-option"
                disabled={question.locked || busy || state.status !== "active"}
                onClick={() => void onPick(question, oi)}
              >
                <strong>{LETTERS[oi] || oi + 1}</strong>
                <span>{opt}</span>
              </button>
            ))}
          </div>
          <p className="solar-quiz-status">
            {question.solved
              ? `Верно · +${question.earned_credits} б.`
              : question.locked
                ? "Попытки закончились"
                : `Попыток осталось: ${question.attempts_left}`}
          </p>

          <div className="solar-quiz-nav">
            <button type="button" className="solar-btn solar-btn-blue-soft" disabled={index <= 0} onClick={goPrev}>
              ← Назад
            </button>
            {index < questions.length - 1 ? (
              <button type="button" className="solar-btn solar-btn-yellow" onClick={goNext}>
                Далее →
              </button>
            ) : (
              <button
                type="button"
                className="solar-btn solar-btn-yellow"
                onClick={() => (onBack ? onBack() : onNavigate("/promo/games"))}
              >
                {done ? "К играм" : "Готово"}
              </button>
            )}
          </div>
        </article>
      ) : null}

      {state && !questions.length ? <div className="solar-empty">В этом квизе пока нет вопросов.</div> : null}
    </SolarShell>
  );
}
