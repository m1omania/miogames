# Miogames

Solar pilot stage: https://games.devastation.ru, branch `solar-pilot` in
https://github.com/solar-group-tech/miogames. Deployment, Vault and CI/CD details:
[`.deploy/STAGE.md`](.deploy/STAGE.md).

Telegram Mini App contests (squeeze / partner pools). Separate product from Skachuha.

- **Domain:** https://miogames.ru  
- **Solar white-label:** https://solar.miogames.ru (SOLARGROUP cabinet shell; Host → same miogames app)  
- **Balances:** fresh (not shared with Skachuha)  
- **Bot:** `@miogames_bot`  
- **Infra:** same VPS as Skachuha, **second** docker compose

## Local

```bash
cp .env.example .env
# backend
cd backend && python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8081
# frontend
cd frontend && npm ci && npm run dev -- --port 5174
```

## Prod (same VPS as pricewatch)

```bash
# on server
cd /opt/miogames
cp .env.example .env.deploy   # fill secrets
docker compose up -d --build
```

Caddy on the host (or pricewatch caddy) must route `miogames.ru` and `solar.miogames.ru` → `miogames-app:80`.
See `deploy/Caddyfile.miogames` and `deploy/CADDY.md`.

Local preview of Solar shell: open `http://localhost:5174/?site=solar` or `localStorage.setItem('solar.dev','1')`.

## Telegram URLs (не путать)

Два разных режима Telegram:

| Ссылка | Режим | Как открывается |
|--------|--------|-----------------|
| `https://t.me/miogames_bot` или `…?startapp=…` | **Main Mini App** | приложение (как «Open» в списке) |
| `https://t.me/miogames_bot/miogames` (short name) | **Direct Link** | «страница» / sheet с шапкой mini app |

**Важно (BotFather):** если создан Direct Link с short name `miogames`, Telegram **переписывает** Menu Button на `t.me/miogames_bot/miogames`, даже если через API ставишь `https://miogames.ru/`. У Скачухи Menu Button остаётся `https://skachuha.ru/`, потому что Direct Link там нет.

**Что сделать:** BotFather → `@miogames_bot` → Mini Apps → **удалить** Direct Link `miogames` / `MioGames`. Оставить только **Main Mini App** (`https://miogames.ru/`). Потом Menu Button снова поставить на `https://miogames.ru/` (или дождаться рестарта worker — он вызывает `setChatMenuButton`).

| Где | Что ставить |
|-----|-------------|
| **Main Mini App** (BotFather) | `https://miogames.ru/` |
| **Menu Button** | `https://miogames.ru/` (не `t.me/.../miogames`) |
| **Уведомления / шаринг / «Открыть игру»** | `https://t.me/miogames_bot?startapp=<slug>` |
| ❌ Direct Link `/miogames` | не создавать / удалить — ломает Menu Button в «страницу» |

## Env

| Var | Purpose |
|-----|---------|
| `PUBLIC_BASE_URL` | `https://miogames.ru` |
| `TG_BOT_TOKEN` | game bot |
| `TG_BOT_USERNAME` | without `@` |
| `TG_PROXY` | if api.telegram.org blocked |
| `DATABASE_URL` | sqlite or postgres — **not** pricewatch DB |
| `CORS_ORIGINS` | `https://miogames.ru` |

## Split policy

- No shared users/wallets with Skachuha  
- Active Skachuha contests finish there; new ones live here  
- Mini App URL points here once the bot is ready  
