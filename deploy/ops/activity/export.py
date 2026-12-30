"""One private, encrypted JSONL file per completed UTC day. Export uses only the public key."""
import argparse
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
import fcntl
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import forum_files

DATA = Path("/opt/reklama/ops/data/activity")
ENV = dict(PATH="/usr/bin:/bin", HOME="/nonexistent", GOMAXPROCS="2")
DAY = timedelta(days=1)
WINDOW = 30 * DAY
RETAIN = 7 * DAY
MAX_UPLOAD = forum_files.MAX_BYTES
FORMAT = "dealdo-activity-v1"


def require(condition):
    if not condition:
        raise ValueError("Invalid activity configuration, permissions or archive")


def private(path, directory=False):
    info = path.lstat()
    require(info.st_uid == os.geteuid() and path.resolve(strict=True) == path)
    if directory:
        require(stat.S_ISDIR(info.st_mode) and stat.S_IMODE(info.st_mode) == 0o700)
    else:
        require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and stat.S_IMODE(info.st_mode) == 0o600)
    return info


@contextmanager
def locked(env):
    require(env in ("dev", "prod"))
    directory = DATA / env
    private(DATA, True)
    private(directory, True)
    lock = directory / ".lock"
    fd = os.open(lock, os.O_CREAT | os.O_WRONLY | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600)
    with os.fdopen(fd, "a"):
        private(lock)
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield directory


def sync_dir(directory):
    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def write_json(path, data):
    with tempfile.NamedTemporaryFile("w", dir=path.parent, delete=False) as out:
        try:
            json.dump(data, out, sort_keys=True)
            out.flush()
            os.fsync(out.fileno())
            os.replace(out.name, path)
            sync_dir(path.parent)
        finally:
            Path(out.name).unlink(missing_ok=True)


def parse_day(value):
    day = date.fromisoformat(value)
    require(value == day.isoformat())
    return day


def validate_config(config, env):
    require(forum_files.recipient_format(config["recipient"]))
    parse_day(config["start"])
    require(type(config["telegram"]) is bool)
    if "forum" in config:
        require(config["telegram"] and "telegram_user_id" not in config and "bot_id" not in config)
        forum_files.validate(config["forum"], env, "reports")
        require(config["recipient"] == config["forum"]["recipient"])
    else:
        for field in ("telegram_user_id", "bot_id"):
            if config["telegram"] or field in config:
                require(type(config[field]) is int and config[field] > 0)


def load_config(directory):
    path = directory / "config.json"
    private(path)
    config = json.loads(path.read_text())
    validate_config(config, directory.name)
    return config


def destination(config):
    if config["telegram"]:
        if "forum" in config:
            forum = config["forum"]
            target = ["activity", forum["env"], forum["topic"], forum["chat_id"], forum["thread_id"],
                      forum["bot_id"], config["recipient"]]
        else:
            # Keep the original private-chat hash so pending direct deliveries can resume.
            target = [config["recipient"], config["telegram_user_id"], config["bot_id"]]
        return hashlib.sha256(json.dumps(target).encode()).hexdigest()
    return None


def query(day):
    # FETCH_COUNT bounds psql memory. A final tally from the same snapshot catches short streams.
    where = f"occurred_at >= '{day}T00:00:00Z' AND occurred_at < '{day + DAY}T00:00:00Z'"
    return f"""
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '120s';
SET LOCAL lock_timeout = '5s';
SET LOCAL TIME ZONE 'UTC';
SET LOCAL client_encoding = 'UTF8';
SELECT row_to_json(event) FROM (
    SELECT id, occurred_at, user_id, source, action, object_type, object_id, status, support_id
    FROM public.user_activity WHERE {where} ORDER BY occurred_at, id
) event;
SELECT count(*) FROM public.user_activity WHERE {where};
COMMIT;
""".encode()


def process(args, stdout):
    return subprocess.Popen(
        ["timeout", "--kill-after=5s", "240s", *args], env=ENV,
        stdin=subprocess.PIPE, stdout=stdout, stderr=subprocess.DEVNULL,
    )


def encrypt(db, day, recipient, path):
    reader = ["docker", "exec", "-i", db, "psql", "-X", "-qAtw", "-U", "ohvat", "-d", "ohvat",
              "-v", "ON_ERROR_STOP=1", "-v", "FETCH_COUNT=500"]
    count = 0
    with path.open("xb") as out:
        os.fchmod(out.fileno(), 0o600)
        # Only age's ciphertext reaches the filesystem. The -r argument is public.
        with process(["age", "-r", recipient], out) as age, process(reader, subprocess.PIPE) as pg:
            with pg.stdin:
                pg.stdin.write(query(day))
            with age.stdin, gzip.GzipFile(fileobj=age.stdin, mode="wb", compresslevel=6, mtime=0) as compressed:
                for line in pg.stdout:
                    if not line.startswith(b"{"):
                        require(line == f"{count}\n".encode() and pg.stdout.read(1) == b"")
                        break
                    require(line.endswith(b"}\n"))
                    compressed.write(line)
                    count += 1
                else:
                    raise RuntimeError("Missing activity tally")
            require(pg.wait() == 0 and age.wait() == 0)
        os.fsync(out.fileno())
    return count


def digest(path):
    with path.open("rb") as stream:
        require(stream.readline(32) == b"age-encryption.org/v1\n")
        stream.seek(0)
        return hashlib.file_digest(stream, "sha256").hexdigest()


def clear_interrupted(env, directory):
    # A power loss can leave ciphertext in staging. Only remove our own named pair.
    for folder in directory.glob(".activity-*"):
        if not re.fullmatch(r"\.activity-[a-z0-9_]{8}", folder.name):
            continue
        private(folder, True)
        path = folder / "meta.json"
        if not os.path.lexists(path):
            continue
        private(path)
        meta = json.loads(path.read_text())
        require(meta["format"] == FORMAT and meta["env"] == env)
        day = parse_day(meta["day"])
        archive = folder / f"activity-{env}-{day}.jsonl.gz.age"
        if os.path.lexists(archive):
            private(archive)
            archive.unlink()
        path.unlink()
        if not any(folder.iterdir()):
            folder.rmdir()


def publish(env, db, day, config, archive, now):
    folder = archive.parent
    # Publish metadata and ciphertext together. Never expose a partial day as complete.
    with tempfile.TemporaryDirectory(dir=folder.parent, prefix=".activity-") as tmp:
        staged = Path(tmp) / archive.name
        marker = Path(tmp) / "meta.json"
        metadata = dict(format=FORMAT, env=env, day=str(day), created=now)
        write_json(marker, metadata)
        count = encrypt(db, day, config["recipient"], staged)
        metadata.update(count=count, size=private(staged).st_size, sha256=digest(staged),
                        recipient_sha256=hashlib.sha256(config["recipient"].encode()).hexdigest(),
                        target=destination(config), sent=False)
        write_json(marker, metadata)
        Path(tmp).rename(folder)
        sync_dir(folder.parent)
    print(f"{env} {day} archived {count} events", flush=True)


def reconcile(env, day, config, archive, now, today):
    folder = archive.parent
    private(folder, True)
    path = folder / "meta.json"
    private(path)
    meta = json.loads(path.read_text())
    require(meta["format"] == FORMAT and meta["env"] == env and meta["day"] == str(day))
    require(type(meta["sent"]) is bool)
    require(type(meta["count"]) is int and meta["count"] >= 0 and type(meta["created"]) is int)
    expired = now >= meta["created"] + RETAIN.total_seconds()
    if not expired or os.path.lexists(archive):
        require(private(archive).st_size == meta["size"] and digest(archive) == meta["sha256"])
    if expired:
        archive.unlink(missing_ok=True)
        if day < today - WINDOW:
            require(set(folder.iterdir()) == {path})
            path.unlink()
            folder.rmdir()
        return True
    # Never redirect a previous export after a key, recipient or bot change.
    if not config["telegram"] or meta["sent"] or meta["target"] != destination(config):
        return True
    if meta["size"] > MAX_UPLOAD:
        print(f"{env} {day} over Telegram limit, local archive only", file=sys.stderr)
        return False
    from delivery import deliver
    if not deliver(env, archive, str(day), meta["count"]):
        print(f"{env} {day} delivery pending", file=sys.stderr)
        return False
    meta["sent"] = True
    write_json(path, meta)
    return True


def run(env, *, prefix="reklama", now=None):
    now = now or datetime.now(timezone.utc)
    today = now.astimezone(timezone.utc).date()
    timestamp = int(now.timestamp())
    ok = True
    with locked(env) as directory:
        config = load_config(directory)
        clear_interrupted(env, directory)
        first = max(parse_day(config["start"]), today - WINDOW)
        expected = {first + i * DAY for i in range((today - first).days)}
        existing = {parse_day(p.name) for p in directory.iterdir() if re.fullmatch(r"\d{4}-\d{2}-\d{2}", p.name)}
        for day in sorted(existing | expected):
            archive = directory / str(day) / f"activity-{env}-{day}.jsonl.gz.age"
            try:
                require(day < today)
                if day not in existing:
                    publish(env, f"{prefix}-{env}-db-1", day, config, archive, timestamp)
                if not reconcile(env, day, config, archive, timestamp, today):
                    ok = False
            except Exception as exc:
                # A bad day must not suppress the other days. No query output or credentials in logs.
                print(f"{env} {day} failed ({type(exc).__name__})", file=sys.stderr)
                ok = False
    return ok


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("env", choices=["dev", "prod"])
    args = parser.parse_args()
    os.umask(0o077)
    try:
        require(os.geteuid() == 0)
        sys.exit(0 if run(args.env) else 1)
    except Exception as error:
        sys.exit(f"Activity export failed ({type(error).__name__})")
