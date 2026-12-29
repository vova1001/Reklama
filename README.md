# DealDo

Площадка рекламы у авторов видео с оплатой за результат. В проекте есть публичные страницы, вход, кабинет бизнеса и автора, редакторы и модерация. [Архитектура фронтенда и проверки](frontend/README.md).

## Запуск

Нужен Docker с Compose.

```sh
docker compose up --build        # или: make dev (создаст .env со случайным паролем базы)
```

Сайт откроется на http://localhost:8000. API: http://localhost:8000/api/home, проверка живости: http://localhost:8000/healthz.

Если Docker Hub недоступен, задайте зеркало: `REGISTRY=mirror.gcr.io/library docker compose up --build`.
Если вы за корпоративным прокси с собственным сертификатом, положите `*.crt` в `backend/certs/` и `frontend/certs/`
(в git эти файлы не попадают).

## Команды

| Команда | Что делает |
|---|---|
| `make dev` | поднимает всё в Docker: база, API, сайт, nginx на :8000 |
| `make test` | тесты бэка в Docker: модульные и интеграционные на настоящей PostgreSQL, покрытие |
| `make e2e` | e2e на Playwright против поднятого сайта (375 / 768 / 1440) |
| `make screens` | скриншоты главной 375 / 768 / 1440 в `project/screens/` |
| `make lint` | `gofmt`, `go vet`, `npm run check` |
| `make gen` | код `store` из SQL (sqlc) и типы фронта из `backend/api/openapi.yaml` |
| `make down` | остановить |

Для e2e и скриншотов на машине нужны Node 22 и `cd frontend && npm ci && npx playwright install chromium`.

## Устройство

```
backend/    Go 1.25: api/openapi.yaml (контракт), cmd/server, internal/{transport/{http,telegram},service,repository,ratelimit,gateway,store,domain,config,logx}, migrations/, queries/
frontend/   Next.js + Tailwind 4: src/{app,features,shared,server,content,lib,scripts,styles}, public/{fonts,img}, tests/e2e
deploy/     nginx.conf — единый вход: / → сайт, /api и /healthz → API
project/    бриф, ТЗ, макет, задачи (handoff/), architecture.md, screens/
```

Подробно — в [`project/architecture.md`](project/architecture.md).

## Данные главной

Темы, тарифы и вопросы хранятся в PostgreSQL (таблицы `categories`, `plans`, `plan_features`, `faq`), начальные данные —
миграция `backend/migrations/00002_seed_home.sql`. Сайт берёт их из `GET /api/home` при каждом запросе (кэш 30 секунд).
Пока нет кабинета, правка — новой миграцией или SQL в базе.

## Настройки

Пример настроек находится в [`.env.example`](.env.example). Для DEV и PROD используйте отдельные секреты.

В локальном Compose и на Servury сервис `redis` хранит данные сессий, коды входа, лимиты запросов и черновики.
При заданном `REDIS_URL` для авторизации нужен Redis. Для черновиков резервным хранилищем служит PostgreSQL,
а при сбое общего лимитера запросы временно ограничивает сам процесс.

Локально медиа сохраняются в PostgreSQL (`MEDIA_STORE=postgres`). На DEV файл [storage.yml](deploy/storage.yml)
подключает приватный S3 в SeaweedFS. При переносе файлов [скрипт подключения DEV](deploy/connect-dev.sh)
копирует исходные объекты и сверяет данные перед переключением.
Лимиты фото и заданий задают `MEDIA_*`, `RATE_LIMIT_UPLOAD_*`, `TASKS_MAX_PER_USER` и `MODERATION_SUBMITS_PER_DAY`.
Для модерации `MODERATION_MODE=auto` сразу публикует отправленное задание или анкету, а `manual` оставляет их на проверке.

Подтверждение соцсетей автора: Telegram работает с ботом (`TELEGRAM_*`) — автор добавляет бота в канал или группу;
YouTube — ключи Google + `TOKEN_ENC_KEY` (токены площадок хранятся только зашифрованно, AES-256-GCM;
`openssl rand -base64 32`; при переезде перенести тот же ключ) и redirect URI `${PUBLIC_URL}/api/social/youtube/callback`
в Google Cloud. Остальные площадки — «Скоро». Цифры обновляются раз в `SOCIAL_REFRESH_HOURS` (24).

## Выкладка и мониторинг

После проверки ветки `dev` GitHub Actions публикует образы в GHCR и обновляет [DEV](https://dev.dealdo.site).
Выпуск в PROD выполняется отдельно через `main` после приёмки той же версии на DEV.
Доступность сайта проверяют [CD DEV](.github/workflows/cd-dev.yml) и [внешний мониторинг](.github/workflows/availability.yml).

- [Порядок выпуска](CONTRIBUTING.md)
- [Устройство VPS и подключение домена](deploy/README.md)
- [Grafana, Telegram и резервное копирование](deploy/ops/README.md)
