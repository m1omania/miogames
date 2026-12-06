import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  answerMiogamesQuiz,
  fetchMiogamesQuiz,
  type MiogamesQuizQuestionState,
  type MiogamesQuizState,
} from "../api/client";
import type { AuthUser } from "../lib/auth";
import { SolarShell } from "../components/SolarShell";
import { formatSolarUsd } from "../lib/solarHost";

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

type Phase = "loading" | "intro" | "play" | "results";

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

function firstOpenIndex(questions: MiogamesQuizQuestionState[]): number {
  const i = questions.findIndex((q) => !q.locked);
  return i >= 0 ? i : Math.max(0, questions.length - 1);
}

function isFinished(questions: MiogamesQuizQuestionState[]): boolean {
  return questions.length > 0 && questions.every((q) => q.solved || q.locked);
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
  const [phase, setPhase] = useState<Phase>("loading");
  const [index, setIndex] = useState(0);
  const [lastCorrect, setLastCorrect] = useState<boolean | null>(null);

  const goGames = () => (onBack ? onBack() : onNavigate("/promo/games"));

  const load = useCallback(async () => {
    if (!user) return null;
    setError(null);
    try {
      const next = await fetchMiogamesQuiz(partnerSlug);
      setState(next);
      return next;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить квиз");
      return null;
    }
  }, [partnerSlug, user]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const next = await load();
      if (cancelled || !next) {
        if (!cancelled) setPhase("loading");
        return;
      }
      if (!next.questions.length) {
        setPhase("intro");
        return;
      }
      if (isFinished(next.questions)) {
        setIndex(0);
        setPhase("results");
        return;
      }
      setIndex(firstOpenIndex(next.questions));
      setPhase("intro");
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  const questions = state?.questions || [];
  const question: MiogamesQuizQuestionState | null = questions[index] ?? null;
  const endsLabel = useMemo(() => formatEndsAt(state?.ends_at), [state?.ends_at]);
  const correctCount = state?.solved_count ?? 0;
  const totalCount = state?.questions_count ?? questions.length;
  const earnedTotal = state?.earned_total ?? 0;
  const maxPossible = useMemo(
    () => questions.reduce((sum, q) => sum + Math.max(0, q.reward_credits), 0),
    [questions],
  );

  function startQuiz() {
    if (!state?.questions.length) return;
    setFlash(null);
    setLastCorrect(null);
    setIndex(firstOpenIndex(state.questions));
    setPhase("play");
  }

  async function onPick(q: MiogamesQuizQuestionState, optionIndex: number) {
    if (!user || q.locked || busy || state?.status !== "active") return;
    setBusy(true);
    setFlash(null);
    setLastCorrect(null);
    try {
      const res = await answerMiogamesQuiz(partnerSlug, q.id, optionIndex);
      setFlash(res.message);
      setLastCorrect(res.correct);
      const next = await load();
      if (next && isFinished(next.questions)) {
        // Stay on question briefly with feedback; user taps «К результату».
      }
    } catch (err) {
      setFlash(err instanceof Error ? err.message : "Ошибка ответа");
      setLastCorrect(null);
    } finally {
      setBusy(false);
    }
  }

  function continueAfterAnswer() {
    setFlash(null);
    setLastCorrect(null);
    if (!state) return;
    if (isFinished(state.questions)) {
      setPhase("results");
      return;
    }
    const nextOpen = state.questions.findIndex((q, i) => i > index && !q.locked);
    if (nextOpen >= 0) {
      setIndex(nextOpen);
      return;
    }
    const fallback = firstOpenIndex(state.questions);
    if (fallback !== index && !state.questions[fallback]?.locked) {
      setIndex(fallback);
      return;
    }
    setPhase("results");
  }

  const shell = (children: ReactNode) => (
    <SolarShell
      user={user}
      activeNav="promo-games"
      onNavigate={onNavigate}
      onLogin={onLogin}
      onLogout={onLogout}
      onUserChange={onUserChange}
      onOpenGames={onOpenGames}
    >
      {children}
    </SolarShell>
  );

  if (!user) {
    return shell(
      <>
        <h1 className="solar-page-title">Квиз</h1>
        <p className="solar-how-lead">Войдите, чтобы пройти викторину и получить бонусы.</p>
        <button type="button" className="solar-btn solar-btn-yellow" onClick={onLogin}>
          Войти
        </button>
      </>,
    );
  }

  if (phase === "loading" || (!state && !error)) {
    return shell(
      <>
        <button type="button" className="solar-back-link" onClick={goGames}>
          ← К играм
        </button>
        <p className="solar-how-lead">Загрузка…</p>
      </>,
    );
  }

  if (error && !state) {
    return shell(
      <>
        <button type="button" className="solar-back-link" onClick={goGames}>
          ← К играм
        </button>
        <p className="solar-wallet-msg is-error">{error}</p>
        <button type="button" className="solar-btn solar-btn-yellow" onClick={() => void load()}>
          Повторить
        </button>
      </>,
    );
  }

  if (phase === "intro" && state) {
    const resumed = questions.some((q) => q.attempts_used > 0 || q.solved);
    return shell(
      <div className="solar-quiz-stage">
        <button type="button" className="solar-back-link" onClick={goGames}>
          ← К играм
        </button>
        <div className="solar-quiz-intro">
          <p className="solar-quiz-kicker">Квиз</p>
          <h1 className="solar-page-title">{state.partner_name}</h1>
          <p className="solar-how-lead">
            Ищите ответы в материалах сайта. За каждый верный ответ начисляются бонусы.
          </p>
          <ul className="solar-quiz-facts">
            <li>
              <span>Вопросов</span>
              <strong>{state.questions_count}</strong>
            </li>
            <li>
              <span>Попыток на вопрос</span>
              <strong>{state.attempts_per_question}</strong>
            </li>
            {endsLabel ? (
              <li>
                <span>До</span>
                <strong>{endsLabel}</strong>
              </li>
            ) : null}
            {maxPossible > 0 ? (
              <li>
                <span>Максимум</span>
                <strong>{formatSolarUsd(maxPossible)}</strong>
              </li>
            ) : null}
          </ul>
          {state.status !== "active" ? (
            <p className="solar-wallet-msg is-error">Квиз уже завершён.</p>
          ) : null}
          <div className="solar-quiz-intro-actions">
            {questions.length === 0 ? (
              <p className="solar-how-lead">Вопросы ещё не добавлены.</p>
            ) : state.status !== "active" && isFinished(questions) ? (
              <button type="button" className="solar-btn solar-btn-yellow" onClick={() => setPhase("results")}>
                Смотреть результат
              </button>
            ) : (
              <button
                type="button"
                className="solar-btn solar-btn-yellow"
                disabled={state.status !== "active"}
                onClick={startQuiz}
              >
                {resumed ? "Продолжить" : "Начать"}
              </button>
            )}
          </div>
        </div>
      </div>,
    );
  }

  if (phase === "results" && state) {
    return shell(
      <div className="solar-quiz-stage">
        <button type="button" className="solar-back-link" onClick={goGames}>
          ← К играм
        </button>
        <div className="solar-quiz-results">
          <p className="solar-quiz-kicker">Готово</p>
          <h1 className="solar-page-title">Результат</h1>
          <p className="solar-how-lead">{state.partner_name}</p>
          <div className="solar-quiz-scoreboard" aria-label="Итог квиза">
            <div className="solar-quiz-score">
              <strong>
                {correctCount}
                <span> / {totalCount}</span>
              </strong>
              <span>верных ответов</span>
            </div>
            <div className="solar-quiz-score">
              <strong>{formatSolarUsd(earnedTotal)}</strong>
              <span>бонусных $</span>
            </div>
          </div>
          <p className="solar-quiz-results-note">
            {correctCount === totalCount && totalCount > 0
              ? "Отлично — все ответы верные."
              : correctCount === 0
                ? "В этот раз без верных ответов. Загляните в материалы и попробуйте другой квиз."
                : "Часть ответов верная — бонусы уже на кошельке."}
          </p>
          <div className="solar-quiz-intro-actions">
            <button type="button" className="solar-btn solar-btn-yellow" onClick={() => onNavigate("/wallet")}>
              В кошелёк
            </button>
            <button type="button" className="solar-btn solar-btn-blue-soft" onClick={goGames}>
              К играм
            </button>
          </div>
        </div>
      </div>,
    );
  }

  // play
  const answered = Boolean(question && (question.solved || question.locked));
  const finishedNow = Boolean(state && isFinished(state.questions));

  return shell(
    <div className="solar-quiz-stage">
      <button type="button" className="solar-back-link" onClick={goGames}>
        ← К играм
      </button>
      <div className="solar-quiz-play-head">
        <h1 className="solar-page-title solar-page-title--sm">{state?.partner_name || "Квиз"}</h1>
        <p className="solar-quiz-meta">
          Вопрос {Math.min(index + 1, questions.length)} из {questions.length}
          {endsLabel ? ` · до ${endsLabel}` : ""}
        </p>
        <div className="solar-quiz-progress" aria-hidden>
          <span style={{ width: `${questions.length ? ((index + 1) / questions.length) * 100 : 0}%` }} />
        </div>
      </div>

      {error ? <p className="solar-wallet-msg is-error">{error}</p> : null}
      {flash ? (
        <p className={`solar-wallet-msg${lastCorrect === false ? " is-error" : ""}`}>{flash}</p>
      ) : null}

      {question ? (
        <article
          className={`solar-quiz-card solar-quiz-card--focus${question.solved ? " is-solved" : ""}${
            question.locked && !question.solved ? " is-locked" : ""
          }`}
        >
          <header className="solar-quiz-card-head">
            <span className="solar-wallet-card-tag">Вопрос {index + 1}</span>
            <span className="solar-quiz-reward">{formatSolarUsd(question.reward_credits, { plus: true })}</span>
          </header>
          <p className="solar-quiz-text">{question.text}</p>
          {question.hint ? <p className="solar-quiz-hint">Где искать: {question.hint}</p> : null}
          <div className="solar-quiz-options" role="group" aria-label={`Варианты вопроса ${index + 1}`}>
            {question.options.map((opt, oi) => (
              <button
                key={`${question.id}-${oi}`}
                type="button"
                className="solar-btn solar-btn-blue-soft solar-quiz-option"
                disabled={answered || busy || state?.status !== "active"}
                onClick={() => void onPick(question, oi)}
              >
                <strong>{LETTERS[oi] || oi + 1}</strong>
                <span>{opt}</span>
              </button>
            ))}
          </div>
          {!answered ? (
            <p className="solar-quiz-status">Попыток осталось: {question.attempts_left}</p>
          ) : (
            <p className="solar-quiz-status">
              {question.solved
                ? `Верно · ${formatSolarUsd(question.earned_credits, { plus: true })}`
                : "Неверно · попытки закончились"}
            </p>
          )}

          <div className="solar-quiz-nav">
            <span />
            {answered ? (
              <button type="button" className="solar-btn solar-btn-yellow" onClick={continueAfterAnswer}>
                {finishedNow ? "К результату" : "Далее →"}
              </button>
            ) : (
              <span className="solar-quiz-nav-hint">Выберите ответ</span>
            )}
          </div>
        </article>
      ) : (
        <div className="solar-empty">Нет вопросов</div>
      )}
    </div>,
  );
}
