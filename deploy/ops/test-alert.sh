#!/usr/bin/env bash
# Inject a short-lived synthetic warning into the private Alertmanager only.
set -euo pipefail
cd "$(dirname "$0")"
[[ -s telegram.topics && -s alerts/token ]] || { echo 'Сначала подключи Telegram с темами.'; exit 1; }
identifier="DealDoDeliveryTest_$(date -u +%s)"
end=$(date -u -d '+2 minutes' +%Y-%m-%dT%H:%M:%SZ)
docker compose exec -T alertmanager amtool --alertmanager.url=http://127.0.0.1:9093 \
  alert add "$identifier" env=dev severity=warning service=test \
  --annotation='summary="Тест доставки DealDo. Сайт работает в обычном режиме."' --end="$end"
echo "Alertmanager принял $identifier. Проверь тему DEV через минуту и снятие алерта через 5–7 минут."
