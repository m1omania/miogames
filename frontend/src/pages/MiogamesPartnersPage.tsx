import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  ApiError,
  checkMiogamesPartnerSlug,
  createMiogamesPartner,
  getCredits,
  uploadMiogamesPartnerLogo,
} from "../api/client";
import { MiogamesContestTerms } from "../components/MiogamesContestTerms";
import type { AuthUser } from "../lib/auth";
import { useAuthGate } from "../lib/authGate";
import { isMiogamesWebBrowser } from "../lib/telegramAuth";
import {
  DEFAULT_DRAIN_DENSITY,
  MIOGAMES_GUARANTEED_FLOOR_ENABLED,
  MIOGAMES_PARTNER_THEMES,
  SOLAR_PROMO_GAME_THEMES,
  computeDrainMetrics,
  formatCreditsAmount,
  formatDrainDurationHours,
  readMiogamesRef,
  rememberMiogamesRef,
  type PartnerTheme,
} from "../lib/miogames";
import { isSolarHost } from "../lib/solarHost";
import { lockDocumentScroll, resetMobileViewport } from "../lib/mobileViewport";
import { slugifyContestName } from "../lib/slugify";

const MIN_POOL = 100;
const MAX_POOL = 10_000_000;
/** Keep in sync with backend LOGO_MAX_BYTES. */
const LOGO_MAX_BYTES = 2 * 1024 * 1024;
const LOGO_ACCEPT = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
/** Presets in hours (backend accepts duration_minutes up to 90 days). */
const DURATION_HOUR_PRESETS = [1, 3, 6, 12, 24, 72, 168, 336, 720] as const;
const DEFAULT_DURATION_HOURS = 168; // 7 days
const MAX_DURATION_HOURS = 90 * 24;

function durationHoursLabel(hours: number): string {
  const h = Math.max(1, Math.floor(hours) || 1);
  if (h < 24) {
    if (h === 1) return "1 час";
    if (h >= 2 && h <= 4) return `${h} часа`;
    return `${h} часов`;
  }
  const days = Math.floor(h / 24);
  const rem = h % 24;
  let dayPart = "";
  if (days === 1) dayPart = "1 день";
  else if (days >= 2 && days <= 4) dayPart = `${days} дня`;
  else dayPart = `${days} дней`;
  if (rem <= 0) return dayPart;
  if (rem === 1) return `${dayPart} 1 час`;
  if (rem >= 2 && rem <= 4) return `${dayPart} ${rem} часа`;
  return `${dayPart} ${rem} часов`;
}

function clampDurationHours(raw: number): number {
  return Math.max(1, Math.min(MAX_DURATION_HOURS, Math.floor(Number(raw) || 1)));
}

/** Floor step kept in source for another game; filtered out while disabled. */
const ALL_STEPS = [
  { id: "theme", title: "Герой" },
  { id: "name", title: "Название" },
  { id: "description", title: "Описание" },
  { id: "logo", title: "Логотип" },
  { id: "questions", title: "Вопросы" },
  { id: "pool", title: "Сумма пула" },
  { id: "guaranteed", title: "Несгораемая" },
  { id: "entry", title: "Вход" },
  { id: "duration", title: "Срок" },
] as const;

type StepId = (typeof ALL_STEPS)[number]["id"];

const THEME_LABEL: Record<PartnerTheme, string> = {
  frog: "Лягушка",
  whale: "Кит",
  airship: "Дирижабль",
  tappy: "Тапалка",
  quiz: "Квиз",
};

type QuizDraftQuestion = {
  id: string;
  text: string;
  options: [string, string, string, string];
  correct_index: number;
  hint: string;
  reward_credits: number;
};

function emptyQuizQuestion(n: number): QuizDraftQuestion {
  return {
    id: `q${n}`,
    text: "",
    options: ["", "", "", ""],
    correct_index: 0,
    hint: "",
    reward_credits: 50,
  };
}

export function MiogamesPartnersPage({
  user,
  onBack,
  onOpen,
}: {
  user?: AuthUser | null;
  onBack?: () => void;
  onOpen: (slug: string) => void;
}) {
  const { openAuth, requireAuth } = useAuthGate();
  const webAuthUi = isMiogamesWebBrowser();
  const solarCreate = isSolarHost();
  const themeOptions = useMemo(
    () =>
      solarCreate
        ? MIOGAMES_PARTNER_THEMES.filter((opt) => SOLAR_PROMO_GAME_THEMES.includes(opt.id))
        : MIOGAMES_PARTNER_THEMES,
    [solarCreate],
  );
  const requestLogin = (reason?: string) => {
    const msg = reason?.trim() || "Войдите, чтобы создать состязание";
    if (webAuthUi) openAuth(msg);
    else requireAuth({ reason: msg });
  };
  const [stepIndex, setStepIndex] = useState(0);
  const [theme, setTheme] = useState<PartnerTheme>(solarCreate ? "airship" : "frog");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [poolSize, setPoolSize] = useState(MIN_POOL);
  const [guaranteed, setGuaranteed] = useState(0);
  const [entryFee, setEntryFee] = useState(0);
  const [durationHours, setDurationHours] = useState(DEFAULT_DURATION_HOURS);
  const [simPressers, setSimPressers] = useState(5);
  const [quizQuestions, setQuizQuestions] = useState<QuizDraftQuestion[]>([
    emptyQuizQuestion(1),
    emptyQuizQuestion(2),
    emptyQuizQuestion(3),
    emptyQuizQuestion(4),
    emptyQuizQuestion(5),
  ]);
  const [quizAttempts, setQuizAttempts] = useState(1);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [slugAvailable, setSlugAvailable] = useState<boolean | null>(null);
  const [slugChecking, setSlugChecking] = useState(false);

  const isQuiz = theme === "quiz";
  const STEPS = ALL_STEPS.filter((s) => {
    if (!MIOGAMES_GUARANTEED_FLOOR_ENABLED && s.id === "guaranteed") return false;
    if (isQuiz && (s.id === "entry" || s.id === "guaranteed" || s.id === "pool")) return false;
    if (!isQuiz && s.id === "questions") return false;
    return true;
  });
  const quizRewardsTotal = useMemo(
    () =>
      quizQuestions.reduce((sum, q) => sum + Math.max(1, Math.floor(Number(q.reward_credits) || 50)), 0),
    [quizQuestions],
  );
  const step = STEPS[Math.min(stepIndex, STEPS.length - 1)];
  const progressPct = ((Math.min(stepIndex, STEPS.length - 1) + 1) / STEPS.length) * 100;
  const slugPreview = useMemo(() => slugifyContestName(name), [name]);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const poolStepIndex = STEPS.findIndex((s) => s.id === "pool");
  const effectiveGuaranteed = MIOGAMES_GUARANTEED_FLOOR_ENABLED
    ? Math.max(0, Math.min(poolSize, Math.floor(guaranteed)))
    : 0;
  const drainPreview = useMemo(
    () =>
      computeDrainMetrics({
        poolSize,
        guaranteed: effectiveGuaranteed,
        durationSec: durationHours * 3600,
        pressers: simPressers,
      }),
    [poolSize, effectiveGuaranteed, durationHours, simPressers],
  );
  const drainScenarios = useMemo(() => {
    const counts = [1, 3, 5, 10, 25, 50];
    const unique = counts.includes(simPressers) ? counts : [...counts, simPressers].sort((a, b) => a - b);
    return unique.map((n) =>
      computeDrainMetrics({
        poolSize,
        guaranteed: effectiveGuaranteed,
        durationSec: durationHours * 3600,
        pressers: n,
      }),
    );
  }, [poolSize, effectiveGuaranteed, durationHours, simPressers]);

  useEffect(() => {
    document.title = "Создать состязание";
    const unlock = lockDocumentScroll();
    return () => {
      unlock();
      document.title = "MioGames";
      resetMobileViewport();
    };
  }, []);

  useEffect(() => {
    rememberMiogamesRef(new URLSearchParams(window.location.search).get("ref"));
  }, []);

  useEffect(() => {
    if (!user) {
      setWalletBalance(null);
      return;
    }
    let cancelled = false;
    void getCredits()
      .then((info) => {
        if (!cancelled) setWalletBalance(info.balance);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  useEffect(() => {
    if (guaranteed > poolSize) setGuaranteed(poolSize);
  }, [poolSize, guaranteed]);

  useEffect(() => {
    if (!logoFile) {
      setLogoPreview(null);
      return;
    }
    const url = URL.createObjectURL(logoFile);
    setLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [logoFile]);

  useEffect(() => {
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setSlugAvailable(null);
      setSlugChecking(false);
      return;
    }
    let cancelled = false;
    setSlugChecking(true);
    const timer = window.setTimeout(() => {
      void checkMiogamesPartnerSlug(trimmed)
        .then((res) => {
          if (cancelled) return;
          setSlugAvailable(res.available);
        })
        .catch(() => {
          if (!cancelled) setSlugAvailable(null);
        })
        .finally(() => {
          if (!cancelled) setSlugChecking(false);
        });
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [name]);

  function quizValid(): boolean {
    if (quizQuestions.length < 1 || quizQuestions.length > 20) return false;
    return quizQuestions.every((q) => {
      const opts = q.options.map((o) => o.trim()).filter(Boolean);
      return q.text.trim().length >= 3 && opts.length >= 2 && q.correct_index >= 0 && q.correct_index < 4;
    });
  }

  function canProceed(id: StepId): boolean {
    if (id === "theme")
      return (
        theme === "frog" ||
        theme === "whale" ||
        theme === "airship" ||
        theme === "tappy" ||
        theme === "quiz"
      );
    if (id === "name") {
      if (name.trim().length < 2) return false;
      if (slugAvailable === false) return false;
      return true;
    }
    if (id === "questions") return quizValid();
    if (id === "pool") {
      const pool = Math.floor(poolSize) || 0;
      return pool >= MIN_POOL && pool <= MAX_POOL;
    }
    return true;
  }

  function onLogoPick(file: File | null, input?: HTMLInputElement | null) {
    setError(null);
    if (!file) {
      setLogoFile(null);
      return;
    }
    const type = (file.type || "").split(";")[0].trim().toLowerCase();
    if (type && !LOGO_ACCEPT.has(type)) {
      setLogoFile(null);
      if (input) input.value = "";
      setError("Логотип: JPEG, PNG, WebP или GIF");
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      setLogoFile(null);
      if (input) input.value = "";
      setError("Логотип до 2 МБ");
      return;
    }
    setLogoFile(file);
  }

  function goNext() {
    setError(null);
    if (!canProceed(step.id)) {
      if (step.id === "name") {
        if (name.trim().length < 2) setError("Укажите название от 2 символов");
        else if (slugAvailable === false) setError("Эта ссылка уже занята");
        else if (slugChecking) setError("Проверяем ссылку…");
        else setError("Укажите название от 2 символов");
      }
      if (step.id === "pool") setError(`Сумма от ${MIN_POOL} до ${MAX_POOL} кр.`);
      if (step.id === "questions") setError("Заполните текст, варианты и верный ответ у каждого вопроса");
      return;
    }
    if (step.id === "pool" && walletBalance != null && poolSize > walletBalance) {
      setError(`Недостаточно кредитов: на балансе ${walletBalance}.`);
      return;
    }
    setStepIndex((i) => Math.min(STEPS.length - 1, i + 1));
  }

  function goBack() {
    setError(null);
    if (stepIndex === 0) {
      onBack?.();
      return;
    }
    setStepIndex((i) => Math.max(0, i - 1));
  }

  async function onCreate(event?: FormEvent) {
    event?.preventDefault();
    if (!user) {
      requestLogin("Войдите, чтобы создать состязание");
      return;
    }
    const pool = isQuiz
      ? Math.max(MIN_POOL, Math.min(MAX_POOL, quizRewardsTotal))
      : Math.max(MIN_POOL, Math.min(MAX_POOL, Math.floor(poolSize) || 0));
    if (name.trim().length < 2) {
      setError("Укажите название");
      setStepIndex(STEPS.findIndex((s) => s.id === "name"));
      return;
    }
    if (!isQuiz && walletBalance != null && walletBalance < pool) {
      setError(`Недостаточно кредитов: нужно ${pool}, на балансе ${walletBalance}.`);
      setStepIndex(poolStepIndex);
      return;
    }
    if (isQuiz && walletBalance != null && walletBalance < pool) {
      setError(`Недостаточно кредитов на награды: нужно ${pool}, на балансе ${walletBalance}.`);
      return;
    }
    if (isQuiz && !quizValid()) {
      setError("Заполните текст, варианты и верный ответ у каждого вопроса");
      setStepIndex(STEPS.findIndex((s) => s.id === "questions"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      let created = await createMiogamesPartner({
        name: name.trim(),
        description: description.replace(/\r\n/g, "\n").trim(),
        theme,
        pool_size: pool,
        guaranteed_amount: isQuiz ? 0 : effectiveGuaranteed,
        entry_fee: isQuiz ? 0 : Math.max(0, Math.min(100_000, Math.floor(entryFee) || 0)),
        duration_minutes: clampDurationHours(durationHours) * 60,
        ref_code: readMiogamesRef(),
        quiz: isQuiz
          ? {
              attempts_per_question: Math.max(1, Math.min(5, quizAttempts)),
              questions: quizQuestions.map((q, i) => ({
                id: q.id || `q${i + 1}`,
                text: q.text.trim(),
                options: q.options.map((o) => o.trim()).filter(Boolean),
                correct_index: q.correct_index,
                hint: q.hint.trim(),
                reward_credits: Math.max(1, Math.floor(q.reward_credits) || 50),
              })),
            }
          : null,
      });
      if (logoFile) {
        created = await uploadMiogamesPartnerLogo(created.slug, logoFile);
      }
      resetMobileViewport();
      onOpen(created.slug);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Не удалось создать");
    } finally {
      setSaving(false);
    }
  }

  const isLast = stepIndex === STEPS.length - 1;

  return (
    <div className="miogames-contest-modal-root" data-testid="miogames-partners-page">
      <button
        type="button"
        className="miogames-contest-modal-backdrop"
        aria-label="Закрыть"
        onClick={() => onBack?.()}
      />
      <div
        className="miogames-contest-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="miogames-contest-modal-title"
      >
        <div className="miogames-contest-modal-handle" aria-hidden />
        <div className="miogames-contest-modal-head">
          <div className="miogames-contest-modal-head-text">
            <h1 id="miogames-contest-modal-title">Создать состязание</h1>
            <span className="miogames-contest-modal-step">
              {stepIndex + 1}/{STEPS.length}
            </span>
          </div>
          <button
            type="button"
            className="miogames-sheet-close"
            aria-label="Закрыть"
            onClick={() => onBack?.()}
          >
            ✕
          </button>
        </div>

        <div
          className="miogames-contest-progress"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={STEPS.length}
          aria-valuenow={stepIndex + 1}
          aria-label={`Шаг ${stepIndex + 1} из ${STEPS.length}: ${step.title}`}
        >
          <div className="miogames-contest-progress-track">
            <div className="miogames-contest-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
          <ol className="miogames-contest-progress-steps">
            {STEPS.map((s, i) => (
              <li
                key={s.id}
                className={
                  i < stepIndex ? "is-done" : i === stepIndex ? "is-current" : undefined
                }
              >
                <span className="miogames-contest-progress-dot" aria-hidden />
                <span className="miogames-contest-progress-label">{s.title}</span>
              </li>
            ))}
          </ol>
        </div>

        {!user ? (
          <div className="miogames-contest-step">
            <p className="miogames-contest-lead">
              Чтобы создать состязание, войдите в аккаунт.
            </p>
            {webAuthUi ? (
              <>
                <button type="button" className="primary-button" onClick={() => requestLogin()}>
                  Войти
                </button>
                <p className="miogames-contest-lead" style={{ marginTop: 12 }}>
                  <a href="/login" className="miogames-board-link">
                    Страница авторизации
                  </a>
                </p>
              </>
            ) : (
              <p className="miogames-contest-lead">
                В Telegram вход автоматический — подождите или перезапустите игру из бота.
              </p>
            )}
          </div>
        ) : (
          <form
            className="miogames-contest-step"
            onSubmit={(e) => {
              e.preventDefault();
              if (isLast) void onCreate(e);
              else goNext();
            }}
          >
            {step.id === "theme" ? (
              <>
                <p className="miogames-contest-lead">Какая игра?</p>
                <div className="miogames-contest-theme-grid" role="radiogroup" aria-label="Герой">
                  {themeOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={theme === opt.id}
                      className={`miogames-contest-theme-card${theme === opt.id ? " is-active" : ""}`}
                      onClick={() => {
                        setTheme(opt.id);
                        setStepIndex(0);
                      }}
                    >
                      <img src={opt.preview} alt="" draggable={false} />
                      <span>{opt.title}</span>
                    </button>
                  ))}
                </div>
                <p className="miogames-contest-hint">
                  {themeOptions.find((t) => t.id === theme)?.hint ??
                    "Механика вклада одна — отличается управление и герой."}
                </p>
              </>
            ) : null}

            {step.id === "name" ? (
              <>
                <p className="miogames-contest-lead">Как назовём состязание?</p>
                <label>
                  Название
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoFocus
                    required
                    minLength={2}
                    maxLength={120}
                    placeholder="Ozon AntiStress"
                  />
                </label>
                <p
                  className={`miogames-contest-hint miogames-contest-slug${
                    slugAvailable === false ? " is-taken" : slugAvailable ? " is-free" : ""
                  }`}
                >
                  Ссылка: <code>{origin}/{slugPreview}</code>
                  {name.trim().length >= 2 ? (
                    slugChecking ? (
                      <span className="miogames-contest-slug-status">Проверяем…</span>
                    ) : slugAvailable === false ? (
                      <span className="miogames-contest-slug-status">Занято</span>
                    ) : slugAvailable ? (
                      <span className="miogames-contest-slug-status">Свободно</span>
                    ) : null
                  ) : null}
                </p>
              </>
            ) : null}

            {step.id === "description" ? (
              <>
                <p className="miogames-contest-lead">Коротко расскажите, о чём состязание</p>
                <label>
                  Описание
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    autoFocus
                    maxLength={1000}
                    rows={6}
                    placeholder={"@miogames_bot — канал / описание состязания"}
                  />
                </label>
                <p className="miogames-contest-hint">
                  Можно пропустить. Ссылки и @username станут кликабельными. Условия игры
                  подставятся автоматически.
                </p>
                <MiogamesContestTerms
                  entryFee={entryFee}
                  poolSize={poolSize}
                  guaranteed={effectiveGuaranteed}
                  minHoldMs={0}
                  durationLabel={durationHoursLabel(durationHours)}
                />
              </>
            ) : null}

            {step.id === "logo" ? (
              <>
                <p className="miogames-contest-lead">Добавьте лого или аватар</p>
                <label className="miogames-partner-logo-field">
                  Логотип
                  <div className="miogames-partner-logo-row">
                    {logoPreview ? (
                      <img className="miogames-partner-logo-preview" src={logoPreview} alt="" />
                    ) : (
                      <span className="miogames-partner-logo-placeholder" aria-hidden>
                        —
                      </span>
                    )}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      onChange={(e) => onLogoPick(e.target.files?.[0] ?? null, e.target)}
                    />
                  </div>
                </label>
                <p className="miogames-contest-hint">
                  Необязательно — можно пропустить. До 2 МБ (JPEG, PNG, WebP, GIF).
                </p>
              </>
            ) : null}

            {step.id === "questions" ? (
              <>
                <p className="miogames-contest-lead">Вопросы квиза (ответы ищут на сайте)</p>
                <label>
                  Попыток на вопрос
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={quizAttempts}
                    onChange={(e) => setQuizAttempts(Math.max(1, Math.min(5, Number(e.target.value) || 1)))}
                  />
                </label>
                <div className="miogames-quiz-draft-list">
                  {quizQuestions.map((q, qi) => (
                    <div key={q.id} className="miogames-quiz-draft-card">
                      <strong>Вопрос {qi + 1}</strong>
                      <label>
                        Текст
                        <textarea
                          value={q.text}
                          rows={2}
                          maxLength={500}
                          onChange={(e) =>
                            setQuizQuestions((list) =>
                              list.map((item, i) => (i === qi ? { ...item, text: e.target.value } : item)),
                            )
                          }
                        />
                      </label>
                      {q.options.map((opt, oi) => (
                        <label key={`${q.id}-opt-${oi}`}>
                          Вариант {String.fromCharCode(65 + oi)}
                          <input
                            value={opt}
                            maxLength={200}
                            onChange={(e) =>
                              setQuizQuestions((list) =>
                                list.map((item, i) => {
                                  if (i !== qi) return item;
                                  const options = [...item.options] as QuizDraftQuestion["options"];
                                  options[oi] = e.target.value;
                                  return { ...item, options };
                                }),
                              )
                            }
                          />
                        </label>
                      ))}
                      <label>
                        Верный вариант
                        <select
                          value={q.correct_index}
                          onChange={(e) =>
                            setQuizQuestions((list) =>
                              list.map((item, i) =>
                                i === qi ? { ...item, correct_index: Number(e.target.value) || 0 } : item,
                              ),
                            )
                          }
                        >
                          <option value={0}>A</option>
                          <option value={1}>B</option>
                          <option value={2}>C</option>
                          <option value={3}>D</option>
                        </select>
                      </label>
                      <label>
                        Где искать (без спойлера)
                        <input
                          value={q.hint}
                          maxLength={240}
                          placeholder="Раздел Новости → карточка NOVA-2"
                          onChange={(e) =>
                            setQuizQuestions((list) =>
                              list.map((item, i) => (i === qi ? { ...item, hint: e.target.value } : item)),
                            )
                          }
                        />
                      </label>
                      <label>
                        Бонус за верный ответ
                        <input
                          type="number"
                          min={1}
                          max={100000}
                          value={q.reward_credits}
                          onChange={(e) =>
                            setQuizQuestions((list) =>
                              list.map((item, i) =>
                                i === qi
                                  ? { ...item, reward_credits: Math.max(1, Number(e.target.value) || 50) }
                                  : item,
                              ),
                            )
                          }
                        />
                      </label>
                    </div>
                  ))}
                </div>
                <div className="miogames-quiz-draft-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={quizQuestions.length >= 10}
                    onClick={() =>
                      setQuizQuestions((list) => [...list, emptyQuizQuestion(list.length + 1)].slice(0, 10))
                    }
                  >
                    + Вопрос
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={quizQuestions.length <= 1}
                    onClick={() => setQuizQuestions((list) => list.slice(0, -1))}
                  >
                    − Убрать последний
                  </button>
                </div>
                <p className="miogames-contest-hint">Пул на шаге дальше — банк бонусов за верные ответы.</p>
              </>
            ) : null}

            {step.id === "pool" ? (
              <>
                <p className="miogames-contest-lead">Сколько кредитов положить в пул?</p>
                <label>
                  Сумма с кошелька
                  <input
                    type="number"
                    min={MIN_POOL}
                    max={MAX_POOL}
                    step={1}
                    value={poolSize}
                    autoFocus
                    onChange={(e) => setPoolSize(Number(e.target.value) || 0)}
                    required
                  />
                </label>
                <p className="miogames-contest-hint">
                  Минимум {MIN_POOL} кр.
                  {walletBalance != null ? ` · На балансе: ${walletBalance} кр.` : ""}
                </p>
              </>
            ) : null}

            {step.id === "guaranteed" ? (
              <>
                <p className="miogames-contest-lead">
                  Несгораемая сумма — часть общего бонусного фонда (не сверху).
                  На экране: «Общий фонд: F. Из них G — несгораемая часть».
                </p>
                <label>
                  Несгораемые кредиты
                  <div
                    className="miogames-contest-stepper"
                    role="group"
                    aria-label="Несгораемые кредиты"
                  >
                    <button
                      type="button"
                      className="miogames-contest-stepper-btn"
                      aria-label="Уменьшить"
                      disabled={guaranteed <= 0}
                      onClick={() => setGuaranteed((v) => Math.max(0, v - 1))}
                    >
                      −
                    </button>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={poolSize}
                      value={guaranteed}
                      autoFocus
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === "") {
                          setGuaranteed(0);
                          return;
                        }
                        const next = Number(raw);
                        if (!Number.isFinite(next)) return;
                        setGuaranteed(Math.max(0, Math.min(poolSize, Math.floor(next))));
                      }}
                    />
                    <button
                      type="button"
                      className="miogames-contest-stepper-btn"
                      aria-label="Увеличить"
                      disabled={guaranteed >= poolSize}
                      onClick={() =>
                        setGuaranteed((v) => Math.min(poolSize, v + 1))
                      }
                    >
                      +
                    </button>
                  </div>
                </label>
                <p className="miogames-contest-hint">
                  От 0 до {poolSize}. Можно оставить 0.
                </p>
              </>
            ) : null}

            {step.id === "entry" ? (
              <>
                <p className="miogames-contest-lead">
                  Сколько стоит вход в игру для участников? 0 — бесплатно
                </p>
                <div className="miogames-partner-pools" role="group" aria-label="Тип входа">
                  <label className={entryFee === 0 ? "is-active" : undefined}>
                    <input
                      type="radio"
                      name="entry-mode"
                      checked={entryFee === 0}
                      onChange={() => setEntryFee(0)}
                    />
                    Бесплатно
                  </label>
                  <label className={entryFee > 0 ? "is-active" : undefined}>
                    <input
                      type="radio"
                      name="entry-mode"
                      checked={entryFee > 0}
                      onChange={() => setEntryFee((prev) => (prev > 0 ? prev : 10))}
                    />
                    Платный
                  </label>
                </div>
                {entryFee > 0 ? (
                  <label>
                    Стоимость входа (кредиты)
                    <input
                      type="number"
                      min={1}
                      max={100_000}
                      value={entryFee}
                      autoFocus
                      onChange={(e) => setEntryFee(Math.max(0, Number(e.target.value) || 0))}
                    />
                  </label>
                ) : null}
                <p className="miogames-contest-hint">
                  Плата за вход идёт в общий счёт состязания. Создатель входит бесплатно.
                </p>
              </>
            ) : null}

            {step.id === "duration" ? (
              <div className="miogames-contest-duration">
                <p className="miogames-contest-lead">Сколько длится состязание?</p>
                <div
                  className="miogames-partner-pools miogames-partner-pools--hours"
                  role="group"
                  aria-label="Срок"
                >
                  {DURATION_HOUR_PRESETS.map((hours) => (
                    <button
                      key={hours}
                      type="button"
                      className={durationHours === hours ? "is-active" : undefined}
                      onClick={() => setDurationHours(hours)}
                    >
                      {durationHoursLabel(hours)}
                    </button>
                  ))}
                </div>
                <label className="miogames-contest-inline-label">
                  <span>Свои часы</span>
                  <input
                    type="number"
                    min={1}
                    max={MAX_DURATION_HOURS}
                    value={durationHours}
                    onChange={(e) => setDurationHours(clampDurationHours(Number(e.target.value)))}
                  />
                </label>
                <p className="miogames-contest-hint">
                  1–{MAX_DURATION_HOURS} ч · сейчас <strong>{durationHoursLabel(durationHours)}</strong>
                </p>
                {isQuiz ? null : (
                <div className="miogames-contest-calc" aria-label="Метрики темпа">
                  <p className="miogames-contest-lead miogames-contest-lead--sub">
                    Оценка темпа выкачки
                  </p>
                  <label className="miogames-contest-inline-label">
                    <span>Игроков одновременно</span>
                    <input
                      type="number"
                      min={1}
                      max={10_000}
                      value={simPressers}
                      onChange={(e) =>
                        setSimPressers(
                          Math.max(1, Math.min(10_000, Math.floor(Number(e.target.value) || 1))),
                        )
                      }
                    />
                  </label>
                  <div className="miogames-contest-sim-chips" role="group" aria-label="Быстрый выбор">
                    {[1, 3, 5, 10, 25, 50].map((n) => (
                      <button
                        key={n}
                        type="button"
                        className={simPressers === n ? "is-active" : undefined}
                        onClick={() => setSimPressers(n)}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <ul className="miogames-contest-summary miogames-contest-summary--dense">
                    <li>
                      <span>Можно вынуть</span>
                      <strong>{formatCreditsAmount(drainPreview.pumpable)} кр.</strong>
                    </li>
                    <li>
                      <span>Темп одного ≈ кр./мин</span>
                      <strong>
                        {drainPreview.drainPerHoldMin < 0.01
                          ? drainPreview.drainPerHoldMin.toFixed(4)
                          : drainPreview.drainPerHoldMin < 1
                            ? drainPreview.drainPerHoldMin.toFixed(3)
                            : formatCreditsAmount(
                                Math.round(drainPreview.drainPerHoldMin * 100) / 100,
                              )}
                      </strong>
                    </li>
                    <li>
                      <span>Вместе ≈ кр./час</span>
                      <strong>
                        {drainPreview.teamDrainPerHour < 0.1
                          ? drainPreview.teamDrainPerHour.toFixed(3)
                          : formatCreditsAmount(Math.round(drainPreview.teamDrainPerHour * 10) / 10)}
                      </strong>
                    </li>
                    <li>
                      <span>Выкачают банк за</span>
                      <strong>{formatDrainDurationHours(drainPreview.wallHoursToEmpty)}</strong>
                    </li>
                    <li>
                      <span>Если играют поровну</span>
                      <strong>
                        ~{formatCreditsAmount(Math.round(drainPreview.equalShareCredits * 10) / 10)}{" "}
                        кр. ({drainPreview.equalSharePct < 10
                          ? drainPreview.equalSharePct.toFixed(1)
                          : Math.round(drainPreview.equalSharePct)}
                        %)
                      </strong>
                    </li>
                  </ul>
                  <p className="miogames-contest-lead miogames-contest-lead--sub">
                    Сколько людей → сколько времени
                  </p>
                  <ul className="miogames-contest-summary miogames-contest-summary--compact miogames-contest-summary--dense">
                    {drainScenarios.map((row) => (
                      <li
                        key={row.pressers}
                        className={row.pressers === simPressers ? "is-active" : undefined}
                      >
                        <span>{row.pressers}&nbsp;чел.</span>
                        <strong>{formatDrainDurationHours(row.wallHoursToEmpty)}</strong>
                      </li>
                    ))}
                  </ul>
                  <p className="miogames-contest-hint">
                    Один нон-стоп вынимает банк за ~{formatDrainDurationHours(drainPreview.holdHoursToEmpty)}{" "}
                    (это {Math.round(DEFAULT_DRAIN_DENSITY * 100)}% срока). N игроков — в N раз быстрее.
                    Делят общий вклад по времени в игре.
                  </p>
                </div>
                )}
                <ul className="miogames-contest-summary miogames-contest-summary--dense">
                  <li>
                    <span>Герой</span>
                    <strong>{THEME_LABEL[theme]}</strong>
                  </li>
                  <li>
                    <span>Название</span>
                    <strong>{name.trim() || "—"}</strong>
                  </li>
                  {isQuiz ? (
                    <li>
                      <span>Награды</span>
                      <strong>{quizRewardsTotal} кр.</strong>
                    </li>
                  ) : (
                    <li>
                      <span>Пул</span>
                      <strong>{poolSize} кр.</strong>
                    </li>
                  )}
                  {MIOGAMES_GUARANTEED_FLOOR_ENABLED && !isQuiz ? (
                    <li>
                      <span>Несгораемые</span>
                      <strong>{effectiveGuaranteed} кр.</strong>
                    </li>
                  ) : null}
                  {isQuiz ? null : (
                    <li>
                      <span>Вход</span>
                      <strong>{entryFee > 0 ? `${entryFee} кр.` : "бесплатно"}</strong>
                    </li>
                  )}
                  <li>
                    <span>Срок</span>
                    <strong>{durationHoursLabel(durationHours)}</strong>
                  </li>
                  <li>
                    <span>Ссылка</span>
                    <strong>
                      <code>/{slugPreview}</code>
                    </strong>
                  </li>
                </ul>
              </div>
            ) : null}

            {error ? <p className="error-message">{error}</p> : null}

            <div className="miogames-contest-actions">
              {stepIndex > 0 ? (
                <button type="button" className="secondary-button" onClick={goBack}>
                  Назад
                </button>
              ) : (
                <span />
              )}
              {isLast ? (
                <button
                  type="submit"
                  className="primary-button"
                  disabled={
                    saving ||
                    name.trim().length < 2 ||
                    slugAvailable === false ||
                    slugChecking
                  }
                >
                  {saving ? "Создаём…" : "Создать"}
                </button>
              ) : (
                <button
                  type="submit"
                  className="primary-button"
                  disabled={!canProceed(step.id) || (step.id === "name" && slugChecking)}
                >
                  Далее
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
