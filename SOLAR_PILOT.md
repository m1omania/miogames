# Solar pilot (клиентский проект)

Отдельная линия разработки под Solar Group на базе MioGames.
Платформа `miogames.ru` и этот пилот могут расходиться — это ок.

## Как устроено сейчас

- Solar stage работает в Kubernetes Solar; UI Solar включается по хосту
  `games.devastation.ru` (`isSolarHost()`). Исходный `solar.miogames.ru` также поддерживается.
- Staging-домен Solar: **https://games.devastation.ru**
- Локально: `?site=solar` или `localStorage.solar.dev=1`
- Игра: один слот (`SOLAR_GAME_SLUG` / `VITE_SOLAR_GAME_SLUG`)
- Баллы: источник истины у нас → `GET /api/solar/wallet`
- Адаптер Solar API: **есть** (`SolarApiClient`), локально по умолчанию
  `SOLAR_API_MODE=mock`; stage использует `live` и настройки из Vault.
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

## Инфраструктура Solar

Рабочий репозиторий: https://github.com/solar-group-tech/miogames.
Все исходные ветки и коммиты перенесены из `m1omania/miogames` с сохранением
истории. Stage собирается только из `solar-pilot` и доступен на
https://games.devastation.ru. Настройки, Vault и CI/CD: [`.deploy/STAGE.md`](.deploy/STAGE.md).
