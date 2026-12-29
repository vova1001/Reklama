"""Opt-in polling of Sentry SaaS. Never persist or forward raw Sentry responses."""
import argparse
from datetime import datetime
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

from telegram_send import checked_topics, send

ROOT = Path("/opt/reklama")
DATA = ROOT / "ops/data/sentry-issues"
ENVS = ("dev", "prod")
ORG = "dealdo-1g"
NUMBER = r"[1-9][0-9]{0,23}"
PAGES = 3
MAX_BYTES = 2_000_000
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


def snapshot(env, config):
    token, org = config["token"], config["org"]
    if (not re.fullmatch("[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", org)
            or not re.fullmatch(r"[a-zA-Z0-9_.+/=-]{20,1024}", token)
            or config["project"] != project(env)):
        raise ValueError()
    credentials, _ = get(token, "")
    if credentials["auth"]["scopes"] != ["event:read"]:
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
            # Only keep the fields required to distinguish repeats from regressions.
            if key not in issues:
                issues[key] = dict(first=timestamp(row["firstSeen"]), last=timestamp(row["lastSeen"]),
                                   open=row["status"] == "unresolved", regressed=row.get("substatus") == "regressed")
        link = next((part for part in links.split(",") if 'rel="next"' in part), "")
        if 'results="true"' not in link:
            return dict(issues=issues, at=now, truncated=False)
        cursor = re.search(r';\s*cursor="([A-Za-z0-9_.:+/=-]{1,256})"', link)
        if not cursor:
            raise ValueError()
        params["cursor"] = cursor[1]
    return dict(issues=issues, at=now, truncated=True)


def summary(env, org, previous, current, recovered):
    groups = {"Вернулись после исправления": [], "Новые": [], "Повторились": []}
    for key, issue in current["issues"].items():
        old = previous["issues"].get(key)
        if not issue["open"]:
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
            lines.extend(f"https://{org}.sentry.io/issues/{key}/" for key in keys[:2])
    return "\n".join([f"Sentry · {env.upper()}", *lines]) if lines else ""


def save(path, data):
    with tempfile.NamedTemporaryFile(mode="w", dir=DATA, delete=False) as out:
        tmp = Path(out.name)
        try:
            json.dump(data, out)
            out.flush()
            os.replace(tmp, path)
        finally:
            tmp.unlink(missing_ok=True)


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
    org = input(f"Организация Sentry [{ORG}] ").strip() or ORG
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        token = getpass.getpass("Токен Sentry только с event:read (скрыт) ").strip()
    settings = dict(org=org, project=project_id, token=token)
    baseline = snapshot(env, settings)
    if baseline["truncated"]:
        print("Больше 300 групп. Опрос охватит только 300 последних.")
    if input(f"Включить опрос {org} для {env.upper()} и сводки в теме Sentry? [y/N] ").lower() != "y":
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
        settings = json.loads(config.read_text())
        previous = json.loads(state.read_text())
        current = snapshot(env, settings)
        text = summary(env, settings["org"], previous, current, failed.exists())
    except FAILURES:
        if not failed.exists() or time.time() - failed.stat().st_mtime >= 3600:
            if send("sentry", f"Sentry · {env.upper()}\nНе удалось проверить ошибки. Проверьте доступ к API, "
                    "права токена, проект и настройки опроса на VPS."):
                failed.touch()
        return False
    if text and not send("sentry", text):
        return False  # Leave the last successful observation in place for a retry.
    save(state, current)
    failed.unlink(missing_ok=True)
    return True


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("setup", "disable", "poll"))
    parser.add_argument("env", nargs="?", choices=ENVS)
    args = parser.parse_args(argv)
    if (args.action == "poll") != (args.env is None):
        parser.error("Use setup dev|prod, disable dev|prod or poll")
    if os.geteuid() != 0 or args.env and not sys.stdin.isatty():
        raise SystemExit("Требуются root и личный терминал для настройки.")
    os.umask(0o077)
    DATA.mkdir(mode=0o700, exist_ok=True)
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
