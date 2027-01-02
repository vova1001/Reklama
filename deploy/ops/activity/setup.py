"""Interactive SSH pairing. No activity records are read or sent by this command."""
from datetime import datetime, timezone
import getpass
import hashlib
import hmac
import io
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import tempfile
import time
import warnings

import export
import vps_identity
from delivery import token_ok, upload
from export import forum_files, private, require
from telegram_send import api


def private_chat(updates, challenge):
    matches = set()
    for item in updates:
        msg = item.get("message", {})
        sender = msg.get("from", {})
        chat = msg.get("chat", {})
        uid = chat.get("id")
        if (msg.get("text") == challenge and chat.get("type") == "private"
                and type(uid) is int and uid > 0 and sender.get("id") == uid
                and sender.get("is_bot") is False
                and not any(k in msg for k in ("via_bot", "forward_origin", "forward_date", "sender_chat"))):
            matches.add(uid)
    require(len(matches) == 1)
    return matches.pop()


def confirm(prompt):
    if input(prompt + " [y/N] ").strip().lower() not in ("y", "да"):
        raise SystemExit("Отмена. Новая настройка не сохранена.")


def challenge_file(recipient, code):
    require(forum_files.recipient_format(recipient))
    result = subprocess.run(["age", "-r", recipient], input=(code + "\n").encode(),
                            capture_output=True, timeout=15, check=True, env=export.ENV)
    require(result.stdout.startswith(b"age-encryption.org/v1\n"))
    return result.stdout


def pair(env, forum=False):
    print(f"{env.upper()} · журнал на 30 дней. ID, разделы, операции, результат и время.")
    if forum:
        print("Уведомите пользователей о сборе. В Reports будут видны дата, число событий и размер архива.")
        binding = forum_files.pair(env, "reports")
        return dict(telegram=True, recipient=binding["recipient"], forum=binding), None
    print("Ежедневный архив за предыдущие сутки UTC будет приходить в личный чат.")
    print("Уведомите пользователей о сборе. Используйте отдельного бота без webhook и других обработчиков.")
    recipient = input("Только открытый ключ с ПК (age1…): ").strip()
    code = f"{secrets.randbelow(10**8):08d}"
    cipher = challenge_file(recipient, code)
    token = getpass.getpass("Токен бота журнала из @BotFather (ввод скрыт): ").strip()
    require(token_ok(token))
    bot = api(token, "getMe")
    require(bot["is_bot"] is True and bot["id"] == int(token.split(":")[0]))
    require(re.fullmatch(r"[a-zA-Z0-9_]{5,32}", bot["username"]))
    require(api(token, "getWebhookInfo")["url"] == "")
    challenge = "/dealdo_" + secrets.token_hex(10)
    print(f"Отправьте команду лично @{bot['username']} со своего аккаунта Telegram\n{challenge}")
    input("После отправки нажмите Enter в SSH. ")
    uid = private_chat(api(token, "getUpdates", limit=100, timeout=4), challenge)
    name = f"dealdo-{env}-check.txt.age"
    confirm(f"Отправить проверочный файл без данных пользователей в личный чат {uid} с @{bot['username']}?")
    require(upload(token, uid, io.BytesIO(cipher), len(cipher), name, f"DealDo {env.upper()} · проверка ключа"))
    print("Сохраните файл в Загрузки на своём ПК и выполните в PowerShell")
    print(f'age -d -i "$HOME\\.ssh\\dealdo-activity.key" "$HOME\\Downloads\\{name}"')
    require(hmac.compare_digest(code, getpass.getpass("Восемь цифр из файла (ввод скрыт): ").strip()))
    return dict(telegram=True, recipient=recipient, telegram_user_id=uid, bot_id=bot["id"]), token


def save(directory, config, token, *, verified_forum=False):
    export.validate_config(config, directory.name)
    if "forum" in config:
        require(token is None)
    else:
        require(token_ok(token) and int(token.split(":")[0]) == config["bot_id"])
    if verified_forum:
        require(directory.name in ("dev", "prod") and directory == export.DATA / directory.name and "forum" in config)
    config_path = directory / "config.json"
    token_path = directory / "telegram.token"
    old_token = None
    if os.path.lexists(token_path):
        require(not verified_forum)
        private(token_path)
        old_token = token_path.read_text()
    if os.path.lexists(config_path):
        old = export.load_config(directory)
        if export.destination(old) == export.destination(config):
            config["start"] = old["start"]
        else:
            require(not verified_forum)
            confirm("Сменить получателя или ключ? Новые выгрузки начнутся с текущих суток UTC, включая уже записанные события этих суток.")
    if not verified_forum:
        confirm("Включить журнал и ежедневную отправку с кратким перезапуском backend?")
    if "forum" in config:
        # Use the monitoring bot's current token. Never copy it to the activity directory.
        export.write_json(config_path, config)
        if old_token is not None:
            token_path.unlink()
        return

    def write_secret(value):
        with tempfile.NamedTemporaryFile("w", dir=directory, delete=False) as out:
            try:
                out.write(value)
                out.flush()
                os.fsync(out.fileno())
                os.replace(out.name, token_path)
            finally:
                Path(out.name).unlink(missing_ok=True)

    write_secret(token)
    try:
        export.write_json(config_path, config)
    except BaseException:
        if old_token is not None:
            write_secret(old_token)
        else:
            token_path.unlink(missing_ok=True)
        raise


# Only one pending DEV setup on this VPS. The one-time proof expires on restart or after 15 minutes.
PENDING = Path("/run/dealdo-dev-reports-pending.json")
TREE = Path("/opt/reklama/ops/installed-tree")
PROD_RELEASE = Path("/opt/reklama/prod/current")


def require_prod_release():
    require(PROD_RELEASE.is_file() and not PROD_RELEASE.is_symlink())
    require(re.fullmatch(r"[a-f0-9]{40} ghcr[.]io/vova1001/reklama-backend@sha256:[a-f0-9]{64} "
                         r"ghcr[.]io/vova1001/reklama-frontend@sha256:[a-f0-9]{64}\n?",
                         PROD_RELEASE.read_text()))


def existing_forum(directory, recipient):
    binding, token = forum_files.settings(directory.name, "reports", recipient)
    forum_files.validate(binding, directory.name, "reports")
    if os.path.lexists(directory / "config.json"):
        current = export.load_config(directory)
        if current.get("forum") != binding:
            raise SystemExit(f"Другая привязка журнала {directory.name.upper()}. Для смены ключа или адресата нужен ручной мастер.")
    require(not os.path.lexists(directory / "telegram.token"))
    return binding, token


def vps_reports(directory, *, activate):
    """Verify local decryption first. Send only a synthetic attachment on first setup."""
    env = directory.name
    recipient = vps_identity.recipient(directory, create=(env == "prod" and activate))
    binding, token = existing_forum(directory, recipient)
    title = forum_files.check_chat(binding, token)
    challenge = secrets.token_hex(24)
    cipher = challenge_file(recipient, challenge)
    vps_identity.verify(env, cipher, (challenge + "\n").encode())
    if not activate:
        print(f"{env.upper()} · ключ журнала на VPS и закрытая группа проверены.")
        return
    print(f"{env.upper()} → {title} → Reports. Участники увидят дату, размер и количество событий.")
    require(forum_files.document(binding, f"dealdo-{env}-vps-check.txt.age", cipher,
                                 f"DealDo {env.upper()} · проверка доставки с VPS. Тест без данных пользователей."))
    # Fail closed if settings were changed while the upload was in flight.
    current, current_token = existing_forum(directory, vps_identity.recipient(directory))
    require(binding == current and token == current_token)
    forum_files.check_chat(current, current_token)
    config = dict(telegram=True, recipient=recipient, forum=binding,
                  start=datetime.now(timezone.utc).date().isoformat())
    save(directory, config, None, verified_forum=True)
    print(f"{env.upper()} · Telegram принял тестовый файл в Reports. Скачивать его не нужно.")


def prepare_dev(directory, recipient, request):
    require(directory == export.DATA / "dev" and re.fullmatch("[0-9a-f]{32}", request))
    binding, token = existing_forum(directory, recipient)
    title = forum_files.check_chat(binding, token)
    code = f"{secrets.randbelow(10**8):08d}"
    cipher = challenge_file(recipient, code)
    name = f"dealdo-dev-{request}.txt.age"
    print(f"DEV → {title} → Reports. Участники увидят дату, размер и количество событий.")
    print("Срок хранения событий на сервере 30 дней. Уведомите пользователей о сборе.")
    require(forum_files.document(binding, name, cipher, "DealDo DEV · проверка ключа для Reports"))
    export.write_json(PENDING, dict(request=request, created=int(time.time()), binding=binding,
                                    tree=TREE.read_text().strip(),
                                    proof=hashlib.sha256(code.encode()).hexdigest()))
    print(f"Сохрани файл {name} из Reports в Загрузки. PowerShell проверит ключ автоматически.")


def finish_dev(directory, request):
    require(directory == export.DATA / "dev" and re.fullmatch("[0-9a-f]{32}", request))
    private(PENDING)
    state = json.loads(PENDING.read_text())
    require(state["request"] == request)
    PENDING.unlink()  # A single attempt per request. A failed transfer must be paired again.
    require(0 <= int(time.time()) - state["created"] < 900 and state["tree"] == TREE.read_text().strip())
    proof = sys.stdin.readline(12).rstrip("\r\n")
    require(re.fullmatch("[0-9]{8}", proof))
    require(hmac.compare_digest(state["proof"], hashlib.sha256(proof.encode()).hexdigest()))
    binding = state["binding"]
    recipient = binding["recipient"]
    current, token = existing_forum(directory, recipient)
    require(binding == current)
    forum_files.check_chat(binding, token)
    config = dict(telegram=True, recipient=recipient, forum=binding,
                  start=datetime.now(timezone.utc).date().isoformat())
    save(directory, config, None, verified_forum=True)


def setup(env, mode="private", request=None):
    require(os.geteuid() == 0)
    if mode == "forum-finish":
        require(env == "dev" and not sys.stdin.isatty() and request)
    else:
        require(sys.stdin.isatty() and sys.stdout.isatty())
        if env == "prepare-dev":
            require(request and forum_files.recipient_format(mode))
        elif env == "check-dev":
            require(request is None and forum_files.recipient_format(mode))
        elif env in ("key-vps", "check-vps"):
            require(mode == "private" and request is None)
        elif mode == "forum-vps":
            require(env in ("dev", "prod") and request is None)
            if env == "prod":
                require_prod_release()
        else:
            require(env in ("dev", "prod") and mode in ("private", "forum") and request is None)
    warnings.simplefilter("error", getpass.GetPassWarning)
    export.DATA.mkdir(mode=0o700, exist_ok=True)
    private(export.DATA, True)
    stage = "dev" if env in ("prepare-dev", "check-dev", "key-vps", "check-vps") else env
    (export.DATA / stage).mkdir(mode=0o700, exist_ok=True)
    with export.locked(stage) as directory:
        if env == "key-vps":
            vps_identity.recipient(directory, create=True)
            print("DEV · ключ журнала хранится на VPS. Доступ только у root.")
            return
        if env == "check-vps" or mode == "forum-vps":
            return vps_reports(directory, activate=(mode == "forum-vps"))
        if env == "check-dev":
            existing_forum(directory, mode)
            return
        if env == "prepare-dev":
            return prepare_dev(directory, mode, request)
        if mode == "forum-finish":
            return finish_dev(directory, request)
        config, token = pair(env, forum=mode == "forum")
        config["start"] = datetime.now(timezone.utc).date().isoformat()
        save(directory, config, token)


if __name__ == "__main__":
    os.umask(0o077)
    try:
        setup(*sys.argv[1:])
    except (Exception, KeyboardInterrupt) as exc:
        sys.exit(f"Настройка прервана ({type(exc).__name__}). Проверьте ключ, бота, получателя и код.")
