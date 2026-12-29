"""Send only the encrypted artifact to its explicitly paired private Telegram chat."""
import http.client
import json
from pathlib import Path
import re
import secrets
import sys

import export
from export import private, require

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from telegram_send import token_ok


def upload(token, chat, stream, size, filename, caption):
    require(token_ok(token) and type(chat) is int and chat > 0)
    require(0 < size <= export.MAX_UPLOAD and re.fullmatch(r"[a-z0-9._-]{1,90}\.age", filename))
    require(stream.read(22) == b"age-encryption.org/v1\n")
    stream.seek(0)
    boundary = secrets.token_hex(24)
    prefix = b""
    for field, value in (("chat_id", chat), ("caption", caption), ("disable_notification", "true")):
        prefix += (f'--{boundary}\r\nContent-Disposition: form-data; name="{field}"\r\n\r\n{value}\r\n').encode()
    prefix += (f'--{boundary}\r\nContent-Disposition: form-data; name="document"; filename="{filename}"\r\n'
               'Content-Type: application/octet-stream\r\n\r\n').encode()
    suffix = f"\r\n--{boundary}--\r\n".encode()
    # Fixed authority, no proxies, redirects, token in argv or raw API errors.
    conn = http.client.HTTPSConnection("api.telegram.org", timeout=40)
    try:
        conn.putrequest("POST", f"/bot{token}/sendDocument")
        conn.putheader("Content-Type", "multipart/form-data; boundary=" + boundary)
        conn.putheader("Content-Length", str(len(prefix) + size + len(suffix)))
        conn.endheaders()
        conn.send(prefix)
        conn.send(stream)
        conn.send(suffix)
        response = conn.getresponse()
        if response.status != 200:
            return False
        body = json.loads(response.read(65536))
        result = body["result"]
        return (body["ok"] is True and result["chat"]["id"] == chat and result["chat"]["type"] == "private"
                and result["document"]["file_size"] == size)
    finally:
        conn.close()


def deliver(env, archive_path, day, count):
    require(env in ("dev", "prod") and export.parse_day(day).isoformat() == day)
    base = export.DATA / env
    require(archive_path == base / day / f"activity-{env}-{day}.jsonl.gz.age")
    config = export.load_config(base)
    require(config["telegram"])
    file = base / "telegram.token"
    private(file)
    token = file.read_text().strip()
    require(token_ok(token) and int(token.split(":")[0]) == config["bot_id"])
    info = private(archive_path)
    with archive_path.open("rb") as stream:
        return upload(token, config["telegram_user_id"], stream, info.st_size, archive_path.name,
                      f"DealDo · {env.upper()} · журнал за {day} UTC · {count} событий · age")
