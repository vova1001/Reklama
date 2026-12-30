"""Encrypted files to a previously paired private DealDo forum. No Telegram credentials in argv."""
import getpass
import hmac
import http.client
import json
import os
import re
import secrets
import stat
import subprocess
import time
import warnings

from telegram_send import BASE, TOPICS, api, checked_topics, token_ok

MAX_BYTES = 45 * 1024**2
HEADER = b"age-encryption.org/v1\n"


def require(condition):
    if not condition:
        raise ValueError("Check the private forum, topic, bot, file and recipient key")


def secure_file(path):
    info = path.lstat()
    require(stat.S_ISREG(info.st_mode) and info.st_uid == os.geteuid()
            and info.st_nlink == 1 and path.resolve(strict=True) == path
            and stat.S_IMODE(info.st_mode) == 0o600)
    return info


def recipient_format(value):
    # Older Ubuntu releases support the short recipient. age itself checks validity.
    return re.fullmatch(r"age1(?:[0-9a-z]{58}|pq1[0-9a-z]{1800,2040})", value)


def validate(binding, env, topic):
    require(env in ("dev", "prod") and topic == "reports")
    require(isinstance(binding, dict) and set(binding) == {
        "env", "topic", "recipient", "bot_id", "chat_id", "thread_id"})
    require(binding["env"] == env and binding["topic"] == topic)
    require(recipient_format(binding["recipient"]))
    for field in ("bot_id", "chat_id", "thread_id"):
        require(type(binding[field]) is int)
    require(0 < binding["bot_id"] < 2**52 and -2**52 < binding["chat_id"] < 0
            and 0 < binding["thread_id"] < 2**31)


def settings(env, topic, recipient):
    for name in ("telegram.chat", "telegram.token", "telegram.topics"):
        secure_file(BASE / name)
    token = (BASE / "telegram.token").read_text().strip()
    require(token_ok(token))
    threads = checked_topics(json.loads((BASE / "telegram.topics").read_text()))
    binding = dict(env=env, topic=topic, recipient=recipient, bot_id=int(token.split(":")[0]),
                   chat_id=int((BASE / "telegram.chat").read_text()), thread_id=threads[topic])
    validate(binding, env, topic)
    return binding, token


def check_chat(binding, token):
    chat = api(token, "getChat", chat_id=binding["chat_id"])
    require(chat["id"] == binding["chat_id"] and chat["type"] == "supergroup"
            and chat.get("is_forum") is True and not chat.get("username") and not chat.get("active_usernames"))
    return "".join(c for c in chat["title"] if c.isprintable())[:100]


def document(binding, name, data, caption):
    require(data.startswith(HEADER))
    require(re.fullmatch(r"[a-z0-9._-]{1,90}\.age", name))
    # Re-check the pinned recipient, including the topic, before every transmission.
    current, token = settings(binding["env"], binding["topic"], binding["recipient"])
    require(current == binding and 0 < len(data) <= MAX_BYTES)
    check_chat(binding, token)
    boundary = secrets.token_hex(24)
    fields = dict(chat_id=binding["chat_id"], message_thread_id=binding["thread_id"],
                  caption=caption, disable_notification="true", disable_content_type_detection="true")
    prefix = "".join(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'
                     for k, v in fields.items())
    prefix += (f'--{boundary}\r\nContent-Disposition: form-data; name="document"; filename="{name}"\r\n'
               'Content-Type: application/octet-stream\r\n\r\n')
    head = prefix.encode()
    tail = f"\r\n--{boundary}--\r\n".encode()
    for attempt in range(3):
        conn = http.client.HTTPSConnection("api.telegram.org", timeout=90)
        try:
            conn.putrequest("POST", f"/bot{token}/sendDocument")
            conn.putheader("Content-Type", "multipart/form-data; boundary=" + boundary)
            conn.putheader("Content-Length", str(len(head) + len(data) + len(tail)))
            conn.endheaders()
            for chunk in (head, data, tail):
                conn.send(chunk)
            response = conn.getresponse()
            body = json.loads(response.read(65536))
            if response.status == 200 and body.get("ok") is True:
                result = body["result"]
                return (result["chat"]["id"] == binding["chat_id"] and result["chat"]["type"] == "supergroup"
                        and result.get("message_thread_id") == binding["thread_id"]
                        and result["document"]["file_size"] == len(data))
            delay = body.get("parameters", {}).get("retry_after")
            if response.status != 429 or type(delay) is not int or not 1 <= delay <= 60 or attempt == 2:
                return False
        finally:
            conn.close()
        time.sleep(delay)
        current, token = settings(binding["env"], binding["topic"], binding["recipient"])
        require(current == binding)
        check_chat(binding, token)
    return False


def pair(env, topic):
    """Prove decryption on the operator's computer before allowing scheduled delivery."""
    warnings.simplefilter("error", getpass.GetPassWarning)
    recipient = input("Открытый ключ с ПК (age1…): ").strip()
    binding, token = settings(env, topic, recipient)
    title = check_chat(binding, token)
    code = f"{secrets.randbelow(10**8):08d}"
    cipher = subprocess.run(["age", "-r", recipient], input=(code + "\n").encode(),
                            env={"PATH": "/usr/bin:/bin", "HOME": "/nonexistent"},
                            timeout=15, capture_output=True, check=True).stdout
    require(cipher.startswith(HEADER))
    name = f"dealdo-{env}-{topic}-check.txt.age"
    print(f'{env.upper()} → {title} ({binding["chat_id"]}) → {TOPICS[topic]} ({binding["thread_id"]})')
    print("Участники видят имена файлов и метаданные. Храните закрытый ключ только у получателя.")
    if input("Отправить в эту тему зашифрованный тест без рабочих данных? [y/N] ").strip().lower() != "y":
        raise SystemExit("Отмена. Отправка файлов не настроена.")
    require(document(binding, name, cipher, f"DealDo {env.upper()} · проверка ключа · {TOPICS[topic]}"))
    print("Сохрани файл в Загрузки и выполни на своём ПК в PowerShell")
    print(f'age -d -i "$HOME\\.ssh\\dealdo-activity.key" "$HOME\\Downloads\\{name}"')
    require(hmac.compare_digest(code, getpass.getpass("Восемь цифр из файла (ввод скрыт): ").strip()))
    return binding


def send_archive(binding, path, caption):
    env, topic = binding["env"], binding["topic"]
    validate(binding, env, topic)
    require(re.fullmatch(rf"activity-{env}-\d{{4}}-\d{{2}}-\d{{2}}\.jsonl\.gz\.age", path.name))
    size = secure_file(path).st_size
    require(len(HEADER) < size <= MAX_BYTES)
    with path.open("rb") as stream:
        data = stream.read(size + 1)
    require(len(data) == size)
    return document(binding, path.name, data, caption)
