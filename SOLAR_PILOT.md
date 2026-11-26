# Solar pilot (клиентский проект)

Отдельная линия разработки под Solar Group на базе MioGames.
Платформа `miogames.ru` и этот пилот могут расходиться — это ок.

## Как устроено сейчас

- Один деплой на VPS; UI Solar включается по хосту `solar.miogames.ru` (`isSolarHost()`).
- Staging-домен: **https://solar.miogames.ru**
- Локально: `?site=solar` или `localStorage.solar.dev=1`
- Игра: один слот (`SOLAR_GAME_SLUG` / `VITE_SOLAR_GAME_SLUG`)
- Баллы: источник истины у нас → `GET /api/solar/wallet`
- Адаптер Solar API: **есть** (`SolarApiClient`), по умолчанию `SOLAR_API_MODE=mock`
- Эндпоинты партнёра: `/api/solar/oauth/*`, `/api/solar/rules`, `/api/solar/rewards/grant`
- UI: кошелёк → «Привязать Solar» / «Купить» промокод

## Цель пилота

1. Локально / на `solar.miogames.ru` довести продукт под клиента.
2. Подключить Solar Game Platform API (SSO + промокоды).
3. Отдать репозиторий/сборку команде Solar на их инфру (без секретов в git).

## Что дальше (порядок работ)

1. ~~Адаптер `SolarApiClient` + mock~~ — сделано.
2. ~~UX: привязка Solar при покупке промокода~~ — сделано (отдельная кнопка опциональна).
3. Получить `SOLAR_APP_ID` / `SOLAR_CLIENT_SECRET`, выставить `SOLAR_API_MODE=live`.
4. Handoff: README + `.env.example`, секреты только в их env.

## Ветки

- `solar-pilot` — эта клиентская линия
- `main` / другие — общая платформа MioGames
