"""Opt-in polling of Sentry SaaS. Never persist or forward raw Sentry responses."""
import argparse
from datetime import datetime, timezone
import fcntl
import getpass
import http.client
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import time
from urllib.parse import urlencode
import warnings

from forum_files import secure_file
from telegram_send import checked_topics, grafana, send

ROOT = Path("/opt/reklama")
DATA = ROOT / "ops/data/sentry-issues"
ENVS = ("dev", "prod")
ORG = "dealdo-1g"
NUMBER = r"[1-9][0-9]{0,23}"
PAGES = 3
MAX_BYTES = 2_000_000
JS_ERRORS = ("Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError",
             "URIError", "UnhandledRejection")
FAILURES = (OSError, ValueError, TypeError, KeyError, AttributeError, OverflowError,
            RecursionError, http.client.HTTPException)


def project(env):
    path = ROOT / env / ".sentry-dsn"
    if path.is_symlink() or not (path.parent / "current").is_file():
        raise ValueError()
    match = re.fullmatch(r"https://[a-f0-9]{32}@o[0-9]{1,24}\.ingest(?:\.[a-z]{2})?\.sentry\.io/"
                         f"({NUMBER})", path.read_text().strip())
    if not match:
        raise ValueError()
    return match[1]


def get(token, path):
    # Never follow Location or use URLs from Sentry's response, even for paging.
    conn = http.client.HTTPSConnection("sentry.io", timeout=8)
    try:
        conn.request("GET", "/api/0/" + path, headers={"Authorization": "Bearer " + token})
        response = conn.getresponse()
        if response.status != 200:
            raise ValueError()
        raw = response.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise ValueError()
        return json.loads(raw), response.getheader("Link", "")
    finally:
        conn.close()


def timestamp(text):
    dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
    if not dt.tzinfo:
        raise ValueError()
    return dt.timestamp()


def details(row):
    """Keep only closed categories and a numeric counter. Never copy a title or a route."""
    meta = row.get("metadata")
    title = row.get("title")
    title = title if isinstance(title, str) else ""
    kind = meta.get("type") if isinstance(meta, dict) else None
    backend = re.match(r"(HTTP 5[0-9]{2}|Recovered panic) (GET|HEAD|POST|PATCH|PUT|DELETE|OPTIONS) /", title)
    if backend:
        category = "Go · " + " · ".join(backend.groups())
    elif kind in JS_ERRORS:
        category = "JS · " + kind
    elif title.startswith("Browser ") and title[8:] in JS_ERRORS:
        category = "JS · " + title[8:]
    else:
        category = {"go": "Go", "javascript": "JS"}.get(row.get("platform"), "Ошибка")
    result = {"category": category}
    if row.get("level") in ("error", "fatal", "warning", "info"):
        result["level"] = row["level"]
    count = row.get("count")
    if type(count) in (str, int) and re.fullmatch(r"[0-9]{1,18}", str(count)):
        result["count"] = int(count)
    return result


def snapshot(env, config):
    token, org = config["token"], config["org"]
    if (not re.fullmatch("[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", org)
            or not re.fullmatch(r"[a-zA-Z0-9_.+/=-]{20,1024}", token)
            or config["project"] != project(env)):
        raise ValueError()
    credentials, _ = get(token, "")
    auth = credentials.get("auth")
    if not isinstance(auth, dict) or auth.get("scopes") != ["event:read"]:
        raise ValueError()
    params = dict(project=config["project"], environment=env, query="", sort="date",
                  statsPeriod="24h", collapse="stats", limit=100)
    issues = {}
    now = time.time()
    for _ in range(PAGES):
        rows, links = get(token, f"organizations/{org}/issues/?" + urlencode(params))
        if not isinstance(rows, list) or len(rows) > 100:
            raise ValueError()
        for row in rows:
            key = row["id"]
            if row["project"]["id"] != config["project"] or not re.fullmatch(NUMBER, key):
                raise ValueError()
            if row.get("issueCategory", "error") != "error":
                continue
            if key not in issues:
                issues[key] = dict(first=timestamp(row["firstSeen"]), last=timestamp(row["lastSeen"]),
                                   open=row["status"] == "unresolved", resolved=row["status"] == "resolved",
                                   regressed=row.get("substatus") == "regressed", **details(row))
        link = next((part for part in links.split(",") if 'rel="next"' in part), "")
        if 'results="true"' not in link:
            return dict(issues=issues, at=now, truncated=False)
        cursor = re.search(r';\s*cursor="([A-Za-z0-9_.:+/=-]{1,256})"', link)
        if not cursor:
            raise ValueError()
        params["cursor"] = cursor[1]
    return dict(issues=issues, at=now, truncated=True)


def summary(env, org, previous, current, recovered):
    """Return bounded text and whether this batch contains new or regressed issues."""
    groups = {"Вернулись после исправления": [], "Новые": [], "Повторились": [], "Закрыты в Sentry": []}
    for key, issue in current["issues"].items():
        old = previous["issues"].get(key)
        if not issue["open"]:
            if old and old["open"] and issue["resolved"]:
                groups["Закрыты в Sentry"].append(key)
            continue
        if not old and previous["truncated"] and issue["last"] <= previous["at"]:
            continue  # An older item has rotated back into the bounded result.
        if issue["regressed"] and (not old or not old["regressed"] or not old["open"]):
            groups["Вернулись после исправления"].append(key)
        elif old and issue["last"] <= old["last"]:
            continue
        elif not old and issue["first"] >= previous["at"]:
            groups["Новые"].append(key)
        else:
            groups["Повторились"].append(key)

    lines = []
    if recovered:
        lines.append("Опрос Sentry восстановлен.")
    if current["truncated"] and not previous["truncated"]:
        lines.append("Показаны только последние 300 групп. Проверьте остальные в Sentry.")
    for label, keys in groups.items():
        if keys:
            lines.append(f"{label} · {len(keys)}")
            for key in keys[:2]:
                issue = current["issues"][key]
                parts = [issue["category"]]
                if "level" in issue:
                    parts.append(issue["level"])
                if "count" in issue:
                    parts.append(f'событий в группе {issue["count"]}')
                last = datetime.fromtimestamp(issue["last"], timezone.utc)
                parts.append(f"последнее {last:%d.%m %H:%M} UTC")
                lines.append(" · ".join(parts))
                lines.append(f"https://{org}.sentry.io/issues/{key}/")
    if not lines:
        return "", False
    lines.append(f"API и ошибки JS · {grafana(env, 'api', current['at'])}")
    urgent = bool(groups["Новые"] or groups["Вернулись после исправления"])
    return "\n".join([f"Sentry · {env.upper()}", *lines]), urgent


def save(path, data):
    with tempfile.NamedTemporaryFile(mode="w", dir=DATA, delete=False) as out:
        tmp = Path(out.name)
        try:
            json.dump(data, out)
            out.flush()
            os.replace(tmp, path)
        finally:
            tmp.unlink(missing_ok=True)


def load(path):
    secure_file(path)
    return json.loads(path.read_text())


def configure(env, action):
    config = DATA / f"{env}.json"
    state = DATA / f"{env}.state"
    if action == "disable":
        if input(f"Отключить опрос Sentry {env.upper()} и удалить локальный токен? [y/N] ").lower() == "y":
            config.unlink(missing_ok=True)
            state.unlink(missing_ok=True)
            (DATA / f"{env}.failed").unlink(missing_ok=True)
        return
    checked_topics(json.loads((ROOT / "ops/telegram.topics").read_text()))
    project_id = project(env)
    connect = action == "connect"
    resume = connect and os.path.lexists(config)
    if resume:
        settings = load(config)
    else:
        org = ORG if connect else input(f"Организация Sentry [{ORG}] ").strip() or ORG
        with warnings.catch_warnings():
            warnings.simplefilter("error", getpass.GetPassWarning)
            token = getpass.getpass(f"Токен Sentry {org} только с event:read (скрыт) ").strip()
        settings = dict(org=org, project=project_id, token=token)
    baseline = snapshot(env, settings)
    if baseline["truncated"]:
        print("Больше 300 групп. Опрос охватит только 300 последних.")
    if connect:
        if resume:
            # Validate the checkpoint without consuming queued changes or resetting the poller.
            summary(env, settings["org"], load(state), baseline, False)
        if not send("sentry", f"Sentry · {env.upper()}\nТест связи. API групп ошибок доступен.\n"
                    f"API и ошибки JS · {grafana(env, 'api')}"):
            raise SystemExit("Тест не доставлен в тему Sentry. Настройки не изменены.")
        if resume:
            print("Доступ к API и доставка в тему Sentry проверены. Очередь событий сохранена.")
            return
    elif input(f"Включить опрос {org} для {env.upper()} и сводки в теме Sentry? [y/N] ").lower() != "y":
        return
    save(state, baseline)
    (DATA / f"{env}.failed").unlink(missing_ok=True)
    save(config, settings)
    print("Опрос включён. Существующие ошибки не отправлены.")


def poll(env):
    config = DATA / f"{env}.json"
    state = DATA / f"{env}.state"
    failed = DATA / f"{env}.failed"
    if not config.is_file():
        return True
    try:
        settings = load(config)
        previous = load(state)
        current = snapshot(env, settings)
        text, urgent = summary(env, settings["org"], previous, current, failed.exists())
    except FAILURES:
        if not failed.exists() or time.time() - failed.stat().st_mtime >= 3600:
            if send("sentry", f"Sentry · {env.upper()}\nНе удалось проверить ошибки. Проверьте доступ к API, "
                    f"права токена, проект и настройки опроса на VPS.\nМониторинг · {grafana(env)}",
                    silent=False):
                failed.touch()
        return False
    if text and not send("sentry", text, silent=not urgent):
        return False  # Leave the last successful observation in place for a retry.
    save(state, current)
    failed.unlink(missing_ok=True)
    return True


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("connect", "setup", "disable", "poll"))
    parser.add_argument("env", nargs="?", choices=ENVS)
    args = parser.parse_args(argv)
    if (args.action == "poll") != (args.env is None):
        parser.error("Use connect dev|prod, setup dev|prod, disable dev|prod or poll")
    if os.geteuid() != 0 or args.env and not sys.stdin.isatty():
        raise SystemExit("Требуются root и личный терминал для настройки.")
    os.umask(0o077)
    DATA.mkdir(mode=0o700, exist_ok=True)
    if DATA.resolve(strict=True) != DATA or DATA.stat().st_uid != 0 or DATA.stat().st_mode & 0o077:
        raise SystemExit("Для настроек Sentry нужен закрытый каталог root с правами 0700.")
    failed = False
    for env in ([args.env] if args.env else ENVS):
        ok = True
        try:
            with (DATA / f"{env}.lock").open("a") as lock:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                if args.env:
                    configure(env, args.action)
                elif not poll(env):
                    ok = False
        except (*FAILURES, EOFError, getpass.GetPassWarning):
            ok = False
        if not ok:
            failed = True
            print(f"Проверьте настройки Sentry, Telegram и доступ к API ({env}).", file=sys.stderr)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
