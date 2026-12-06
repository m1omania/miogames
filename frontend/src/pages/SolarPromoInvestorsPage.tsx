import { useEffect, useState } from "react";
import type { AuthUser } from "../lib/auth";
import { SolarShell } from "../components/SolarShell";

type Props = {
  user?: AuthUser | null;
  onNavigate: (to: string) => void;
  onLogin?: () => void;
  onLogout?: () => void;
  onUserChange?: (user: AuthUser | null) => void;
  onOpenGames?: () => void;
};

type PromoCard = {
  img: string;
  status: "active" | "ending";
  title: string;
  detail: string;
  projects: Array<"sovelmash" | "airships">;
  timerEndsAt?: number;
};

const CARDS: PromoCard[] = [
  {
    img: "/solar/promo/card-1.png",
    status: "active",
    title: "Финальные условия участия",
    detail: "Посмотрите условия завершения финансирования — запущены 1 ноября",
    projects: ["sovelmash"],
  },
  {
    img: "/solar/promo/card-2.png",
    status: "active",
    title: "Поддержите проект «Дирижабли нового поколения» и NOVA-2",
    detail: "На условиях нулевого раунда. Узнайте больше",
    projects: ["airships"],
    timerEndsAt: Date.UTC(2026, 11, 1, 12, 0, 0),
  },
  {
    img: "/solar/promo/card-3.png",
    status: "ending",
    title: "Бонус 500 $ за каждые 5000 $",
    detail: "Получайте бонусы за инвестиции в «Дирижабли нового поколения»",
    projects: ["airships"],
    timerEndsAt: Date.UTC(2026, 10, 25, 18, 0, 0),
  },
  {
    img: "/solar/promo/card-4.png",
    status: "active",
    title: "Увеличение пакетов прошедших этапов",
    detail: "Пользуйтесь лучшей возможностью нарастить свой актив в проекте",
    projects: ["airships"],
  },
  {
    img: "/solar/promo/card-5.png",
    status: "active",
    title: "Скидка 10% при покупке нового пакета",
    detail: "Участвуйте в офлайн-мероприятии — и получите промокод на скидку",
    projects: ["sovelmash", "airships"],
  },
  {
    img: "/solar/promo/card-6.png",
    status: "active",
    title: "Бонусные доли за двойной платёж по рассрочке",
    detail: "Оплачивайте сразу два первых месяца рассрочки и получайте бонусные инвестиционные доли.",
    projects: ["airships", "sovelmash"],
  },
  {
    img: "/solar/promo/card-7.png",
    status: "active",
    title: "Скидка 10$ на покупку нового пакета",
    detail: "Регистрируйтесь на вебинар и получите промокод на скидку",
    projects: ["sovelmash", "airships"],
  },
  {
    img: "/solar/promo/card-8.png",
    status: "active",
    title: "Стартовый бонус 50$ по промокодам",
    detail: "Инвестируйте в течение 14 дней после регистрации в личном кабинете",
    projects: ["airships", "sovelmash"],
  },
  {
    img: "/solar/promo/card-9.png",
    status: "active",
    title: "Бонусные доли при досрочном погашении рассрочки",
    detail: "Оплачивайте сразу несколько месяцев рассрочки и получайте бонусные инвестиционные доли",
    projects: ["airships", "sovelmash"],
  },
];

function pad2(n: number) {
  return String(Math.max(0, n)).padStart(2, "0");
}

function useCountdown(endsAt?: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!endsAt) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [endsAt]);
  if (!endsAt) return null;
  const left = Math.max(0, endsAt - now);
  const sec = Math.floor(left / 1000);
  return {
    days: Math.floor(sec / 86400),
    hours: Math.floor((sec % 86400) / 3600),
    minutes: Math.floor((sec % 3600) / 60),
    seconds: sec % 60,
  };
}

function PromoTimer({ endsAt }: { endsAt: number }) {
  const t = useCountdown(endsAt);
  if (!t) return null;
  return (
    <div className="solar-promo-timer" aria-label="Таймер акции">
      <div>
        <strong>{pad2(t.days)}</strong>
        <span>дн</span>
      </div>
      <div>
        <strong>{pad2(t.hours)}</strong>
        <span>час</span>
      </div>
      <div>
        <strong>{pad2(t.minutes)}</strong>
        <span>мин</span>
      </div>
      <div>
        <strong>{pad2(t.seconds)}</strong>
        <span>сек</span>
      </div>
    </div>
  );
}

function projectLabel(id: "sovelmash" | "airships") {
  return id === "sovelmash" ? "Совэлмаш" : "Дирижабли нового поколения";
}

export function SolarPromoInvestorsPage({ user, onNavigate, onLogin, onLogout, onUserChange, onOpenGames }: Props) {
  return (
    <SolarShell
      user={user}
      activeNav="promo-investors"
      onNavigate={onNavigate}
      onLogin={onLogin}
      onLogout={onLogout}
      onUserChange={onUserChange}
      onOpenGames={onOpenGames}
    >
      <h1 className="solar-page-title">Инвесторам</h1>

      <section className="solar-loyalty" aria-label="Игровая программа лояльности">
        <div className="solar-loyalty-copy">
          <p className="solar-loyalty-eyebrow">Игровая программа лояльности</p>
          <h2>
            Играйте. Получайте бонусы.
            <br />
            Используйте их для покупки акций.
          </h2>
          <p className="solar-loyalty-text">
            Переводите заработанные бонусы на ваш бонусный счёт и оплачивайте ими часть стоимости акций.
          </p>
          <div className="solar-loyalty-actions">
            <button type="button" className="solar-btn solar-btn-yellow" onClick={onOpenGames}>
              Перейти к игре
            </button>
            <button
              type="button"
              className="solar-text-link"
              onClick={() => onNavigate("/promo/investors/how")}
            >
              Как это работает →
            </button>
          </div>
        </div>
        <aside className="solar-loyalty-art" aria-hidden>
          <img
            src="/solar/promo/loyalty-airship.jpg"
            alt=""
            width={512}
            height={278}
            decoding="async"
          />
        </aside>
      </section>

      <section className="solar-promo-grid" aria-label="Промоакции для инвесторов">
        {CARDS.map((card) => (
          <article key={card.title} className="solar-promo-card">
            <div className="solar-promo-card-media">
              <img src={card.img} alt="" width={280} height={210} />
            </div>
            <div className="solar-promo-card-body">
              <div className="solar-promo-card-meta">
                <span className={`solar-status${card.status === "ending" ? " is-ending" : ""}`}>
                  {card.status === "ending" ? "Скоро завершится" : "Активна"}
                </span>
                {card.timerEndsAt ? <PromoTimer endsAt={card.timerEndsAt} /> : null}
              </div>
              <h3>{card.title}</h3>
              <p>{card.detail}</p>
              <button type="button" className="solar-more-link">
                Подробнее
              </button>
              <div className="solar-promo-tags">
                {card.projects.map((p) => (
                  <span key={p} className={`solar-project-tag is-${p}`}>
                    {projectLabel(p)}
                  </span>
                ))}
              </div>
            </div>
          </article>
        ))}
      </section>

      <footer className="solar-footer">
        <a href="#reg">Уведомление для регулирующих органов</a>
        <a href="#persons">Уведомление для физических лиц</a>
        <a href="#risks">Предупреждение о рисках</a>
        <a href="#privacy">Политика конфиденциальности</a>
        <a href="#personal">Персональные данные</a>
        <a href="#rules">Правила пользования</a>
        <a href="#aml">AML политика</a>
        <a href="#corp">Корпоративные документы SOLARGROUP</a>
        <a href="#contacts">Контакты</a>
      </footer>
    </SolarShell>
  );
}
