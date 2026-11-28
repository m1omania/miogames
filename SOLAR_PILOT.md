# Solar pilot (клиентский проект)

Отдельная линия разработки под Solar Group на базе MioGames.
Платформа `miogames.ru` и этот пилот могут расходиться — это ок.

## Как устроено сейчас

- **Solar staging:** https://games.devastation.ru (k8s + CI)
- Репо: https://github.com/solar-group-tech/miogames (ветка `solar-pilot`)
- Секреты: Vault `solargroup/kv/stage/miogames` (не в git)
- БД: **PostgreSQL** (`DATABASE_URL=postgresql+psycopg://…`)
- Медиа: S3/Spaces (`MEDIA_STORAGE=s3`)
- UI Solar: `games.devastation.ru` / legacy `solar.miogames.ru` (`isSolarHost()`)
- Локально: `?site=solar` или `localStorage.solar.dev=1`
- Игра: один слот (`SOLAR_GAME_SLUG` / `VITE_SOLAR_GAME_SLUG`)
- Баллы: источник истины у нас → `GET /api/solar/wallet`
- Адаптер: `SolarApiClient` (`mock` локально, `live` на stage из Vault)
- Эндпоинты: `/api/solar/oauth/*`, `/api/solar/rules`, `/api/solar/rewards/grant`
- Redirect: `https://games.devastation.ru/auth/solar/callback`
- Vault / CI: [`.deploy/STAGE.md`](.deploy/STAGE.md)

## Цель пилота

1. Продукт под клиента на их инфре.
2. SSO + промокоды через Solar Game Platform API.
3. Разработка через push → CI; секреты только в Vault.

## Что дальше

1. ~~Адаптер + mock / live UX~~ — сделано.
2. ~~Handoff на devastation + Postgres/S3 в Vault~~ — сделано.
3. Прогнать live SSO + grant на https://games.devastation.ru (нужен доступ к `*.devastation.ru` / VPN).
4. Grafana / k8s namespace — уточнить у Виктора при необходимости.

## Ветки

- `solar-pilot` — клиентская линия Solar (stage собирается только из неё)
- `main` — общая платформа MioGames
