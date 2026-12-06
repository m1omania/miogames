import { useCallback, useEffect, useState } from "react";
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

export function SolarQuizPage({
  user,
  partnerSlug,
  onNavigate,
  onLogin, onLogout, onUserChange,
  onOpenGames,
  onBack,
}: Props) {
  const [state, setState] = useState<MiogamesQuizState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      setState(await fetchMiogamesQuiz(partnerSlug));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить квиз");
    }
  }, [partnerSlug, user]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onPick(q: MiogamesQuizQuestionState, optionIndex: number) {
    if (!user || q.locked || busyId) return;
    setBusyId(q.id);
    setFlash(null);
    try {
      const res = await answerMiogamesQuiz(partnerSlug, q.id, optionIndex);
      setFlash(res.message);
      await load();
    } catch (err) {
      setFlash(err instanceof Error ? err.message : "Ошибка ответа");
    } finally {
      setBusyId(null);
    }
  }

  if (!user) {
    return (
      <SolarShell user={user} activeNav="promo-games" onNavigate={onNavigate} onLogin={onLogin}
      onLogout={onLogout}
      onUserChange={onUserChange} onOpenGames={onOpenGames}>
        <h1 className="solar-page-title">Квиз</h1>
        <p className="solar-how-lead">Войдите, чтобы пройти викторину и получить бонусы.</p>
        <button type="button" className="solar-btn solar-btn-yellow" onClick={onLogin}>
          Войти
        </button>
      </SolarShell>
    );
  }

  return (
    <SolarShell user={user} activeNav="promo-games" onNavigate={onNavigate} onLogin={onLogin}
      onLogout={onLogout}
      onUserChange={onUserChange} onOpenGames={onOpenGames}>
      <div className="solar-quiz-head">
        <button type="button" className="solar-back-link" onClick={() => (onBack ? onBack() : onNavigate("/promo/games"))}>
          ← К играм
        </button>
        <h1 className="solar-page-title">{state?.partner_name || "Квиз"}</h1>
        <p className="solar-how-lead">
          Ищите ответы в материалах сайта. За верный ответ — бонусы на кошелёк.
        </p>
        {state ? (
          <p className="solar-quiz-meta">
            Решено {state.solved_count} / {state.questions_count} · заработано {state.earned_total} б. · в пуле{" "}
            {state.pool_remaining} б.
          </p>
        ) : null}
      </div>

      {error ? <p className="solar-wallet-msg is-error">{error}</p> : null}
      {flash ? <p className="solar-wallet-msg">{flash}</p> : null}

      <div className="solar-quiz-list">
        {(state?.questions || []).map((q, idx) => (
          <article key={q.id} className={`solar-quiz-card${q.solved ? " is-solved" : ""}${q.locked && !q.solved ? " is-locked" : ""}`}>
            <header className="solar-quiz-card-head">
              <span className="solar-wallet-card-tag">Вопрос {idx + 1}</span>
              <span className="solar-quiz-reward">+{q.reward_credits} б.</span>
            </header>
            <p className="solar-quiz-text">{q.text}</p>
            {q.hint ? <p className="solar-quiz-hint">Где искать: {q.hint}</p> : null}
            <div className="solar-quiz-options" role="group" aria-label={`Варианты вопроса ${idx + 1}`}>
              {q.options.map((opt, oi) => (
                <button
                  key={`${q.id}-${oi}`}
                  type="button"
                  className="solar-btn solar-btn-blue-soft solar-quiz-option"
                  disabled={q.locked || busyId === q.id || state?.status !== "active"}
                  onClick={() => void onPick(q, oi)}
                >
                  <strong>{LETTERS[oi] || oi + 1}</strong>
                  <span>{opt}</span>
                </button>
              ))}
            </div>
            <p className="solar-quiz-status">
              {q.solved
                ? `Верно · +${q.earned_credits} б.`
                : q.locked
                  ? "Попытки закончились"
                  : `Попыток осталось: ${q.attempts_left}`}
            </p>
          </article>
        ))}
      </div>
    </SolarShell>
  );
}
