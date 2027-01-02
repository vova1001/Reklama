"""One daily DealDo digest. Only numeric aggregates leave the host."""
import argparse
from datetime import datetime, timedelta, timezone
import json
import math
from pathlib import Path
import re
import subprocess
import time
from urllib.parse import urlencode

from sample import ROOT, run, services
from telegram_send import grafana

TOPICS = ROOT / "ops/telegram.topics"
MOSCOW = timezone(timedelta(hours=3))
UNKNOWN = "нет данных"

# A stuck textfile exporter can serve the same good sample indefinitely.
# Only count minutes with recent checks of both the homepage and the API.
FRESH = "(time() - dealdo_sample_seconds <= 150)"
CHECKS = ('(dealdo_up{service="/"} * on(env) dealdo_up{service="/healthz"} '
          f'and on(env) {FRESH})[24h:1m]')
QUERIES = {
    "availability": f"100 * avg_over_time({CHECKS})",
    "minutes": f"count_over_time({CHECKS})",
    "requests": "sum by(env) (increase(dealdo_http_duration_seconds_count[24h]))",
    "errors": "increase(dealdo_backend_5xx_total[24h])",
    "p95": "1000 * histogram_quantile(0.95, sum by(env, le) (increase(dealdo_http_duration_seconds_bucket[24h])))",
    "backup": f"dealdo_backup_seconds and on(env) {FRESH}",
    "failed": f"dealdo_backup_failed and on(env) {FRESH}",
    "timer": f'dealdo_integration_configured{{service="restic"}} and on(env) {FRESH}',
    "cpu": '100 * (1 - avg(rate(node_cpu_seconds_total{mode="idle"}[24h])))',
    "memory": "100 * (1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)",
    "disk": f"max(dealdo_disk_percent and on(env) {FRESH})",
}

# Keep SQL fixed and use the same end instant as Prometheus for both databases.
COUNTS = """
SELECT (SELECT count(*) FROM public.users WHERE created_at >= cutoff - interval '24 hours' AND created_at < cutoff),
       (SELECT count(*) FROM public.tasks WHERE created_at >= cutoff - interval '24 hours' AND created_at < cutoff)
FROM (SELECT to_timestamp(current_setting('dealdo.report_end')::double precision) AS cutoff) bounds
"""


def business(env, now):
    try:
        row = run("docker", "exec", "-e",
                  f"PGOPTIONS=-c default_transaction_read_only=on -c statement_timeout=3000 -c dealdo.report_end={int(now)}",
                  services(env)["db"], "psql", "-XAtw", "-U", "ohvat", "-d", "ohvat", "-c", COUNTS)
        if re.fullmatch(r"[0-9]{1,19}\|[0-9]{1,19}", row):
            return row.split("|")
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    return UNKNOWN, UNKNOWN


def query(expr, now):
    """Run inside Prometheus, without publishing its port or reading credentials."""
    url = "http://127.0.0.1:9090/api/v1/query?" + urlencode({"query": expr, "time": now, "timeout": "5s"})
    values = {}
    try:
        body = json.loads(run("docker", "compose", "-f", str(Path(__file__).with_name("compose.yml")),
                              "exec", "-T", "prometheus", "wget", "-qO-", url))
        if body["status"] != "success" or body["data"]["resultType"] != "vector":
            return {}
        rows = body["data"]["result"]
        if not isinstance(rows, list):
            return {}
    except (OSError, subprocess.SubprocessError, KeyError, TypeError, ValueError):
        return {}
    for item in rows:
        try:
            env = item["metric"].get("env", "vps")
            value = float(item["value"][1])
        except (KeyError, TypeError, ValueError, IndexError, AttributeError, OverflowError):
            continue
        if env in ("vps", "dev", "prod") and math.isfinite(value) and value >= 0:
            values[env] = value
    return values


def fmt(value, suffix="", digits=0):
    return UNKNOWN if value is None else f"{value:.{digits}f}{suffix}"


def backup_status(metrics, now):
    stamp = metrics.get("backup")
    if metrics.get("failed") == 1:
        return "ошибка последнего запуска"
    if metrics.get("timer") == 0:
        return "таймер выключен"
    if stamp == 0:
        return "нет проверенной копии"
    if stamp is None or stamp > now:
        return UNKNOWN
    age = now - stamp
    state = "устарела" if age > 90000 else "проверена"
    return f"{state} {age / 3600:.1f} ч назад"


def digest(now):
    data = {key: query(expr, now) for key, expr in QUERIES.items()}
    end = datetime.fromtimestamp(now, MOSCOW)
    lines = [f"DealDo · 24 часа до {end:%d.%m.%Y %H:%M} МСК"]
    for env in ("dev", "prod"):
        if env == "prod" and not (ROOT / "prod/current").is_file():
            lines.append("\nPROD · не запущен")
            continue
        metrics = {key: rows[env] for key, rows in data.items() if env in rows}
        users, tasks = business(env, now)
        lines.append(f"\n{env.upper()}")
        if users == UNKNOWN:
            lines.append("Новые аккаунты и задания · нет данных")
        else:
            lines.append(f"Новых аккаунтов {users} · создано заданий {tasks}")
        lines.append(f"Grafana за сутки · {grafana(env, at=now)}")
        if not metrics:
            lines.append("Мониторинг и резервные копии · нет данных")
            continue
        total, errors = metrics.get("requests"), metrics.get("errors")
        # Counter resets and short-lived series can make the estimates inconsistent.
        share = 100 * errors / total if total and errors is not None and errors <= total else None
        minutes = metrics.get("minutes")
        coverage = fmt(min(100, 100 * minutes / 1440) if minutes is not None else None, "%", 1)
        lines.extend([
            f"Доступность сайта и API {fmt(metrics.get('availability'), '%', 2)} · покрытие {coverage}",
            f"Оценка за сутки · запросов {fmt(total)} · 5xx {fmt(errors)}"
            + (f" ({fmt(share, '%', 2)})" if share is not None else ""),
            f"Время ответа p95 {fmt(metrics.get('p95'), ' мс')}",
            f"Резервная копия · {backup_status(metrics, now)}",
        ])
    if any("vps" in rows for rows in data.values()):
        lines.extend(["\nОбщий VPS",
                      f"CPU в среднем {fmt(data['cpu'].get('vps'), '%', 1)}",
                      f"Занято сейчас · RAM {fmt(data['memory'].get('vps'), '%', 1)} "
                      f"· диск {fmt(data['disk'].get('vps'), '%', 1)}"])
    else:
        lines.append("\nОбщий VPS · нет данных")
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preview", action="store_true", help="print locally without sending")
    if parser.parse_args(argv).preview:
        print(digest(int(time.time())))
        return 0
    try:
        topics = json.loads(TOPICS.read_text())
    except FileNotFoundError:
        return 0
    except (OSError, ValueError):
        return 1
    if not isinstance(topics, dict) or "reports" not in topics:
        return 0
    if type(topics["reports"]) is not int or topics["reports"] <= 0:
        return 1
    from telegram_send import send
    return 0 if send("reports", digest(int(time.time()))) else 1


if __name__ == "__main__":
    raise SystemExit(main())
