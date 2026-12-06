import { useState } from "react";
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

const FAQ_LINKS = [
  "Что такое проект «Двигатели Дуюнова»",
  "Преимущества технологии «Славянка»",
  "Что сделано в проекте на поступившие средства",
  "Как будет зарабатывать «Совэлмаш»",
  "Что приобретают инвесторы проекта",
  "Как будут зарабатывать инвесторы проекта",
];

const NEWS = [
  {
    img: "/solar/media/news-1.png",
    title: "Итоги недели в проекте «Двигатели Дуюнова»",
    detail: "Узнайте ключевые новости о развитии проекта",
    date: "1 ноября 2026, 11:07",
  },
  {
    img: "/solar/media/news-2.png",
    title:
      "Определён оставшийся объём финансирования, после сбора которого продажа новых пакетов прекратится",
    detail: "Узнайте подробности",
    date: "1 ноября 2026, 11:00",
  },
  {
    img: "/solar/media/news-3.png",
    title: "Ключевые события «Совэлмаш» в октябре",
    detail: "Смотрите видео",
    date: "30 октября 2026, 17:12",
  },
];

export function SolarHomePage({ user, onNavigate, onLogin, onLogout, onUserChange, onOpenGames }: Props) {
  const [shares, setShares] = useState(10);
  const welcomeName = user?.display_name || user?.email || "гость";

  function bumpShares(delta: number) {
    setShares((n) => Math.max(1, Math.min(9999, n + delta)));
  }

  return (
    <SolarShell
      user={user}
      activeNav="home"
      onNavigate={onNavigate}
      onLogin={onLogin}
      onLogout={onLogout}
      onUserChange={onUserChange}
      onOpenGames={onOpenGames}
    >
      <section className="solar-games-banner" aria-label="Игры">
        <div className="solar-games-banner-copy">
          <p className="solar-games-banner-kicker">Промоакции · Игры</p>
          <h1>Дирижабль и квиз — играй и получай бонусы</h1>
          <p>Две механики в кабинете: полёт дирижабля и викторина по материалам сайта.</p>
          <button
            type="button"
            className="solar-btn solar-btn-yellow"
            onClick={() => onNavigate("/promo/games")}
          >
            К играм
          </button>
        </div>
        <img
          className="solar-games-banner-art"
          src="/solar/media/hero.png"
          alt=""
          width={160}
          height={100}
        />
      </section>

      <section className="solar-welcome">
        <div className="solar-welcome-head">
          <div>
            <p className="solar-welcome-title">Добро пожаловать, {welcomeName}!</p>
            <p className="solar-welcome-sub">Вам осталось завершить всего несколько шагов</p>
          </div>
          <span className="solar-progress-label" aria-label="Прогресс 2 из 4">
            2/4
          </span>
        </div>

        <ol className="solar-stepper" aria-label="Шаги онбординга">
          <li className="solar-stepper-item is-done">
            <span className="solar-stepper-dot" aria-hidden>
              <img src="/solar/icons/check.svg" alt="" width={14} height={14} />
            </span>
            <div className="solar-stepper-card">
              <span className="solar-stepper-label">Аккаунт создан</span>
            </div>
          </li>
          <li className="solar-stepper-item is-done">
            <span className="solar-stepper-dot" aria-hidden>
              <img src="/solar/icons/check.svg" alt="" width={14} height={14} />
            </span>
            <div className="solar-stepper-card">
              <span className="solar-stepper-label">Регистрация завершена</span>
            </div>
          </li>
          <li className="solar-stepper-item is-current">
            <span className="solar-stepper-dot" aria-hidden />
            <div className="solar-stepper-card">
              <span className="solar-stepper-label">Пополните основной счёт</span>
              <button type="button" className="solar-btn solar-btn-yellow solar-btn-sm solar-stepper-cta">
                Пополнить счёт
              </button>
            </div>
          </li>
          <li className="solar-stepper-item">
            <span className="solar-stepper-dot" aria-hidden />
            <div className="solar-stepper-card">
              <span className="solar-stepper-label">Начинайте инвестировать</span>
            </div>
          </li>
        </ol>
      </section>

      <section className="solar-cards-3" aria-label="Счета">
        <article className="solar-card">
          <h3 className="solar-card-title">Поддержать проект</h3>
          <p className="solar-card-meta">1 доля = 1$</p>
          <div className="solar-share-row">
            <button type="button" className="solar-share-ctrl" onClick={() => bumpShares(-1)} aria-label="Минус">
              −
            </button>
            <input
              className="solar-share-input"
              type="number"
              min={1}
              value={shares}
              onChange={(e) => setShares(Math.max(1, Number(e.target.value) || 1))}
              aria-label="Количество долей"
            />
            <button type="button" className="solar-share-ctrl" onClick={() => bumpShares(1)} aria-label="Плюс">
              +
            </button>
          </div>
          <div className="solar-price-row">
            <strong className="solar-price">${shares.toFixed(2)}</strong>
            <span className="solar-card-meta">Без учёта скидки</span>
          </div>
          <div className="solar-card-actions">
            <button type="button" className="solar-btn solar-btn-yellow">
              Купить
            </button>
            <button type="button" className="solar-btn solar-btn-blue">
              Получить скидку
            </button>
          </div>
        </article>

        <article className="solar-card">
          <h3 className="solar-card-title">Основной счёт</h3>
          <div>
            <div className="solar-balance">$0.00</div>
            <div className="solar-balance-sub">€0.00 · £0.00</div>
          </div>
          <div className="solar-card-actions">
            <button type="button" className="solar-btn solar-btn-yellow">
              Пополнить счёт
            </button>
            <button type="button" className="solar-btn solar-btn-ghost" disabled>
              Перевести средства
            </button>
          </div>
        </article>

        <article className="solar-card">
          <h3 className="solar-card-title">Партнёрский счёт</h3>
          <div>
            <div className="solar-balance">$0.00</div>
          </div>
          <div className="solar-card-actions">
            <button type="button" className="solar-btn solar-btn-blue">
              <img src="/solar/icons/lock.svg" alt="" width={16} height={16} />
              Вывести средства
            </button>
            <button type="button" className="solar-btn solar-btn-ghost" disabled>
              Перевести средства
            </button>
          </div>
        </article>
      </section>

      <h2 className="solar-section-title">Ваши инвестиции в цифрах</h2>
      <section className="solar-invest-cta">
        <div>
          <h3>Сделайте первую инвестицию</h3>
          <p>Выберите подходящий для вас инвестиционный пакет долей и станьте инвестором проекта</p>
        </div>
        <img className="solar-invest-art" src="/solar/media/cash.png" alt="" width={90} />
        <button type="button" className="solar-btn solar-btn-green">
          Выбрать пакет
        </button>
      </section>

      <section className="solar-edu">
        <article className="solar-edu-card">
          <div>
            <h3>Презентация проекта «Двигатели Дуюнова»</h3>
            <p>Смотрите видео, чтобы понять суть проекта.</p>
            <div className="solar-edu-actions">
              <button type="button" className="solar-btn solar-btn-blue solar-btn-sm">
                Смотреть
              </button>
              <a className="solar-link" href="#presentation-pdf">
                Скачать презентацию .pdf
              </a>
            </div>
          </div>
          <img className="solar-edu-art" src="/solar/media/presentation.png" alt="" width={140} height={140} />
        </article>
        <aside className="solar-faq-box">
          <h4>Для новичков</h4>
          <ul className="solar-faq-list">
            {FAQ_LINKS.map((label) => (
              <li key={label}>
                <a href={`#faq-${encodeURIComponent(label)}`}>{label}</a>
              </li>
            ))}
          </ul>
          <button type="button" className="solar-faq-more">
            Другие вопросы
          </button>
        </aside>
      </section>

      <h2 className="solar-section-title">Партнёрам</h2>
      <section className="solar-partners">
        <div className="solar-partners-left">
          <p className="solar-status-label">Ваш партнёрский статус</p>
          <p className="solar-status-value">Партнёр</p>
          <button type="button" className="solar-btn solar-btn-blue solar-btn-sm">
            Реферальная ссылка
          </button>
          <div className="solar-stat-grid">
            <div className="solar-stat">
              <strong>0 / 0</strong>
              <span>Количество зарегистрированных (уровень 1 / в структуре)</span>
            </div>
            <div className="solar-stat">
              <strong>0 / 0</strong>
              <span>Новые регистрации за сегодня (уровень 1 / в структуре)</span>
            </div>
          </div>
        </div>
        <div className="solar-partners-right">
          <h3 className="solar-card-title">Статистика структуры</h3>
          <div className="solar-table-wrap">
            <table className="solar-table">
              <thead>
                <tr>
                  <th>Дата</th>
                  <th>Линия</th>
                  <th>Платёж</th>
                  <th>Процент</th>
                  <th>Начислено</th>
                </tr>
              </thead>
            </table>
          </div>
          <div className="solar-empty">
            <img src="/solar/icons/empty.svg" alt="" width={48} height={48} />
            <strong>Пока Здесь Пусто</strong>
          </div>
        </div>
      </section>

      <h2 className="solar-section-title">Новости</h2>
      <section className="solar-news">
        {NEWS.map((item) => (
          <a key={item.title} className="solar-news-card" href="#news">
            <img src={item.img} alt="" width={300} height={169} />
            <div className="solar-news-body">
              <h3>{item.title}</h3>
              <p>{item.detail}</p>
              <time dateTime="2026-11-01">{item.date}</time>
            </div>
          </a>
        ))}
      </section>

      <section className="solar-join">
        <p>
          <span>Присоединяйтесь</span> к команде SOLARGROUP
        </p>
        <button type="button" className="solar-btn solar-btn-blue">
          Узнать больше
        </button>
      </section>

      <footer className="solar-footer">
        <a href="#reg">Уведомление для регулирующих органов</a>
        <a href="#persons">Уведомление для физических лиц</a>
        <a href="#risks">Предупреждение о рисках</a>
        <a href="#privacy">Политика конфиденциальности</a>
        <a href="#terms">Пользовательское соглашение</a>
      </footer>
    </SolarShell>
  );
}
