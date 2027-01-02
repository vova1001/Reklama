"""Host-side fallback for the monitoring stack. Telegram delivery needs no Docker."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
import time

from telegram_send import BASE, grafana, send

PROM = "http://127.0.0.1:9090"
ALERTS = "http://alertmanager:9093"
STATE = BASE / "data/watch.json"
GRACE = 180


def probe():
    def run(*cmd):
        return subprocess.check_output(
            ["docker", "compose", "exec", "-T", "prometheus", *cmd],
            cwd=Path(__file__).resolve().parent, timeout=8,
            stdin=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    reason = "Docker или Prometheus недоступен"
    try:
        run("promtool", "check", "ready", "--url=" + PROM)
        reason = "Alertmanager недоступен из Prometheus"
        run("promtool", "check", "ready", "--url=" + ALERTS)
        reason = "Prometheus не видит Alertmanager для отправки оповещений"
        response = json.loads(run("wget", "-qO-", PROM + "/api/v1/alertmanagers"))
        if response["status"] == "success" and any(
                row["url"] == ALERTS + "/api/v2/alerts"
                for row in response["data"]["activeAlertmanagers"]):
            return ""
    except (OSError, subprocess.SubprocessError, ValueError, TypeError, KeyError):
        pass
    return reason  # Never include subprocess output, credentials or discovered URLs.


def store(path, state):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as out:
        tmp = Path(out.name)
        try:
            json.dump(state, out)
            out.flush()
            tmp.replace(path)
        finally:
            tmp.unlink(missing_ok=True)


def tick(problem, now, path=STATE):
    """Debounce transient restarts, then retry each transition until acknowledged."""
    state = json.loads(path.read_text()) if path.exists() else {}
    status = state.get("status")
    link = grafana("dev")  # Shared host panels are visible even before the first PROD release.
    if not problem:
        if status in ("sent", "pending"):
            note = " Сбой был во время недоступности уведомлений." if status == "pending" else ""
            if not send("critical", f"✅ DealDo · VPS · Мониторинг восстановлен.{note}\n"
                        f"Prometheus и Alertmanager доступны, адрес доставки найден.\n{link}"):
                return False
        path.unlink(missing_ok=True)
        return True
    if status == "sent":
        return True
    if status != "pending":
        # A long pause between two isolated failures is not a continuous outage.
        since = state["since"] if state and 0 <= now - state["last"] <= 120 else now
        if now - since < GRACE:
            store(path, dict(since=since, last=now))
            return True
        store(path, dict(status="pending"))
    if not send("critical", f"🔴 DealDo · VPS · Сбой мониторинга от 3 минут\n{problem}. "
                f"Оповещения могут не доходить. Проверьте Docker на VPS.\n{link}", silent=False):
        return False
    store(path, dict(status="sent"))
    return True


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="probe only, no state changes or messages")
    check = parser.parse_args().check
    issue = probe()
    if issue:
        print(issue)
    if check:
        raise SystemExit(int(bool(issue)))
    if not tick(issue, int(time.time())):
        raise SystemExit("Telegram не подтвердил доставку. Повтор при следующей проверке.")
