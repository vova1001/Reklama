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


def grafana(env, section="overview", at=None):
    """Only trusted dashboard IDs and timestamps. No account IDs or request data."""
    if env not in ("dev", "prod"):
        raise ValueError("Invalid environment")
    uid, panel, hours = {
        "overview": ("dealdo-dev", None, 24),
        "api": ("dealdo-http", None, 1),
        "security": ("dealdo-dev", 43, 1),
        "backup": ("dealdo-dev", 39, 48),
        "sentry": ("dealdo-dev", 40, 1),
    }[section]
    if at is None:
        window = f"from=now-{hours}h&to=now"
    else:
        end = int(at * 1000)
        window = f"from={end - hours * 3600000}&to={end}"
    url = f"https://grafana.dealdo.site/d/{uid}?var-env={env}&{window}"
    return url + (f"&viewPanel={panel}" if panel else "")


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


def post(token, chat, thread, text, *, silent=True):
    result = api(token, "sendMessage", chat_id=chat, message_thread_id=thread, text=text[:3800],
                 link_preview_options={"is_disabled": True}, disable_notification=silent)
    if (not isinstance(result, dict) or not isinstance(result.get("chat"), dict)
            or result["chat"].get("id") != chat or result.get("message_thread_id") != thread
            or type(result.get("message_id")) is not int or result["message_id"] <= 0):
        raise RuntimeError("Telegram did not confirm delivery to the expected topic")
    return result


def send(topic, text, *, silent=True):
    try:
        topics = checked_topics(json.loads((BASE / "telegram.topics").read_text()))
        token = (BASE / "telegram.token").read_text().strip()
        chat = int((BASE / "telegram.chat").read_text())
        if chat >= 0:
            return False
        return bool(post(token, chat, topics[topic], text, silent=silent))
    except (OSError, ValueError, RuntimeError, KeyError, TypeError, AttributeError):
        return False


if __name__ == "__main__":
    sys.exit(0 if len(sys.argv) == 3 and send(*sys.argv[1:]) else 1)
