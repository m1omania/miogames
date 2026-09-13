# Miogames

Telegram Mini App contests (squeeze / partner pools). Separate product from Skachuha.

- **Domain:** https://miogames.ru  
- **Balances:** fresh (not shared with Skachuha)  
- **Bot:** configure later (`TG_BOT_TOKEN`)  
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

## Env

| Var | Purpose |
|-----|---------|
| `PUBLIC_BASE_URL` | `https://miogames.ru` |
| `TG_BOT_TOKEN` | game bot (later) |
| `TG_BOT_USERNAME` | without `@` |
| `TG_PROXY` | if api.telegram.org blocked |
| `DATABASE_URL` | sqlite or postgres — **not** pricewatch DB |
| `CORS_ORIGINS` | `https://miogames.ru` |

## Split policy

- No shared users/wallets with Skachuha  
- Active Skachuha contests finish there; new ones live here  
- Mini App URL points here once the bot is ready  
