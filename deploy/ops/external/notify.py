"""Optional Telegram notification for a trusted runner, separate from the probe."""
import argparse
import http.client
import json
import os
import re
import ssl
from contextlib import closing

TARGETS = {"dev": "DEV", "prod": "PROD", "grafana": "Grafana"}
STATES = {"down": "🔴 внешняя проверка не прошла", "recovered": "🟢 доступность восстановлена"}


def deployment_result():
    if os.getenv("CHECKS_RESULT") == "failure":
        return "🔴 проверки CI не прошли, выкладка не запускалась"
    if os.getenv("PUBLISH_RESULT") == "failure":
        return "🔴 ошибка сборки или публикации образов, выкладка не запускалась"
    result = os.getenv("RELEASE_RESULT")
    if result == "success":
        return "🟢 выкладка завершена"
    # The forced SSH command returns distinct, nonzero statuses after a rollback.
    if result == "failure":
        code = os.getenv("RELEASE_CODE")
        if code == "42":
            return "↩️ ошибка выкладки, предыдущие образы восстановлены и прошли проверки"
        if code == "43":
            return "🔴 ошибка выкладки, автоматический откат не прошёл. Проверьте сервер"
        if code == "0":
            return "🔴 ошибка после установки образов. Проверьте результат CD"
    return "🔴 ошибка выкладки. Проверьте результат CD"


def message(env, state):
    if state == "deployment":
        if env not in ("dev", "prod"):
            return None
        topic = os.getenv("TG_TOPIC_DEPLOY")
        result = deployment_result()
    elif state == "test" and env == "dev":
        topic = os.getenv("TG_TOPIC_DEV")
        result = "🔔 тест уведомлений GitHub Actions. Проверка DEV прошла"
    elif state in STATES and env in TARGETS:
        topic = os.getenv("TG_TOPIC_CRITICAL" if env == "prod" else "TG_TOPIC_DEV")
        result = STATES[state]
    else:
        return None

    text = f"DealDo {TARGETS[env]} — {result}"
    # Only GitHub identifiers, never commit subjects, author names, logs or URLs from jobs.
    sha = os.getenv("GITHUB_SHA", "")
    if state == "deployment" and re.fullmatch(r"[a-f0-9]{40}", sha):
        text += f"\nВерсия {sha[:12]}"
    repo = os.getenv("GITHUB_REPOSITORY", "")
    run = os.getenv("GITHUB_RUN_ID", "")
    if re.fullmatch(r"[a-zA-Z0-9-]+/[a-zA-Z0-9_.-]+", repo) and re.fullmatch(r"[1-9][0-9]{0,19}", run):
        text += f"\nhttps://github.com/{repo}/actions/runs/{run}"
    payload = {"text": text, "link_preview_options": {"is_disabled": True}}
    if topic:
        if not re.fullmatch(r"[1-9][0-9]{0,9}", topic) or int(topic) > 2147483647:
            return None
        payload["message_thread_id"] = int(topic)
    return payload


def send(env, state):
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "")
    chat = os.environ.get("TELEGRAM_CHAT_ID", "")
    if not re.fullmatch(r"[0-9]+:[A-Za-z0-9_-]+", token) or not re.fullmatch(r"-?[1-9][0-9]*", chat):
        return False
    payload = message(env, state)
    if not payload:
        return False
    # Fixed authority, no redirects and no untrusted error or response text.
    body = json.dumps({"chat_id": chat, **payload}).encode()
    try:
        with closing(http.client.HTTPSConnection("api.telegram.org", timeout=10,
                                                 context=ssl.create_default_context())) as conn:
            conn.request("POST", f"/bot{token}/sendMessage", body,
                         {"Content-Type": "application/json"})
            response = conn.getresponse()
            if response.status != 200:
                return False
            data = json.loads(response.read(65536))
            return isinstance(data, dict) and data.get("ok") is True
    except (OSError, http.client.HTTPException, ValueError, RecursionError):
        return False


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--env", required=True, choices=TARGETS)
    parser.add_argument("--state", required=True, choices=(*STATES, "deployment", "test"))
    parser.add_argument("--optional", action="store_true", help="skip when neither secret is set")
    args = parser.parse_args()
    if args.optional and not os.getenv("TELEGRAM_BOT_TOKEN") and not os.getenv("TELEGRAM_CHAT_ID"):
        print("Telegram is not configured")
    elif not send(args.env, args.state):
        raise SystemExit("Telegram notification failed. Check credentials, topic and API availability")
