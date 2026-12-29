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
          {{ if eq .Status "resolved" }}✅ Снято{{ else if eq .CommonLabels.severity "critical" }}🔴 Срочно{{ else }}🟡 Внимание{{ end }} · DealDo · {{ or .CommonLabels.env "VPS" }}
          {{ .CommonLabels.alertname }} {{ .CommonLabels.service }} {{ .CommonLabels.method }} {{ .CommonLabels.route }}
          {{ with index .Alerts 0 }}{{ .Annotations.summary }}{{ if eq $.Status "firing" }} {{ .Annotations.value }}{{ end }}{{ end }}
          https://grafana.dealdo.site/d/{{ if .CommonLabels.route }}dealdo-http{{ else }}dealdo-dev{{ end }}?var-env={{ or .CommonLabels.env "dev" }}
"""
    return routing


if __name__ == "__main__":
    token = Path("telegram.token").read_text().strip()
    if not token_ok(token):
        raise SystemExit("Invalid Telegram token format")
    path = Path("telegram.topics")
    mapping = checked_topics(json.loads(path.read_text())) if path.exists() else None
    print(config(Path("telegram.chat").read_text().strip(), mapping), end="")
