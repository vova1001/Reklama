# Мониторинг и восстановление DealDo

[Журнал действий пользователей и ежедневные зашифрованные выгрузки](activity/README.md) подключаются отдельно для DEV и PROD.

Для установки Telegram с темами и локальных копий см. [пошаговую настройку](TELEGRAM.md).

## Установка на Servury

Дождитесь успешного CD DEV и проверьте A-запись grafana.dealdo.site на 68.164.180.64.
Выполните от root по SSH из чистой копии ветки dev.

    cd /opt/reklama-source && git pull --ff-only origin dev && bash deploy/ops/install.sh --setup

Установщик сверяет версию с развёрнутым DEV, обновляет контейнеры мониторинга
и проверяет доступность Grafana. При смене маршрутов он кратко перезапускает
Caddy. Предыдущий файл сохраняется в /opt/reklama/ops/Caddyfile.before.
PROD остаётся выключенным до самостоятельного релиза.

Панель [Grafana](https://grafana.dealdo.site) использует отдельную учётную
запись techlead. Посмотрите начальный пароль в приватном терминале и
смените его в Grafana. После первого запуска изменение .env не обновляет
пароль в базе. Разработчикам создайте отдельные аккаунты Viewer.

    sed -n 's/^OPS_PASSWORD=//p' /opt/reklama/ops/.env

На каждом вопросе Enter пропускает интеграцию. Повторный запуск мастера
и отдельная проверка доступны после установки.

    bash /opt/reklama/ops/setup.sh
    bash /opt/reklama/ops/verify.sh

* **Telegram**. Приготовьте отдельный токен бота и числовой ID закрытого
  чата. После подтверждения отправляется тест и перезапускается Alertmanager.
  Режим одного чата предназначен только для Alertmanager.
* **Sentry SaaS**. Используйте отдельный проект DEV. Введите DSN в доверенном
  SSH-сеансе. Обновится только контейнер backend с кратким перерывом работы DEV.
  Скрипт проверяет запуск обработчика, тестовое событие наружу не отправляется.
  Для ошибок 5xx и паник передаются шаблон маршрута, метод, код поддержки
  при наличии и ограниченные технические детали. Из браузера передаются
  категория и позиция ошибки без текста, URL, cookies или пользовательского ID.
  Это выборка с ограничением частоты. Подробность и доступность доставки
  проверяйте в проекте Sentry. Отключение через bash /opt/reklama/ops/sentry.sh dev disable.
* **[Резервные копии](backup/README.md)**. Подготовьте независимый приватный
  S3-бакет, ключи для него и пароль restic. Храните пароль, ключи шифрования
  приложения и конфигурацию среды в защищённом месте вне VPS. Мастер запускает
  полную проверку до включения таймера. Учтите трафик, ежедневное чтение и
  стоимость хранения. Автоматического удаления снимков нет.
* **[Внешняя проверка](external/README.md)**. Работает через GitHub Actions
  независимо от VPS. Для приостановки проверок Grafana задайте UPTIME_GRAFANA=false. Для
  оповещений при полной недоступности сервера отдельно задайте секреты
  UPTIME_BOT_TOKEN и UPTIME_CHAT_ID. Не присылайте токены в чат или Git.

Интеграции добавляются в DEV по выбору. Для PROD нужны свои DSN и хранилище
после первого релиза. Фильтр окружения в Grafana разделяет данные визуально.
Все пользователи этой организации должны иметь право видеть обе среды.

## Live monitoring

The overview (/d/dealdo-dev) links to /d/dealdo-http. Select dev or prod, then
filter by method and route template. The left table shows counts by HTTP status
since this backend process started. The right table estimates volume in the
selected range. Increase/rate need multiple scrapes and can miss the first
request of a new series. The p95 and p99 graphs use histogram buckets.
Backend data includes internal API calls, excludes health probes and does not
cover requests that never reached Go (e.g. broken DNS, proxy or client network).

dealdo-live.timer runs every 15s. It reads a fixed loopback endpoint via docker
exec, PostgreSQL and Redis statistics, docker stats and sanitized event logs.
The backend metric port must stay private. Prometheus scrapes every 15s,
Grafana refreshes every 15s. Allow a few cycles. HTTPS checks run every minute.
The DB slow gauge counts active queries older than 1s at sampling time.
Memory is the Docker CLI estimate. Redis maxmemory and container RAM are distinct.
Activity includes monitoring traffic. PROD remains inactive before first release.

Use the 32-character X-Support-ID from a 5xx response in the support field.
This filters error logs, not graph labels. No user identity is included.
The app shows a code for supported API and upload errors when a header exists.
Error details stay on the host. Browser reports are untrusted (one per page).
Loki reads selected fields only, up to 10k lines/container per interval and
120s of history on catch-up, with at most 500 non-5xx HTTP rows per service.
High volume or container replacement can drop logs. Request counters are
independent of this sampling. Counters reset on backend restart.
The alerts include bursts of 5xx, sustained slow routes (except long
polls and media), deadlocks, Redis errors and collector failures.
Use independent external monitoring for a complete VPS or network outage.

Point grafana.dealdo.site to 68.164.180.64 before installing. The installer
also migrates the original admin.dev route and keeps existing Grafana volumes.
The env selector filters metrics, events and alerts. VPS and monitoring
targets are shared. PROD starts sampling on the first successful prod/current
release marker, independent of container health. Before that it stays disabled.
The production backup marker is data/prod-backup-ok. Object storage checks
follow deploy/storage.yml. Selecting an environment is not an access boundary.
