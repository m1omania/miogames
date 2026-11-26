import { useEffect, useId, useRef, useState } from "react";
import { TG_MINIAPP_URL } from "../lib/miogames";

const FAQ: { q: string; a: string }[] = [
  {
    q: "Это бесплатно?",
    a: "Да. Вход без карты. Открыл бота в Telegram и сразу играешь.",
  },
  {
    q: "Нужен ли Telegram?",
    a: "В Telegram вход автоматический. В браузере можно войти по почте или через бота.",
  },
  {
    q: "Что такое кредиты и банк?",
    a: "В состязании копится общий банк. Чем лучше результат, тем больше твоя доля, когда кампания закрывается.",
  },
  {
    q: "Сколько длится одна партия?",
    a: "Обычно меньше минуты. Зашёл, сыграл, вернулся к ленте.",
  },
  {
    q: "Могу ли я запустить своё состязание?",
    a: "Да. Партнёры создают кампанию, задают правила и призовой пул, а игроки заходят по ссылке.",
  },
  {
    q: "Сохраняется ли прогресс?",
    a: "Да. После входа через Telegram или почту очки и кредиты привязаны к аккаунту.",
  },
  {
    q: "Это азартная игра на деньги?",
    a: "Нет. Это игровые турниры с внутриигровыми кредитами по правилам каждой кампании.",
  },
  {
    q: "На каких устройствах работает?",
    a: "В Telegram на телефоне и в браузере на miogames.ru.",
  },
];

const BENEFITS = [
  {
    title: "Живой банк",
    detail: "Доля от пула кампании, а не пустой бейдж за участие.",
    sprite: "/tappy/starGold.png",
    tone: "gold",
  },
  {
    title: "Минута на партию",
    detail: "Короткие сессии из чата: зашёл, сыграл, вышел.",
    sprite: "/tappy/sun.png",
    tone: "sun",
  },
  {
    title: "Свои кампании",
    detail: "Бренды и друзья запускают состязания и делятся ссылкой.",
    sprite: "/tappy/island-b.png",
    tone: "island",
  },
  {
    title: "Прогресс с собой",
    detail: "Telegram или почта: очки и кредиты не пропадают.",
    sprite: "/tappy/cloud-clean-0.png",
    tone: "cloud",
  },
];

const STEPS = [
  {
    n: "1",
    title: "Открой бота",
    detail: "Жми «Играть» или найди @miogames_bot.",
    art: "/tappy/cloud-clean-1.png",
  },
  {
    n: "2",
    title: "Выбери состязание",
    detail: "Живые кампании или ссылка от друга.",
    art: "/tappy/island-a.png",
  },
  {
    n: "3",
    title: "Играй в банк",
    detail: "Набери счёт и копи кредиты в общем пуле.",
    art: "/tappy/starGold.png",
  },
];

function useReveal<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      el.classList.add("is-in");
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          el.classList.add("is-in");
          io.disconnect();
        }
      },
      { threshold: 0.14, rootMargin: "0px 0px -6% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return ref;
}

function Reveal({
  className = "",
  id,
  children,
}: {
  className?: string;
  id?: string;
  children: React.ReactNode;
}) {
  const ref = useReveal<HTMLElement>();
  return (
    <section ref={ref as never} id={id} className={`mio-land-reveal ${className}`.trim()}>
      {children}
    </section>
  );
}

function TaglineReveal({ lines }: { lines: string[] }) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const words = lines.flatMap((line, li) => {
    const parts = line.split(/\s+/).filter(Boolean);
    return parts.map((w, wi) => ({
      w,
      key: `${li}-${wi}`,
      breakAfter: wi === parts.length - 1 && li < lines.length - 1,
    }));
  });

  useEffect(() => {
    const root = sectionRef.current;
    if (!root) return;
    const nodes = Array.from(root.querySelectorAll<HTMLElement>("[data-word]"));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      nodes.forEach((n) => n.classList.add("is-on"));
      return;
    }
    const ios: IntersectionObserver[] = [];
    nodes.forEach((node) => {
      const io = new IntersectionObserver(
        ([entry]) => {
          if (entry?.isIntersecting) {
            node.classList.add("is-on");
            io.disconnect();
          }
        },
        { threshold: 0.55, rootMargin: "-32% 0px -32% 0px" },
      );
      io.observe(node);
      ios.push(io);
    });
    return () => ios.forEach((io) => io.disconnect());
  }, []);

  return (
    <section ref={sectionRef} className="mio-land-tagline" aria-label="Слоган">
      <p className="mio-land-tagline-text">
        {words.map((item) => (
          <span key={item.key}>
            <span data-word className="mio-land-tagline-word">
              {item.w}
            </span>
            {item.breakAfter ? <br /> : " "}
          </span>
        ))}
      </p>
      <img className="mio-land-tagline-star" src="/tappy/starGold.png" alt="" />
    </section>
  );
}

function FaqItem({ q, a }: { q: string; a: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className={`mio-land-faq-item${open ? " is-open" : ""}`}>
      <button
        type="button"
        className="mio-land-faq-q"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
      >
        <span>{q}</span>
        <span className="mio-land-faq-chev" aria-hidden>
          {open ? "−" : "+"}
        </span>
      </button>
      <div id={id} role="region" className="mio-land-faq-a" hidden={!open}>
        <p>{a}</p>
      </div>
    </div>
  );
}

function IconMenu({ open }: { open: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d={open ? "M6 6l12 12M18 6L6 18" : "M4 7h16M4 12h16M4 17h16"}
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function MiogamesLandingPage({ onLogin }: { onLogin: () => void }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const navId = useId();

  useEffect(() => {
    if (!menuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  function goPlay() {
    window.location.href = TG_MINIAPP_URL;
  }

  function closeAnd(fn: () => void) {
    setMenuOpen(false);
    fn();
  }

  return (
    <div className="mio-land" data-testid="miogames-landing">
      <a className="mio-land-skip" href="#mio-land-main">
        К содержанию
      </a>

      <header className="mio-land-nav-wrap">
        <nav className="mio-land-nav" aria-label="Главная навигация">
          <a className="mio-land-nav-brand" href="/" aria-current="page">
            <img src="/mio-mark.png" alt="" width={28} height={28} />
            <span>MioGames</span>
          </a>
          <div className="mio-land-nav-actions">
            <button type="button" className="mio-land-btn mio-land-btn-ghost" onClick={onLogin}>
              Войти
            </button>
            <button type="button" className="mio-land-btn mio-land-btn-primary" onClick={goPlay}>
              Играть
            </button>
          </div>
          <button
            type="button"
            className="mio-land-nav-burger"
            aria-expanded={menuOpen}
            aria-controls={navId}
            aria-label={menuOpen ? "Закрыть меню" : "Открыть меню"}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <IconMenu open={menuOpen} />
          </button>
        </nav>
      </header>

      <div
        id={navId}
        className={`mio-land-drawer${menuOpen ? " is-open" : ""}`}
        hidden={!menuOpen}
      >
        <div className="mio-land-drawer-inner">
          <button type="button" className="mio-land-drawer-link" onClick={() => closeAnd(onLogin)}>
            Войти
          </button>
          <button type="button" className="mio-land-drawer-link" onClick={() => closeAnd(goPlay)}>
            Играть
          </button>
          <a className="mio-land-drawer-link" href="#how" onClick={() => setMenuOpen(false)}>
            Как это работает
          </a>
          <a className="mio-land-drawer-link" href="#faq" onClick={() => setMenuOpen(false)}>
            Вопросы
          </a>
        </div>
      </div>

      <main id="mio-land-main" className="mio-land-main">
        <section className="mio-land-hero">
          <div className="mio-land-hero-sky" aria-hidden>
            <img className="mio-land-hero-bg" src="/tappy/bg-toy-v2.png" alt="" />
            <img className="mio-land-float mio-land-float-sun" src="/tappy/sun.png" alt="" />
            <img
              className="mio-land-float mio-land-float-cloud-a"
              src="/tappy/cloud-clean-6.png"
              alt=""
            />
            <img
              className="mio-land-float mio-land-float-cloud-b"
              src="/tappy/cloud-clean-7.png"
              alt=""
            />
            <img
              className="mio-land-float mio-land-float-cloud-c"
              src="/tappy/cloud-clean-0.png"
              alt=""
            />
            <img
              className="mio-land-float mio-land-float-island"
              src="/tappy/island-c.png"
              alt=""
            />
            <img className="mio-land-float mio-land-float-star" src="/tappy/starGold.png" alt="" />
            <div className="mio-land-hero-wash" />
          </div>

          <div className="mio-land-hero-copy">
            <img
              className="mio-land-hero-logo"
              src="/mio-games-logo.png"
              alt="MioGames"
              width={180}
              height={160}
            />
            <h1 className="mio-land-hero-title">
              Турниры
              <br />
              в мини играх
            </h1>
            <p className="mio-land-hero-sub">
              Живой банк, короткие партии в Telegram и доля по результату.
            </p>
            <div className="mio-land-hero-cta">
              <button type="button" className="mio-land-btn mio-land-btn-primary mio-land-btn-xl" onClick={goPlay}>
                Играть бесплатно
              </button>
            </div>
            <p className="mio-land-proof">Без карты · старт за минуту · из Telegram</p>
          </div>
        </section>

        <TaglineReveal lines={["Играешь за место в банке.", "Не за лайки."]} />

        <Reveal className="mio-land-section mio-land-problem">
          <div className="mio-land-section-inner">
            <div className="mio-land-problem-art" aria-hidden>
              <img src="/tappy/rock-up-toy.png" alt="" />
              <img src="/tappy/rock-down-toy.png" alt="" />
            </div>
            <p className="mio-land-kicker">Зачем</p>
            <h2 className="mio-land-h2">Лента даёт лайки. Здесь счёт идёт в банк.</h2>
            <p className="mio-land-lead">
              Обычные мини игры заканчиваются рекордом в пустоту. В MioGames партия кормит общий
              пул кампании, а место в рейтинге решает, какую долю ты заберёшь.
            </p>
          </div>
        </Reveal>

        <Reveal className="mio-land-section mio-land-benefits-sec" id="benefits">
          <div className="mio-land-section-inner">
            <p className="mio-land-kicker">Что получаешь</p>
            <h2 className="mio-land-h2">После первой партии сложно уйти</h2>
            <ul className="mio-land-benefits">
              {BENEFITS.map((b) => (
                <li key={b.title} className={`mio-land-benefit mio-land-benefit--${b.tone}`}>
                  <img className="mio-land-benefit-sprite" src={b.sprite} alt="" />
                  <h3 className="mio-land-benefit-title">{b.title}</h3>
                  <p className="mio-land-benefit-detail">{b.detail}</p>
                </li>
              ))}
            </ul>
          </div>
        </Reveal>

        <Reveal className="mio-land-section mio-land-how" id="how">
          <div className="mio-land-section-inner">
            <p className="mio-land-kicker">Как это работает</p>
            <h2 className="mio-land-h2">Три шага до первой партии</h2>
            <ol className="mio-land-steps">
              {STEPS.map((s) => (
                <li key={s.n} className="mio-land-step">
                  <span className="mio-land-step-n">{s.n}</span>
                  <img className="mio-land-step-art" src={s.art} alt="" />
                  <h3 className="mio-land-step-title">{s.title}</h3>
                  <p className="mio-land-step-detail">{s.detail}</p>
                </li>
              ))}
            </ol>
          </div>
        </Reveal>

        <Reveal className="mio-land-section mio-land-proof-block">
          <div className="mio-land-section-inner">
            <div className="mio-land-playfield">
              <img className="mio-land-playfield-bg" src="/tappy/bg-toy.png" alt="" />
              <div className="mio-land-playfield-hud">
                <div className="mio-land-chip">
                  <span>Счёт</span>
                  <strong>128</strong>
                </div>
                <div className="mio-land-chip mio-land-chip-pool">
                  <span>Банк</span>
                  <strong>4 250</strong>
                </div>
              </div>
            </div>
            <figure className="mio-land-quote">
              <blockquote>
                «Открыл из чата, сыграл за сорок секунд, увидел свою долю в банке. Без установки и
                без долгих туториалов.»
              </blockquote>
              <figcaption>Артём Ковалёв · игрок из Telegram</figcaption>
            </figure>
            <ul className="mio-land-stats" aria-label="Факты о продукте">
              <li>
                <strong>&lt; 60 сек</strong>
                <span>типичная партия</span>
              </li>
              <li>
                <strong>0 ₽</strong>
                <span>вход без карты</span>
              </li>
              <li>
                <strong>TG + почта</strong>
                <span>два способа входа</span>
              </li>
            </ul>
          </div>
        </Reveal>

        <Reveal className="mio-land-section mio-land-faq-sec" id="faq">
          <div className="mio-land-section-inner">
            <p className="mio-land-kicker">Вопросы</p>
            <h2 className="mio-land-h2">Частые сомнения до первой партии</h2>
            <div className="mio-land-faq">
              {FAQ.map((item) => (
                <FaqItem key={item.q} q={item.q} a={item.a} />
              ))}
            </div>
          </div>
        </Reveal>

        <Reveal className="mio-land-section mio-land-final">
          <div className="mio-land-final-stage">
            <img className="mio-land-final-cloud" src="/tappy/cloud-clean-8.png" alt="" aria-hidden />
            <img className="mio-land-final-sun" src="/tappy/sun.png" alt="" aria-hidden />
            <img
              className="mio-land-final-logo"
              src="/mio-games-logo.png"
              alt=""
              width={120}
              height={107}
            />
            <h2 className="mio-land-h2">Готов к первой партии?</h2>
            <p className="mio-land-lead">
              Бесплатно. Без карты. Прогресс сохранится после входа в Telegram или по почте.
            </p>
            <button type="button" className="mio-land-btn mio-land-btn-primary mio-land-btn-xl" onClick={goPlay}>
              Играть бесплатно
            </button>
          </div>
        </Reveal>
      </main>

      <footer className="mio-land-footer">
        <div className="mio-land-footer-inner">
          <div className="mio-land-footer-brand">
            <img src="/mio-mark.png" alt="" width={24} height={24} />
            <span>MioGames</span>
          </div>
          <p className="mio-land-footer-note">Игровые турниры в Telegram</p>
          <nav className="mio-land-footer-links" aria-label="Юридическая информация">
            <a href="/terms">Пользовательское соглашение</a>
            <a href="/terms">Конфиденциальность</a>
            <a href={TG_MINIAPP_URL}>Бот @miogames_bot</a>
            <button type="button" onClick={onLogin}>
              Вход по почте
            </button>
          </nav>
        </div>
      </footer>
    </div>
  );
}
