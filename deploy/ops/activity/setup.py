"""Interactive SSH pairing. No activity records are read or sent by this command."""
from datetime import datetime, timezone
import getpass
import hmac
import io
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import tempfile
import warnings

import export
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


def save(directory, config, token):
    export.validate_config(config, directory.name)
    if "forum" in config:
        require(token is None)
    else:
        require(token_ok(token) and int(token.split(":")[0]) == config["bot_id"])
    config_path = directory / "config.json"
    token_path = directory / "telegram.token"
    old_token = None
    if os.path.lexists(token_path):
        private(token_path)
        old_token = token_path.read_text()
    if os.path.lexists(config_path):
        old = export.load_config(directory)
        if export.destination(old) == export.destination(config):
            config["start"] = old["start"]
        else:
            confirm("Сменить получателя или ключ? Новые выгрузки начнутся с текущих суток UTC, включая уже записанные события этих суток.")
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


def setup(env, mode="private"):
    require(os.geteuid() == 0 and sys.stdin.isatty() and sys.stdout.isatty())
    require(env in ("dev", "prod") and mode in ("private", "forum"))
    warnings.simplefilter("error", getpass.GetPassWarning)
    export.DATA.mkdir(mode=0o700, exist_ok=True)
    private(export.DATA, True)
    (export.DATA / env).mkdir(mode=0o700, exist_ok=True)
    with export.locked(env) as directory:
        config, token = pair(env, forum=mode == "forum")
        config["start"] = datetime.now(timezone.utc).date().isoformat()
        save(directory, config, token)


if __name__ == "__main__":
    os.umask(0o077)
    try:
        setup(*sys.argv[1:])
    except (Exception, KeyboardInterrupt) as exc:
        sys.exit(f"Настройка прервана ({type(exc).__name__}). Проверьте ключ, бота, получателя и код.")
