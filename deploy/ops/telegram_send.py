"""Send bounded plain-text operational messages using only local root-owned settings."""
import http.client
import json
from pathlib import Path
import re
import sys
import time

BASE = Path("/opt/reklama/ops")
TOPICS = dict(critical="PROD Critical", warning="PROD Warning", dev="DEV",
              deploy="Deployments", sentry="Sentry", security="Security",
              backup="Backups", reports="Reports")


def token_ok(value):
    return re.fullmatch(r"[0-9]{5,16}:[a-zA-Z0-9_-]{6,128}", value)


def checked_topics(obj):
    if (not isinstance(obj, dict) or set(obj) != set(TOPICS) or
            any(type(n) is not int or not 0 < n < 2**31 for n in obj.values()) or
            len(set(obj.values())) != len(TOPICS)):
        raise ValueError("Invalid topic mapping")
    return obj


def api(token, method, **params):
    """No proxies, redirects, URL in exceptions or response details in logs."""
    if not token_ok(token):
        raise ValueError("Invalid token format")
    for attempt in range(3):
        connection = http.client.HTTPSConnection("api.telegram.org", timeout=15)
        try:
            connection.request("POST", f"/bot{token}/{method}", json.dumps(params),
                               {"Content-Type": "application/json"})
            result = json.loads(connection.getresponse().read(5_000_000))
            if result.get("ok") is True:
                return result["result"]
            delay = result.get("parameters", {}).get("retry_after", 0)
            if result.get("error_code") != 429 or not 1 <= delay <= 60 or attempt == 2:
                break
        except (OSError, ValueError, RecursionError, http.client.HTTPException):
            break
        finally:
            connection.close()
        time.sleep(delay)
    raise RuntimeError(f"Telegram {method} failed")


def post(token, chat, thread, text):
    return api(token, "sendMessage", chat_id=chat, message_thread_id=thread, text=text[:3800],
               link_preview_options={"is_disabled": True}, disable_notification=True)


def send(topic, text):
    try:
        topics = checked_topics(json.loads((BASE / "telegram.topics").read_text()))
        token = (BASE / "telegram.token").read_text().strip()
        chat = int((BASE / "telegram.chat").read_text())
        if chat >= 0:
            return False
        return bool(post(token, chat, topics[topic], text))
    except (OSError, ValueError, RuntimeError, KeyError, TypeError):
        return False


if __name__ == "__main__":
    sys.exit(0 if len(sys.argv) == 3 and send(*sys.argv[1:]) else 1)
