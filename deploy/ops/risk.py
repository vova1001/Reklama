"""Read-only, per-environment review signals. Account IDs never enter metrics or stdout."""
import argparse
import fcntl
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time

import forum_files
from telegram_send import BASE, checked_topics, api, grafana, token_ok

DATA = BASE / "data/risk"
SQL = Path(__file__).with_suffix(".sql")
ENVIRONMENTS = ("dev", "prod")
COOLDOWN = 3600
BATCH = 20
RULES = {
    "admin_denied": "отказы в доступе к админке за 5 мин",
    "mfa_denied": "отклонённые проверки 2FA за 5 мин",
    "task_burst": "созданные или отправленные задания за 5 мин",
    "task_probe": "задания с отказами 403/404 за 5 мин",
    "complaint_burst": "разные адресаты открытых жалоб за 10 мин",
    "reported": "разные авторы открытых жалоб на аккаунт за час",
    "login_spread": "новые браузерные cookie входа за час",
    "shared_client": "аккаунты с общей cookie входа за час",
    "views_spike": "прирост просмотров YouTube при том же числе видео, рост от 5×",
}


def check(condition):
    if not condition:
        raise ValueError("Invalid security monitor settings or data")


def private_json(path):
    forum_files.secure_file(path)
    return json.loads(path.read_text())


def store(path, value):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as out:
        tmp = Path(out.name)
        try:
            json.dump(value, out)
            out.flush()
            os.fsync(out.fileno())
            os.replace(tmp, path)
        finally:
            tmp.unlink(missing_ok=True)


def destination(env):
    for suffix in ("token", "chat", "topics"):
        forum_files.secure_file(BASE / ("telegram." + suffix))
    token = (BASE / "telegram.token").read_text().strip()
    check(token_ok(token))
    topics = checked_topics(private_json(BASE / "telegram.topics"))
    chat = int((BASE / "telegram.chat").read_text())
    check(-2**52 < chat < 0)
    bot = int(token.split(":")[0])
    # Never redirect user IDs independently of the already paired Reports group.
    config = private_json(BASE / "data/activity" / env / "config.json")
    bound = config["forum"]
    forum_files.validate(bound, env, "reports")
    check(config["telegram"] is True and bound["bot_id"] == bot and bound["chat_id"] == chat
          and bound["thread_id"] == topics["reports"])
    return dict(env=env, bot_id=bot, chat_id=chat, thread_id=topics["security"]), token


def deliver(bound, text, *, silent=False):
    env = bound["env"]
    current, token = destination(env)
    admin = "https://dev.dealdo.site/admin" if env == "dev" else "https://dealdo.site/admin"
    text += f"\nАдминка · {admin}\nОтказы доступа · {grafana(env, 'security', time.time())}"
    check(bound == current and len(text) <= 3800)
    forum_files.check_chat(bound, token)
    result = api(token, "sendMessage", chat_id=bound["chat_id"], message_thread_id=bound["thread_id"],
                 text=text, protect_content=True, disable_notification=silent,
                 link_preview_options={"is_disabled": True})
    check(result["chat"]["id"] == bound["chat_id"] and result.get("message_thread_id") == bound["thread_id"])


def query(env):
    check(env in ENVIRONMENTS and (BASE.parent / env / "current").is_file())
    subprocess.run(["docker", "exec", f"reklama-{env}-backend-1", "sh", "-c",
                    'test "$DEALDO_ACTIVITY_ENABLED" = true'], stdin=subprocess.DEVNULL,
                   capture_output=True, timeout=8, check=True)
    source = ("BEGIN READ ONLY; SET LOCAL statement_timeout = '4s'; SET LOCAL search_path = pg_catalog;\n"
              + SQL.read_text() + "\nCOMMIT;\n")
    raw = subprocess.run(["docker", "exec", "-i", f"reklama-{env}-db-1", "psql", "-X", "-qAtw",
                          "-F", "\t", "-v", "ON_ERROR_STOP=1", "-U", "ohvat", "-d", "ohvat"],
                         input=source, text=True, capture_output=True, timeout=12, check=True).stdout
    rows = {}
    for line in raw.splitlines():
        rule, user, hits = line.split("\t")
        check(rule in RULES and len(rows) < 100 and (rule, user) not in rows)
        for field in (user, hits):
            check(re.fullmatch(r"[1-9][0-9]{0,18}", field) and int(field) < 2**63)
        rows[rule, user] = hits
    return rows


def review(env, connect=False):
    binding = DATA / f"{env}.binding"
    state = DATA / f"{env}.json"
    bound, _ = destination(env)
    if os.path.lexists(binding):
        check(private_json(binding) == bound)
    elif not connect:
        raise ValueError("No paired destination")
    rows = query(env)
    if connect:
        deliver(bound, f"🛡 DealDo · {env.upper()} · тест Security\nПроверены БД, журнал и 9 правил. "
                       "Это тест без данных пользователей.", silent=True)
        store(binding, bound)
        return
    now = int(time.time())
    sent = private_json(state) if os.path.lexists(state) else {}
    sent = {key: at for key, at in sent.items() if 0 <= now - at < COOLDOWN}
    pending = []
    for (rule, user), count in rows.items():
        key = f"{rule}/{user}"
        if key not in sent:
            pending.append((key, f"ID {user} · {RULES[rule]} — {count}"))
    if pending:
        lines = [f"🛡 DealDo · {env.upper()} · требуется проверка",
                 "Сигналы за последние интервалы. Блокировок нет."]
        batch = pending[:BATCH]
        lines.extend(line for _, line in batch)
        if len(pending) > BATCH:
            lines.append("Остальные сигналы проверим в следующем цикле.")
        if len(rows) == 100:
            lines.append("Достигнут лимит выборки. Проверьте журнал.")
        deliver(bound, "\n".join(lines))
        sent.update({key: now for key, _ in batch})
    # Never suppress a notification before Telegram has acknowledged the topic.
    store(state, sent)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=("connect", "poll"))
    parser.add_argument("env", choices=ENVIRONMENTS)
    args = parser.parse_args()
    os.umask(0o077)
    try:
        check(os.geteuid() == 0)
        DATA.mkdir(mode=0o700, exist_ok=True)
        check(DATA.resolve(strict=True) == DATA and DATA.stat().st_uid == 0 and not DATA.stat().st_mode & 0o077)
        with (DATA / f"{args.env}.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            review(args.env, connect=args.action == "connect")
    except (OSError, ValueError, RuntimeError, TypeError, KeyError, AttributeError, subprocess.SubprocessError):
        sys.exit(f"Security {args.env}: проверьте журнал, БД и привязку закрытой группы.")
    if args.action == "connect":
        print(f"Security {args.env}: Telegram подтвердил доставку теста.")


if __name__ == "__main__":
    main()
