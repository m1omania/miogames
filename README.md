# Miogames

Telegram Mini App contests (squeeze / partner pools). Separate product from Skachuha.

- **Domain:** https://miogames.ru  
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

Caddy on the host (or pricewatch caddy) must route `miogames.ru` → `miogames-app:80`.
See `deploy/Caddyfile.miogames` and `deploy/CADDY.md`.

## Telegram URLs (не путать)

| Где | Что ставить | Что открывается |
|-----|-------------|-----------------|
| **Direct Link → Web App URL** (BotFather → Configure Mini App → MioGames) | `https://miogames.ru/` | адрес приложения для Direct Link (лучше не использовать для шаринга) |
| **Menu Button** | **`https://miogames.ru/`** (HTTPS, не `t.me/...`) | Mini App fullscreen (как «Open» в списке) |
| **Ссылки в уведомлениях / шаринг** | `https://t.me/miogames_bot?startapp=<slug>` (**Main Mini App**, без `/MioGames`) | fullscreen Mini App |
| **Кнопка «Открыть игру»** | `url` → тот же `t.me/miogames_bot?startapp=<slug>` | fullscreen Mini App (как ссылка) |
| **`web_app` → `https://miogames.ru/...`** | — | ❌ sheet / «страница» |
| **Обычный `https://miogames.ru/...` в тексте чата** | — | ❌ страница сайта / in-app browser |
| ~~`t.me/miogames_bot/MioGames?...`~~ | — | ❌ sheet с шапкой «mini app» |

Коротко: и ссылка, и кнопка — только **`t.me/miogames_bot?startapp=…`**. Не `web_app` на сайт и не Direct Link `/MioGames`.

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
