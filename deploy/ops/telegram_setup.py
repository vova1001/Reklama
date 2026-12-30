"""Interactive setup for a dedicated private Telegram forum. Never print tokens."""
from getpass import getpass, GetPassWarning
import warnings
import json
import os
from pathlib import Path
import re
import secrets
import sys
import time

from telegram_send import api, post, token_ok, TOPICS, checked_topics


def write(path, value):
    tmp = path.with_suffix(path.suffix + ".next")
    tmp.write_text(value)
    os.replace(tmp, path)


def find_group(updates, command):
    ids = set()
    for update in updates:
        msg = update.get("message", {})
        chat = msg.get("chat", {})
        if (msg.get("text") == command and chat.get("is_forum") is True
                and chat.get("type") == "supergroup" and not chat.get("username")
                and not msg.get("forward_origin")):
            ids.add(chat["id"])
    if len(ids) != 1:
        raise ValueError("No unique private group")
    return ids.pop()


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


def setup(dest):
    with warnings.catch_warnings():
        warnings.simplefilter("error", GetPassWarning)
        token = getpass("Токен бота мониторинга DealDo от @BotFather (скрыт): ").strip()
    if not token_ok(token):
        raise SystemExit("Проверь формат токена")
    me = api(token, "getMe")
    if api(token, "getWebhookInfo").get("url"):
        raise SystemExit("У бота есть webhook. Используй нового бота только для оповещений.")
    handle = me["username"]
    if not re.fullmatch(r"[a-zA-Z0-9_]{5,32}", handle):
        raise ValueError("Invalid bot")
    command = "/dealdo_" + secrets.token_hex(5) + "@" + handle
    print(f"Отправь в Общую тему закрытой группы команду\n\n{command}\n")
    input("После отправки нажми Enter здесь ")
    updates = api(token, "getUpdates", limit=100, timeout=4)
    try:
        chat = find_group(updates, command)
    except ValueError:
        raise SystemExit("Не нашёл команду. Проверь, что группа закрытая, темы включены и бот отдельный.")
    room = api(token, "getChat", chat_id=chat)
    if room.get("username") or room.get("active_usernames") or not room.get("is_forum"):
        raise SystemExit("Нужна закрытая группа с темами.")
    path = Path("data/topic-setup.json")
    state = json.loads(path.read_text()) if path.exists() else {}
    saved = state.get(f"{me['id']}:{chat}", {})
    if set(saved) != set(TOPICS):
        member = api(token, "getChatMember", chat_id=chat, user_id=me["id"])
        if not member.get("can_manage_topics"):
            raise SystemExit("Дай боту право управления темами и повтори запуск.")
    title = "".join(c for c in room["title"] if c.isprintable())[:100]
    print(f"@{handle} → {title} ({chat})")
    if input("Создать недостающие темы, отправить по тесту в 8 тем и включить оповещения? [y/N] ").lower() != "y":
        raise SystemExit(0)
    topics = provision(token, chat, me["id"], state, path)
    input("Сними с бота права администратора, оставь его участником с правом отправки. Нажми Enter ")
    if api(token, "getChatMember", chat_id=chat, user_id=me["id"])["status"] != "member":
        raise SystemExit("Для работы нужен обычный участник группы. Повтори настройку после изменения прав.")
    post(token, chat, topics["dev"], "DealDo · Бот может писать без прав администратора.")
    write(dest / "telegram.token", token)
    write(dest / "telegram.chat", str(chat))
    write(dest / "telegram.topics", json.dumps(topics))


if __name__ == "__main__":
    os.umask(0o077)
    try:
        setup(Path(sys.argv[1]))
    except (RuntimeError, ValueError, OSError, TypeError, KeyError, EOFError, GetPassWarning) as err:
        if isinstance(err, RuntimeError):
            print(str(err))
        raise SystemExit("Настройка остановлена. Проверь подключение и права бота. Созданные темы сохранены.") from None
