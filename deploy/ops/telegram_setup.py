"""Pair a dedicated private Telegram forum. Never print tokens."""
from getpass import getpass, GetPassWarning
import warnings
import json
import os
from pathlib import Path
import re
import secrets
import sys
import time

from forum_files import secure_file
from telegram_send import api, post, token_ok, TOPICS, checked_topics


def write(path, value):
    tmp = path.with_suffix(path.suffix + ".next")
    tmp.write_text(value)
    os.replace(tmp, path)


def private_forum(chat):
    return (chat.get("is_forum") is True and chat.get("type") == "supergroup"
            and not chat.get("username") and not chat.get("active_usernames")
            and type(chat.get("id")) is int and -2**52 < chat["id"] < 0)


def find_group(updates, command):
    ids = set()
    for update in updates:
        msg = update.get("message", {})
        chat = msg.get("chat", {})
        if (msg.get("text") == command and private_forum(chat)
                and not any(k in msg for k in ("forward_origin", "forward_date", "via_bot", "sender_chat"))):
            ids.add(chat["id"])
    if len(ids) != 1:
        raise ValueError("No unique private group")
    return ids.pop()


def wait_group(token, command):
    deadline = time.monotonic() + 300
    while time.monotonic() < deadline:
        updates = api(token, "getUpdates", limit=100, timeout=6)
        commands = [u for u in updates if u.get("message", {}).get("text") == command]
        if commands:
            if len(commands) != 1:
                raise SystemExit("Команда получена несколько раз. Повтори привязку один раз в нужной группе.")
            chat = find_group(commands, command)
            sender = commands[0]["message"].get("from", {})
            uid = sender.get("id")
            if type(uid) is not int or uid <= 0 or sender.get("is_bot") is not False:
                raise SystemExit("Отправь команду со своего аккаунта администратора группы.")
            member = api(token, "getChatMember", chat_id=chat, user_id=uid)
            if member["user"]["id"] != uid or member["status"] not in ("creator", "administrator"):
                raise SystemExit("Отправь команду со своего аккаунта администратора группы.")
            return chat
        if updates:
            # No unrelated updates are consumed. Telegram repeats queued messages
            # immediately, so throttle even if long polling returns early.
            if len(updates) == 100:
                raise SystemExit("Очередь сообщений бота заполнена. Нужен отдельный бот мониторинга.")
            time.sleep(3)
    raise SystemExit("Команда не пришла за 5 минут. Проверь группу, бота и повтори установку.")


def wait_member(token, chat, bot):
    deadline = time.monotonic() + 300
    while time.monotonic() < deadline:
        status = api(token, "getChatMember", chat_id=chat, user_id=bot)["status"]
        if status == "member":
            return
        if status != "administrator":
            break
        time.sleep(3)
    raise SystemExit("Нужен обычный участник группы с правом отправки. Проверь права бота и повтори установку.")


def provision(token, chat, bot, state, path):
    key = f"{bot}:{chat}"
    mapping = state.setdefault(key, {})
    for topic, title in TOPICS.items():
        if topic not in mapping:
            print("Создаю", title, flush=True)
            result = api(token, "createForumTopic", chat_id=chat, name=title)
            mapping[topic] = result["message_thread_id"]
            write(path, json.dumps(state))
        post(token, chat, mapping[topic], "DealDo · Проверка доставки · " + title)
        time.sleep(1.2)
    return checked_topics(mapping)


def existing_forum():
    paths = [Path("telegram." + suffix) for suffix in ("token", "chat", "topics")]
    if not any(os.path.lexists(p) for p in paths):
        return None
    if not all(os.path.lexists(p) for p in paths):
        raise SystemExit("Неполная настройка или режим одного чата. Проверь привязку вручную.")
    for p in paths:
        secure_file(p.absolute())
    token, chat, topics = (p.read_text().strip() for p in paths)
    if not re.fullmatch(r"-[1-9][0-9]{0,15}", chat):
        raise SystemExit("Прежний адресат не является группой. Настрой привязку вручную.")
    return token, int(chat), checked_topics(json.loads(topics))


def setup(dest, auto=False):
    existing = existing_forum() if auto else None
    if existing:
        token, chat, topics = existing
    else:
        with warnings.catch_warnings():
            warnings.simplefilter("error", GetPassWarning)
            token = getpass("Токен бота мониторинга DealDo от @BotFather (скрыт): ").strip()
    if not token_ok(token):
        raise SystemExit("Проверь формат токена")
    me = api(token, "getMe")
    if api(token, "getWebhookInfo")["url"]:
        raise SystemExit("У бота есть webhook. Используй нового бота только для оповещений.")
    handle = me["username"]
    if (not re.fullmatch(r"[a-zA-Z0-9_]{5,32}", handle) or me.get("is_bot") is not True
            or me["id"] != int(token.split(":")[0])):
        raise ValueError("Invalid bot")
    if not existing:
        command = "/dealdo_" + secrets.token_hex(12) + "@" + handle
        print(f"Отправь со своего аккаунта администратора в Общую тему нужной закрытой группы команду\n\n{command}\n",
              flush=True)
        if auto:
            print("Эта команда подтверждает группу для уведомлений и тестов. Жду 5 минут.", flush=True)
            chat = wait_group(token, command)
        else:
            input("После отправки нажми Enter здесь ")
            updates = api(token, "getUpdates", limit=100, timeout=4)
            try:
                chat = find_group(updates, command)
            except ValueError:
                raise SystemExit("Не нашёл команду. Проверь, что группа закрытая, темы включены и бот отдельный.")
    room = api(token, "getChat", chat_id=chat)
    if not private_forum(room) or room["id"] != chat:
        raise SystemExit("Нужна закрытая группа с темами.")
    path = Path("data/topic-setup.json")
    state = json.loads(path.read_text()) if path.exists() else {}
    saved = state.get(f"{me['id']}:{chat}", {})
    title = "".join(c for c in room["title"] if c.isprintable())[:100]
    print(f"@{handle} → {title} ({chat})")
    if existing:
        if saved != topics:
            raise SystemExit("Привязка бота или тем не совпадает. Проверь настройки вручную.")
    else:
        if set(saved) != set(TOPICS):
            member = api(token, "getChatMember", chat_id=chat, user_id=me["id"])
            if not member.get("can_manage_topics"):
                raise SystemExit("Дай боту право управления темами и повтори запуск.")
        if not auto and input("Создать недостающие темы, отправить по тесту в 8 тем и включить оповещения? [y/N] ").lower() != "y":
            raise SystemExit(0)
        topics = provision(token, chat, me["id"], state, path)
    prompt = "Сними с бота права администратора, оставь его участником с правом отправки сообщений и файлов."
    if auto:
        print(prompt + " Проверю автоматически в течение 5 минут.", flush=True)
        wait_member(token, chat, me["id"])
    else:
        input(prompt + " Нажми Enter ")
        if api(token, "getChatMember", chat_id=chat, user_id=me["id"])["status"] != "member":
            raise SystemExit("Для работы нужен обычный участник группы. Повтори настройку после изменения прав.")
    if auto:
        # The administrator may have changed group settings while removing rights.
        room = api(token, "getChat", chat_id=chat)
        if not private_forum(room) or room["id"] != chat:
            raise SystemExit("Группа изменилась во время привязки. Проверь приватность.")
    post(token, chat, topics["dev"], "DealDo · Бот может писать без прав администратора.")
    write(dest / "telegram.token", token)
    write(dest / "telegram.chat", str(chat))
    write(dest / "telegram.topics", json.dumps(topics))


if __name__ == "__main__":
    os.umask(0o077)
    try:
        setup(Path(sys.argv[1]), auto=sys.argv[2:] == ["--forum-auto"])
    except (RuntimeError, ValueError, OSError, TypeError, KeyError, EOFError, GetPassWarning) as err:
        if isinstance(err, RuntimeError):
            print(str(err))
        raise SystemExit("Настройка остановлена. Проверь подключение и права бота. Созданные темы сохранены.") from None
