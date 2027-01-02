"""One DEV rehearsal. Run explicitly from drill.sh, never from an application release."""
from contextlib import closing
import http.client
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import time

import forum_files
import risk
import sentry_issues as sentry
from telegram_send import BASE, TOPICS, grafana, send
from telegram_config import config

DATA = BASE / "data"
ERROR = "URIError"


def require(ok):
    if not ok:
        raise ValueError()


def report_file(tag):
    # Use only the already verified DEV recipient. No export or database rows.
    sys.path.insert(0, str(BASE / "activity"))
    import export
    import vps_identity
    settings = export.load_config(export.DATA / "dev")
    payload = f"DealDo DEV test {tag}\n".encode()
    encrypted = subprocess.run(["age", "-r", settings["recipient"]], input=payload, capture_output=True,
                               timeout=15, check=True, env=export.ENV).stdout
    vps_identity.verify("dev", encrypted, payload)
    return forum_files.document(settings["forum"], f"test-dev-{tag}.txt.age", encrypted,
                                f"🧪 Тест {tag} · Reports DEV · проверка шифрования, без данных пользователей.\n"
                                + grafana("dev"))


def topic_test(topic, tag):
    text = f"🧪 Тест {tag} · {TOPICS[topic]} · проверка доставки. Реальной аварии нет.\n"
    if topic == "security":
        bound, _ = risk.destination("dev")
        require(risk.private_json(risk.DATA / "dev.binding") == bound)
        risk.query("dev")  # Read-only. Never print the result or reset cooldowns.
        risk.deliver(bound, text + "DEV · проверены БД и правила по ID.", silent=True)
        return True
    if topic == "reports":
        return report_file(tag)
    if topic == "backup":
        text += "DEV · статус последней проверки копии. Новый бэкап не запускался.\n"
    if topic == "sentry":
        text += "Следующее событие JS · URIError на DEV создано для проверки.\n"
    if topic == "deploy":
        text += "https://github.com/vova1001/Reklama/actions\n"
    env = "prod" if topic in ("warning", "critical") else "dev"
    pane = {"backup": "backup", "sentry": "sentry", "dev": "api"}.get(topic, "overview")
    return send(topic, text + grafana(env, pane))


def am_read(path):
    # Loopback inside Alertmanager. Never log the body or a container's environment.
    return subprocess.check_output(["docker", "compose", "exec", "-T", "alertmanager", "wget",
                                    "-qO-", "http://127.0.0.1:9093/" + path],
                                   text=True, timeout=8, stderr=subprocess.DEVNULL)


def notifications():
    totals = [0, 0]
    for line in am_read("metrics").splitlines():
        m = re.fullmatch(r'alertmanager_notifications(_failed)?_total\{([^}]*)\} (\S+)', line)
        if m and 'integration="telegram"' in m[2]:
            totals[int(bool(m[1]))] += int(float(m[3]))
    return totals


def wait_stage(service, before, firing):
    deadline = time.monotonic() + 100
    while time.monotonic() < deadline:
        alerts = json.loads(am_read("api/v2/alerts"))
        found = any(a["labels"].get("alertname") == "DealDoDeliveryTest"
                    and a["labels"].get("service") == service and a["status"]["state"] == "active"
                    and {"name": "dev"} in a["receivers"] for a in alerts)
        now = notifications()
        require(now[1] == before[1])
        if found == firing and now[0] > before[0]:
            return now
        time.sleep(3)
    raise TimeoutError()


def test_alert(tag):
    service = "test-" + tag
    metric = DATA / "metrics/delivery-test.prom"
    temp = metric.with_suffix(".tmp")
    before = notifications()
    try:
        # Even if the process is killed, the rule stops firing after 120 seconds.
        temp.write_text(f'dealdo_delivery_probe{{env="dev",service="{service}"}} {int(time.time())+120}\n')
        temp.chmod(0o644)
        temp.replace(metric)
        after = wait_stage(service, before, True)
        print("DEV · Prometheus → Alertmanager · тест активен, счётчик отправок Telegram вырос.")
    finally:
        temp.unlink(missing_ok=True)
        metric.unlink(missing_ok=True)
    wait_stage(service, after, False)
    print("DEV · тест снят, счётчик отправок вырос повторно. Сверь два сообщения с кодом", service)


def js_probe():
    # The normal dev error reporter generates the Sentry event ID on the server.
    with closing(http.client.HTTPSConnection("dev.dealdo.site", timeout=10)) as conn:
        conn.request("POST", "/api/telemetry/js-error", b"", headers={
            "Origin": "https://dev.dealdo.site", "X-DealDo-Error": ERROR + ":999999:1"})
        response = conn.getresponse()
        ref = response.getheader("X-Support-ID", "")
        require(response.status == 204 and re.fullmatch("[a-f0-9]{32}", ref))
        return ref


def observed(event_id, since):
    # A poll advances its state only after the Telegram API acknowledged the digest.
    state = sentry.load(sentry.DATA / "dev.state")
    if state["at"] < since:
        return False
    for key, row in state["issues"].items():
        if (not row["open"] or row["last"] < since - 2 or not re.fullmatch(sentry.NUMBER, key)
                or row["category"] not in ("JS", "JS · " + ERROR)):
            continue
        settings = sentry.load(sentry.DATA / "dev.json")
        require(settings["org"] == sentry.ORG and settings["project"] == sentry.project("dev"))
        try:
            event, _ = sentry.get(settings["token"],
                                  f"organizations/{sentry.ORG}/issues/{key}/events/{event_id}/")
        except sentry.FAILURES:
            continue
        if event.get("eventID") == event_id and str(event.get("groupID")) == key:
            print(f"DEV · событие найдено в обработанной группе https://{sentry.ORG}.sentry.io/issues/{key}/")
            return True
    return False


def main():
    require(os.geteuid() == 0 and Path.cwd() == BASE)
    bound, token = risk.destination("dev")
    forum_files.check_chat(bound, token)
    expected = config(str(bound["chat_id"]), json.loads((BASE / "telegram.topics").read_text()))
    require(expected.strip() == (BASE / "alerts/alertmanager.yml").read_text().strip())
    require(token == (BASE / "alerts/token").read_text().strip())
    tag = secrets.token_hex(3)
    failed = []
    for topic, title in TOPICS.items():
        try:
            require(topic_test(topic, tag))
            print(title, "OK")
        except Exception:
            failed.append(title)
            print(title, "НЕТ подтверждения")
        time.sleep(1.2)
    print(f"Telegram · {len(TOPICS)-len(failed)}/{len(TOPICS)} · тест {tag}")
    ref = None
    if TOPICS["sentry"] not in failed:
        try:
            start = time.time()
            ref = js_probe()
            print("DEV · принято тестовое сообщение JS. Ожидаю опрос Sentry.")
        except Exception:
            failed.append("приём события JS")
    try:
        test_alert(tag)
    except Exception:
        failed.append("Prometheus → Alertmanager → Telegram")
    if ref:
        try:
            for _ in range(24):
                if observed(ref, start):
                    break
                time.sleep(6)
            else:
                failed.append("событие DEV в Sentry за время проверки")
        except Exception:
            failed.append("проверка Sentry")
    marker = DATA / "backup-ok"
    if (not marker.exists() or not 0 <= time.time() - marker.stat().st_mtime < 90000
            or subprocess.run(["systemctl", "is-failed", "--quiet", "dealdo-backup@dev.service"]).returncode == 0):
        failed.append("последняя успешная проверка бэкапа DEV за 25 часов")
    else:
        print("DEV · есть отметка проверки бэкапа за последние 25 часов.")
    if failed:
        raise SystemExit("Не подтверждено · " + ", ".join(failed))
    print("Проверка завершена. В теме DEV сверь тест и снятие по коду test-" + tag)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        raise SystemExit("Проверка остановлена. Проверь привязку закрытой группы и установленную конфигурацию.") from None
