# Caddy + same VPS as Skachuha

1. Point DNS `miogames.ru` / `www` A/AAAA to the VPS.
2. Deploy this repo to `/opt/miogames` (separate from `/opt/pricewatch`).
3. `cp .env.example .env.deploy` and fill secrets (own DB path, own bot later).
4. `docker compose up -d --build` in `/opt/miogames`.
5. Attach app container to pricewatch's docker network so Caddy can reach it:

```bash
docker network connect pricewatch_web miogames-app-1
```

(Network name may be `pricewatch_web` — check with `docker network ls`.)

6. Add `deploy/Caddyfile.miogames` site block to the live Caddy config and reload:

```bash
docker exec pricewatch-caddy-1 caddy reload --config /etc/caddy/Caddyfile
```

Or run a dedicated caddy for miogames on another internal path — simplest is one Caddy, two hosts.

7. Until the game bot exists, open https://miogames.ru in a browser; Telegram Mini App later.
