"""Generate Alertmanager receivers without embedding credentials or third party labels."""
import json
from pathlib import Path
import re
from telegram_send import checked_topics, token_ok


def config(chat, topics):
    if not re.fullmatch(r"-?[1-9][0-9]{0,15}", chat):
        raise ValueError("Invalid chat ID")
    if topics:
        checked_topics(topics)
        if not chat.startswith("-"):
            raise ValueError("Forum expected")
    routing = """route:
  receiver: warning
  group_by: [alertname, env, service, method, route]
  group_wait: 20s
  group_interval: 5m
  repeat_interval: 4h
  routes:
    - receiver: dev
      matchers: ['alertname="DealDoDeliveryTest"', 'env="dev"']
      group_wait: 5s
      group_interval: 30s
    - receiver: backup
      matchers: ['channel="backup"']
    - receiver: security
      matchers: ['channel="security"']
    - receiver: sentry
      matchers: ['channel="sentry"']
    - receiver: dev
      matchers: ['env="dev"']
    - receiver: critical
      matchers: ['severity="critical"']
      group_wait: 10s
      repeat_interval: 1h
inhibit_rules:
  - source_matchers: ['alertname="Route5xxBurst"']
    target_matchers: ['alertname="Route5xx"']
    equal: [env, method, route]
  - source_matchers: ['alertname="DiskCritical"']
    target_matchers: ['alertname="DiskFullSoon"']
  - source_matchers: ['alertname="HighErrorRate"']
    target_matchers: ['alertname="BackendErrors"']
    equal: [env]
  - source_matchers: ['alertname="BackupJobFailed"']
    target_matchers: ['alertname="BackupStale"']
    equal: [env]
receivers:
"""
    for channel in ("critical", "warning", "dev", "security", "sentry", "backup"):
        routing += f"""  - name: {channel}
    telegram_configs:
      - bot_token_file: /etc/alertmanager/token
        chat_id: {chat}
"""
        if topics:
            routing += f"        message_thread_id: {topics[channel]}\n"
        routing += """        send_resolved: true
        parse_mode: HTML
        message: |-
          {{- $env := or .CommonLabels.env "dev" -}}
          {{- $alert := index .Alerts 0 -}}
          {{ if eq .Status "resolved" }}✅ Снято{{ else if eq .CommonLabels.severity "critical" }}🔴 Срочно{{ else }}🟡 Внимание{{ end }} · DealDo · {{ or .CommonLabels.env "VPS" }}
          {{ .CommonLabels.alertname }}{{ with .CommonLabels.service }} · {{ . }}{{ end }}{{ with .CommonLabels.method }} · {{ . }}{{ end }}{{ with .CommonLabels.route }} {{ . }}{{ end }}
          {{ $alert.Annotations.summary }}{{ if eq .Status "firing" }}{{ with $alert.Annotations.value }} {{ . }}{{ end }}{{ end }}
          {{ if .CommonLabels.route }}<a href="https://grafana.dealdo.site/d/dealdo-http?var-env={{ $env }}&amp;var-method={{ .CommonLabels.method }}&amp;var-route={{ .CommonLabels.route }}&amp;time={{ $alert.StartsAt.UnixMilli }}&amp;time.window=1800000">Маршрут в Grafana</a> · <a href="https://grafana.dealdo.site/d/dealdo-http?var-env={{ $env }}&amp;var-method={{ .CommonLabels.method }}&amp;var-route={{ .CommonLabels.route }}&amp;time={{ $alert.StartsAt.UnixMilli }}&amp;time.window=1800000&amp;viewPanel=15">Журнал API</a>
          {{ end }}<a href="https://grafana.dealdo.site/d/dealdo-dev?var-env={{ $env }}&amp;from=now-1h&amp;to=now">Grafana · VPS и сервисы</a>
"""
    return routing


if __name__ == "__main__":
    token = Path("telegram.token").read_text().strip()
    if not token_ok(token):
        raise SystemExit("Invalid Telegram token format")
    path = Path("telegram.topics")
    mapping = checked_topics(json.loads(path.read_text())) if path.exists() else None
    print(config(Path("telegram.chat").read_text().strip(), mapping), end="")
