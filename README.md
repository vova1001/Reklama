# Охват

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

Все — переменные окружения, образец — `.env.example` (без значений). Паролей и ключей в репозитории нет.
Лимиты запросов (`RATE_LIMIT_*`, `TELEGRAM_WEBHOOK_*`) считаются в памяти процесса; для нескольких серверов задайте
`REDIS_URL` — лимиты станут общими (при сбое Redis временно считаются в памяти, сайт работает).

Фото из приложения (аватар, обложки, примеры работ) по умолчанию хранятся в PostgreSQL (`MEDIA_STORE=postgres` —
подходит для хостинга без диска). Переход на S3-совместимое хранилище (Cloudflare R2, Яндекс Object Storage, MinIO) —
`MEDIA_STORE=s3` и `STORAGE_ENDPOINT`, `STORAGE_BUCKET`, `STORAGE_REGION`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`,
без правки кода; уже загруженные файлы — перенести копией ключей `media/…` из таблицы `media_blobs` в корзину.
Лимиты фото и заданий — `MEDIA_*`, `RATE_LIMIT_UPLOAD_*`, `TASKS_MAX_PER_USER`, `MODERATION_SUBMITS_PER_DAY`.
Redis (`REDIS_URL`; локально — сервис `redis` в docker-compose, на Render — Key Value `ohvat-kv`) — лимиты и черновики
форм редактора; без него — память процесса и PostgreSQL. Проверка заданий и анкет — `MODERATION_MODE`: `auto` (по умолчанию, сразу публикуются) или `manual` (ждут модератора).

Подтверждение соцсетей автора: Telegram работает с ботом (`TELEGRAM_*`) — автор добавляет бота в канал или группу;
YouTube — ключи Google + `TOKEN_ENC_KEY` (токены площадок хранятся только зашифрованно, AES-256-GCM;
`openssl rand -base64 32`; при переезде перенести тот же ключ) и redirect URI `${PUBLIC_URL}/api/social/youtube/callback`
в Google Cloud. Остальные площадки — «Скоро». Цифры обновляются раз в `SOCIAL_REFRESH_HOURS` (24).

Бесплатный Render усыпляет сервис через 15 минут без запросов: `KEEPALIVE_URL` (= `PUBLIC_URL`) включает самопинг —
бэкенд раз в 10 минут запрашивает `KEEPALIVE_URL/healthz` через публичный адрес (в журнал — только ошибки); пусто —
выключено. Workflow `.github/workflows/keepalive.yml` — запасной.
