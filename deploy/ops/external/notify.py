"""Optional Telegram notification for a trusted runner, separate from the probe."""
import argparse
import http.client
import json
import os
import re
import ssl
from contextlib import closing

STATES = {"down": "внешняя проверка не прошла", "recovered": "доступность восстановлена"}


def send(env, state):
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "")
    chat = os.environ.get("TELEGRAM_CHAT_ID", "")
    if not re.fullmatch(r"[0-9]+:[A-Za-z0-9_-]+", token) or not re.fullmatch(r"-?[0-9]+", chat):
        return False
    # Fixed authority, no redirects and no untrusted error or response text.
    body = json.dumps({"chat_id": chat, "text": f"DealDo {env.upper()} — {STATES[state]}"}).encode()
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
    parser.add_argument("--env", required=True, choices=("dev", "prod"))
    parser.add_argument("--state", required=True, choices=STATES)
    args = parser.parse_args()
    if not send(args.env, args.state):
        raise SystemExit("External monitor: Telegram delivery failed or credentials missing")
