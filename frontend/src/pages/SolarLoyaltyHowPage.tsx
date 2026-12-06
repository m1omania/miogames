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

const STEPS = [
  {
    n: "01",
    title: "Запустите игру",
    detail:
      "Откройте «Дирижабль вверх» из личного кабинета. Участие доступно после регистрации на платформе.",
  },
  {
    n: "02",
    title: "Играйте и копите бонусы",
    detail:
      "Удерживайте курс дирижабля и набирайте результат. Чем лучше партия, тем больше бонусов начисляется на игровой счёт.",
  },
  {
    n: "03",
    title: "Доллары сразу на бонусном счёте",
    detail:
      "Заработанные в игре бонусные доллары сразу отображаются на бонусном счёте в кошельке — отдельный вывод не нужен.",
  },
  {
    n: "04",
    title: "Используйте при покупке акций",
    detail:
      "При покупке пакетов акций списывайте бонусные доллары с бонусного счёта и снижайте сумму оплаты собственными средствами.",
  },
];

export function SolarLoyaltyHowPage({ user, onNavigate, onLogin, onLogout, onUserChange, onOpenGames }: Props) {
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
      <button
        type="button"
        className="solar-back-link"
        onClick={() => onNavigate("/promo/investors")}
      >
        ← Инвесторам
      </button>

      <p className="solar-loyalty-eyebrow">Игровая программа лояльности</p>
      <h1 className="solar-page-title">Как это работает</h1>
      <p className="solar-how-lead">
        Играйте в «Дирижабль вверх», получайте бонусы и используйте их при покупке акций SOLARGROUP.
      </p>

      <ol className="solar-how-steps">
        {STEPS.map((step) => (
          <li key={step.n} className="solar-how-step">
            <span className="solar-how-step-n" aria-hidden>
              {step.n}
            </span>
            <div>
              <h2>{step.title}</h2>
              <p>{step.detail}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="solar-how-cta">
        <button type="button" className="solar-btn solar-btn-yellow" onClick={onOpenGames}>
          Перейти к игре
        </button>
        <button
          type="button"
          className="solar-text-link"
          onClick={() => onNavigate("/promo/investors")}
        >
          К промоакциям →
        </button>
      </div>
    </SolarShell>
  );
}
