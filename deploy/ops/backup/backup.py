"""Encrypted, verified DealDo backup. Runs on the host, never in the app."""
import argparse
import filecmp
import fcntl
import getpass
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import signal
import socket
import stat
import subprocess
import sys
import tempfile
import time

ROOT = Path("/opt/reklama")
DATA = ROOT / "ops/data"
CONFIG = DATA / "backup-config"
BASE_ENV = dict(PATH="/usr/bin:/bin", HOME="/nonexistent", GOMAXPROCS="2")
RESERVE = 10 * 1024**3
REPACK = 512 * 1024**2


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def run(*args, env=None, cwd=None, stdin=None, stdout=subprocess.PIPE, timeout=3600):
    # No subprocess output or exception details with private paths/keys in the journal.
    result = subprocess.run(args, env=env or BASE_ENV, stdin=stdin or subprocess.DEVNULL,
                            stdout=stdout, stderr=subprocess.DEVNULL, cwd=cwd,
                            timeout=timeout, check=True)
    return result.stdout.decode().strip() if stdout == subprocess.PIPE else None


def write_private(path, value):
    with tempfile.NamedTemporaryFile("w", dir=path.parent, delete=False) as out:
        out.write(value)
        out.flush()
        os.fsync(out.fileno())
    os.replace(out.name, path)


def repository(env, config):
    host = config["host"]
    require(re.fullmatch(r"[a-z0-9][a-z0-9.-]+[a-z0-9]", host) and "." in host, "Invalid DNS name")
    require(re.fullmatch(r"[a-z0-9.-]{3,63}", config["bucket"]) and ".." not in config["bucket"]
            and config["bucket"][0].isalnum() and config["bucket"][-1].isalnum(), "Invalid bucket")
    require(re.fullmatch(r"[a-z0-9-]{1,64}", config["region"]), "Invalid region")
    for field in ("key", "secret", "password"):
        require(config[field] and config[field].isprintable(), "Invalid credential")
    require(len(config["password"]) >= 20, "Restic password must have at least 20 characters")
    addresses = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    require(addresses, "External host not found")
    for addr in addresses:
        ip = ipaddress.ip_address(addr[4][0])
        require(ip.is_global and not ip.is_multicast and str(ip) != "68.164.180.64", "Use an independent external S3 provider")
    return dict(BASE_ENV, RESTIC_REPOSITORY=f"s3:https://{host}/{config['bucket']}/dealdo-{env}",
                AWS_DEFAULT_REGION=config["region"], AWS_ACCESS_KEY_ID=config["key"],
                AWS_SECRET_ACCESS_KEY=config["secret"], RESTIC_PASSWORD=config["password"])


def configure(env, path):
    require(sys.stdin.isatty() and sys.stdout.isatty(), "Use a private interactive terminal")
    require(not path.exists(), "Config exists. Re-run setup.sh without replacing credentials.")
    host = input("External S3 endpoint (https://host): ").strip().lower().rstrip("/")
    require(host.startswith("https://"), "HTTPS required")
    config = dict(host=host[8:], bucket=input("External bucket: ").strip(),
                  region=input("Region [us-east-1]: ").strip() or "us-east-1",
                  key=getpass.getpass("Access key ID: "), secret=getpass.getpass("Secret key: "),
                  password=getpass.getpass("Independent restic password (store offline, minimum 20): "))
    require(config["password"] == getpass.getpass("Confirm password: "), "Passwords differ")
    remote = repository(env, config)
    print("Repository", remote["RESTIC_REPOSITORY"])
    action = input("Type INIT to create or ATTACH to use existing repository: ")
    require(action in ("INIT", "ATTACH"), "Cancelled")
    if action == "INIT":
        run("restic", "--no-cache", "init", env=remote)
    run("restic", "--no-cache", "snapshots", env=remote, stdout=subprocess.DEVNULL)
    write_private(path, json.dumps(config))


def private_dir(path):
    info = path.lstat()
    require(stat.S_ISDIR(info.st_mode) and path.resolve(strict=True) == path
            and info.st_uid == os.geteuid() and not info.st_mode & 0o077,
            "Expected a private backup directory")


def local_path(env):
    require(env in ("dev", "prod"), "Unexpected environment")
    return DATA / "backup-local" / env


def check_tree(path):
    # Even inside the fixed path, never follow a link when pruning.
    device = path.stat().st_dev
    for entry in path.iterdir():
        info = entry.lstat()
        require(info.st_uid == os.geteuid() and info.st_dev == device, "Unexpected repository owner or device")
        if stat.S_ISDIR(info.st_mode):
            check_tree(entry)
        else:
            require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1, "Unsafe local repository entry")


def local_repository(env, config, *, create=False):
    # No configurable destination, auto-adoption, or reinitialization of lost repositories.
    path = local_path(env)
    if create:
        path.parent.mkdir(mode=0o700, exist_ok=True)
    private_dir(path.parent)
    if create:
        require(not os.path.lexists(path), "Refusing to adopt an existing backup directory")
        path.mkdir(mode=0o700)
    private_dir(path)
    require(config["env"] == env and re.fullmatch("[a-f0-9]{64}", config["password"]),
            "Invalid local backup settings")
    remote = dict(BASE_ENV, RESTIC_REPOSITORY=str(path), RESTIC_PASSWORD=config["password"], TZ="UTC")
    if create:
        run("restic", "--no-cache", "init", env=remote)
    check_tree(path)
    ident = json.loads(run("restic", "--no-cache", "cat", "config", env=remote))["id"]
    require(re.fullmatch("[a-f0-9]{64}", ident), "Invalid repository ID")
    if create:
        config["repository_id"] = ident
    require(config["repository_id"] == ident, "Local repository changed")
    return remote


def open_repository(env, path, backend=None):
    require(backend in (None, "s3", "local"), "Unknown backup destination")
    if not os.path.lexists(path) and backend:
        if backend == "local":
            config = dict(backend="local", env=env, password=secrets.token_hex(32))
            remote = local_repository(env, config, create=True)
            write_private(path, json.dumps(config))
            return remote
        configure(env, path)
    info = path.lstat()
    require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and info.st_uid == os.geteuid()
            and not info.st_mode & 0o077, "Unsafe credential file")
    config = json.loads(path.read_text())
    kind = config.get("backend", "s3")  # existing external configuration
    require(backend is None or kind == backend, "Refusing to change an existing backup destination")
    if kind == "local":
        return local_repository(env, config)
    require(kind == "s3", "Unknown backup destination")
    return repository(env, config)


def is_local(env, remote):
    return remote.get("RESTIC_REPOSITORY") == str(local_path(env))


def snapshot_tag(env, remote):
    return f"dealdo-local-{env}" if is_local(env, remote) else f"dealdo-{env}"


def local_snapshots(env, remote):
    require(is_local(env, remote), "Local repository required")
    rows = json.loads(run("restic", "--no-cache", "--json", "snapshots", env=remote))
    if rows is None and not any((local_path(env) / "snapshots").iterdir()):
        return []
    require(isinstance(rows, list) and all(row.get("tags") == [snapshot_tag(env, remote)]
            and re.fullmatch("[a-f0-9]{64}", row["id"]) for row in rows), "Unexpected local snapshots")
    return rows


def rotate_local(env, remote, snapshot):
    rows = local_snapshots(env, remote)
    require(sum(row["id"].startswith(snapshot) for row in rows) == 1, "Verified snapshot not found")
    require(shutil.disk_usage(local_path(env)).free > RESERVE + REPACK, "Insufficient local pruning space")
    # Each staging path is temporary. Group by tag so a new path cannot defeat retention.
    run("restic", "--no-cache", "forget", "--tag", snapshot_tag(env, remote), "--group-by", "tags",
        "--keep-daily", "7", env=remote, stdout=subprocess.DEVNULL)
    run("restic", "--no-cache", "prune", "--max-repack-size", str(REPACK), env=remote, stdout=subprocess.DEVNULL)
    run("restic", "--no-cache", "check", env=remote, stdout=subprocess.DEVNULL)
    require(any(row["id"].startswith(snapshot) for row in local_snapshots(env, remote)),
            "Verified snapshot missing after retention")


def sql(container, query):
    return run("docker", "exec", container, "psql", "-XAtw", "-v", "ON_ERROR_STOP=1",
               "-U", "ohvat", "-d", "ohvat", "-c", query, timeout=120)


def media_manifest(rows):
    manifest = {}
    for row in rows.splitlines():
        ident, purpose, length = row.split("|")
        require(re.fullmatch(r"[a-zA-Z0-9_-]{22}", ident) and int(length) > 0, "Invalid media row")
        variants = ("video",) if purpose in ("task_video", "page_video") else ("320.webp", "800.webp", "1600.webp")
        manifest[ident] = int(length), [f"media/{ident}/{name}" for name in variants]
    return manifest


def validate_sizes(manifest, sizes):
    for expected, keys in manifest.values():
        require(all(sizes.get(key, 0) > 0 for key in keys) and
                sum(sizes[key] for key in keys) == expected, "Media missing or inconsistent with DB dump")


def rehearsal(db, database, external):
    # Never restore over a running instance. Use its already installed image, no network/ports.
    image = run("docker", "inspect", "-f", "{{.Image}}", db)
    require(re.fullmatch(r"sha256:[a-f0-9]{64}", image), "Unknown database image")
    tmp = run("docker", "run", "--rm", "-d", "--network", "none", "--memory=768m", "--cpus=0.5",
              "--label", "dealdo.backup=restore-drill", "-e", "POSTGRES_HOST_AUTH_METHOD=trust",
              "-e", "POSTGRES_USER=ohvat", image)
    try:
        for _ in range(90):
            try:
                run("docker", "exec", tmp, "pg_isready", "-h", "127.0.0.1", "-U", "ohvat", timeout=10)
                break
            except subprocess.CalledProcessError:
                time.sleep(1)
        else:
            raise RuntimeError("Restore container unavailable")
        with database.open("rb") as src:
            run("docker", "exec", "-i", tmp, "pg_restore", "--exit-on-error", "--no-owner",
                "--no-acl", "-U", "ohvat", "-d", "ohvat", stdin=src, stdout=subprocess.DEVNULL)
        manifest = media_manifest(sql(tmp, "SELECT id,purpose,bytes FROM media"))
        if not external:
            sizes = {k:int(v) for k,v in (line.split("|") for line in
                     sql(tmp, "SELECT key,octet_length(data) FROM media_blobs").splitlines())}
            validate_sizes(manifest, sizes)
        return manifest
    finally:
        run("docker", "rm", "-fv", tmp, timeout=60)


def copy_objects(env, config, container, manifest, stage):
    require(config["STORAGE_BUCKET"] == "dealdo-" + env, "Unexpected local bucket")
    ip = ipaddress.ip_address(run("docker", "inspect", "-f",
        "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}", container))
    require(ip.version == 4 and ip.is_private and not ip.is_loopback, "Expected private Docker network")
    creds = dict(BASE_ENV, RCLONE_CONFIG_SOURCE_TYPE="s3", RCLONE_CONFIG_SOURCE_PROVIDER="Other",
                 RCLONE_CONFIG_SOURCE_ENDPOINT=f"http://{ip}:8333", RCLONE_CONFIG_SOURCE_REGION="us-east-1",
                 RCLONE_CONFIG_SOURCE_ACCESS_KEY_ID=config["STORAGE_ACCESS_KEY"],
                 RCLONE_CONFIG_SOURCE_SECRET_ACCESS_KEY=config["STORAGE_SECRET_KEY"],
                 RCLONE_CONFIG_SOURCE_FORCE_PATH_STYLE="true")
    source = "source:" + config["STORAGE_BUCKET"]
    rclone = ["rclone", "--config", "/dev/null", "--retries", "2", "--low-level-retries", "3"]
    run(*rclone, "lsf", source, "--max-depth", "1", env=creds, stdout=subprocess.DEVNULL, timeout=90)
    if not manifest:
        return
    require(shutil.disk_usage(stage).free > RESERVE + 2*sum(v[0] for v in manifest.values()),
            "Insufficient space to copy and verify media")
    files = stage.parent / "keys.txt"
    keys = [key for _, group in manifest.values() for key in group]
    files.write_text("\n".join(keys) + "\n")
    for action in (["copy", "--no-traverse", "--transfers", "2"], ["check", "--download", "--checkers", "2"]):
        run(*rclone, *action, "--files-from-raw", str(files), source, str(stage), env=creds)
    validate_sizes(manifest, {key:(stage / key).stat().st_size for key in keys})


def upload(env, remote, stage):
    if is_local(env, remote):
        size = sum(path.stat().st_size for path in stage.rglob("*") if path.is_file())
        require(shutil.disk_usage(local_path(env)).free > RESERVE + REPACK + 2 * size,
                "Insufficient local backup and readback space")
    print("Writing encrypted snapshot", flush=True)
    result = run("restic", "--no-cache", "--json", "backup", "--tag", snapshot_tag(env, remote), ".",
                 cwd=stage, env=remote)
    snapshot = json.loads(result.splitlines()[-1])["snapshot_id"]
    require(re.fullmatch(r"[0-9a-f]{8,64}", snapshot), "Missing snapshot ID")
    print("Checking repository and reading back this snapshot", flush=True)
    run("restic", "--no-cache", "check", env=remote, stdout=subprocess.DEVNULL)
    restored = stage.parent / "restored"
    run("restic", "--no-cache", "restore", snapshot, "--target", str(restored), env=remote)
    for path in stage.rglob("*"):
        if path.is_file():
            other = restored / path.relative_to(stage)
            require(other.is_file() and not other.is_symlink() and filecmp.cmp(path, other, shallow=False),
                    "Restore mismatch")
    return snapshot


def check_resources(db_size, media_size, docker_dir, local=None):
    require(db_size > 0 and media_size >= 0, "Invalid source size")
    mounts = [DATA, docker_dir]
    required = RESERVE + 4 * db_size + 2 * media_size
    if local:
        # Also budget for a complete new local archive, even without deduplication.
        mounts.append(local)
        required += db_size + media_size + REPACK
        available = re.search(r"(?m)^MemAvailable:\s+(\d+) kB", Path("/proc/meminfo").read_text())
        require(available and int(available[1]) > 2500000, "Insufficient available memory")
    for mount in mounts:
        require(shutil.disk_usage(mount).free > required, "Insufficient staging/restore space")


def backup(env, remote, prefix="reklama"):
    app = ROOT / env
    db = f"{prefix}-{env}-db-1"
    local = local_path(env) if is_local(env, remote) else None
    if local:
        local_snapshots(env, remote)
    with tempfile.TemporaryDirectory(dir=DATA, prefix="backup-") as work:
        stage = Path(work) / "snapshot"
        stage.mkdir()
        database = stage / "database.dump"
        with (ROOT / "release.lock").open("rb") as release:
            fcntl.flock(release, fcntl.LOCK_SH)
            settings = (app / ".env").read_text()
            config = dict(line.split("=", 1) for line in settings.splitlines()
                          if re.match(r"^STORAGE_[A-Z_]+=", line))
            require(not re.search(r"(?m)^\s*(?:export\s+)?DATABASE_URL\s*=", settings),
                    "Custom database requires separate backup plan")
            external = (app / "deploy/storage.yml").is_file()
            require(external or (env != "dev" and not config and not re.search(
                r"(?m)^\s*(?:export\s+)?MEDIA_STORE\s*=", settings)),
                "Unrecognized object storage")
            tree = (app / "current").read_text().split()[0]
            require(re.fullmatch("[a-f0-9]{40}", tree), "Expected deployed tree")
            (stage / "release.txt").write_text(f"{env} {tree}\n")
            db_size, media_size = map(int, sql(db, "SELECT pg_database_size(current_database()),"
                "coalesce(sum(bytes),0) FROM media").split("|"))
            docker_dir = run("docker", "info", "--format", "{{.DockerRootDir}}")
            check_resources(db_size, media_size, docker_dir, local)
            print("Creating PostgreSQL dump", flush=True)
            with database.open("wb") as out:
                run("docker", "exec", db, "pg_dump", "--lock-wait-timeout=30s", "-U", "ohvat",
                    "-d", "ohvat", "-Fc", stdout=out)
        print("Rehearsing isolated restore and validating referenced media", flush=True)
        manifest = rehearsal(db, database, external)
        if external:
            copy_objects(env, config, f"{prefix}-{env}-objects-1", manifest, stage)
        snapshot = upload(env, remote, stage)
    if local:
        rotate_local(env, remote, snapshot)
    write_private(DATA / ("backup-ok" if env == "dev" else "prod-backup-ok"), snapshot + "\n")
    print(f"Verified {env} snapshot {snapshot}, media entries {len(manifest)}")


def inspect_or_restore(env, remote, selected):
    rows = json.loads(run("restic", "--no-cache", "--json", "snapshots", "--tag", snapshot_tag(env, remote),
                          env=remote))
    for row in rows:
        snapshot = row["id"]
        require(re.fullmatch("[0-9a-f]{64}", snapshot), "Invalid snapshot")
        if not selected:
            print(row["time"], snapshot)
        elif snapshot.startswith(selected):
            require(sum(r["id"].startswith(selected) for r in rows) == 1, "Ambiguous snapshot")
            with tempfile.TemporaryDirectory(dir=DATA, prefix="restore-") as work:
                source = Path(work) / "files"
                run("restic", "--no-cache", "restore", snapshot, "--target", str(source), env=remote)
                require((source / "release.txt").read_text().split()[0] == env, "Unexpected environment")
                require((source / "database.dump").stat().st_size > 0, "Empty restored archive")
                result = DATA / f"recovered-{env}-{snapshot}"
                require(not result.exists(), "Recovery directory exists")
                source.rename(result)
                print(f"Recovered to private staging only: {result}")
            return
    require(not selected, "Snapshot not found")


def notify(env, remote, success, elapsed):
    target = ""
    if remote:
        target = " · локально на VPS" if is_local(env, remote) else " · внешний S3"
    status = ("✅ Копия PostgreSQL и медиа проверена" if success else
              f"❌ Ошибка резервного копирования. Проверьте dealdo-backup@{env}.service")
    try:
        sys.path.insert(0, "/opt/reklama/ops")
        from telegram_send import grafana, send
        if not send("backup", f"DealDo {env.upper()}{target}\n{status}\nВремя выполнения {elapsed} с\n"
                    f"Последняя проверенная копия · {grafana(env, 'backup')}", silent=success):
            print("Backup notification unconfirmed", file=sys.stderr)
    except Exception:
        # An optional notification must never mask a backup failure or invalidate a good copy.
        print("Backup notification unavailable", file=sys.stderr)


def execute(args):
    started = time.monotonic()
    remote = None
    success = False
    try:
        require(DATA.resolve(strict=True) == DATA and DATA.stat().st_uid == os.geteuid()
                and not DATA.stat().st_mode & 0o022, "Unsafe backup data directory")
        CONFIG.mkdir(exist_ok=True, mode=0o700)
        private_dir(CONFIG)
        path = CONFIG / f"{args.env}.json"
        fd = os.open(CONFIG / "running.lock", os.O_NOFOLLOW | os.O_CREAT | os.O_WRONLY | os.O_NONBLOCK, 0o600)
        with os.fdopen(fd, "a") as lock:
            info = os.fstat(fd)
            require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and info.st_uid == os.geteuid(),
                    "Unsafe backup lock")
            fcntl.flock(lock, fcntl.LOCK_EX)
            remote = open_repository(args.env, path, args.backend)
            if args.action == "run":
                backup(args.env, remote)
                success = True
            elif args.action != "configure":
                inspect_or_restore(args.env, remote, args.snapshot if args.action == "restore" else None)
    finally:
        if args.action == "run":
            notify(args.env, remote, success, int(time.monotonic() - started))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["configure", "run", "snapshots", "restore"])
    parser.add_argument("env", choices=["dev", "prod"])
    parser.add_argument("--snapshot")
    parser.add_argument("--backend", choices=["s3", "local"])
    args = parser.parse_args()
    if args.action == "restore":
        require(re.fullmatch("[0-9a-f]{8,64}", args.snapshot or ""), "Use --snapshot ID")
    if args.action == "configure":
        args.backend = args.backend or "s3"
    else:
        require(args.backend is None, "--backend is only for configuration")
    require(os.geteuid() == 0, "Run as root")
    os.umask(0o077)
    execute(args)


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(1))
    try:
        main()
    except RuntimeError as err:
        sys.exit(str(err))
    except subprocess.CalledProcessError as err:
        sys.exit(f"{err.cmd[0]} {err.cmd[1]} failed with status {err.returncode}")
    except Exception as err:
        sys.exit(f"Backup failed ({type(err).__name__})")
