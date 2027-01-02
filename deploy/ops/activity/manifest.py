"""Change only the opt-in flag in an accepted release's backend environment."""
import json
from pathlib import Path
import sys
from urllib.parse import urlsplit

FLAG = "DEALDO_ACTIVITY_ENABLED"
LINE = f'      {FLAG}: "true"\n'


def render(source, enable):
    start, end = "\n  backend:\n", "\n  frontend:\n"
    section = "\n    environment:\n"
    if source.count(start) != 1 or source.count(end) != 1:
        raise ValueError("Unexpected services")
    head, _, rest = source.partition(start)
    backend, _, tail = rest.partition(end)
    if not tail or backend.count(section) != 1:
        raise ValueError("Expected a single backend environment mapping")
    before, _, variables = backend.partition(section)
    variables = variables.removeprefix(LINE)
    if not variables.startswith("      REDIS_URL: redis://redis:6379/0\n"):
        raise ValueError("Unexpected backend environment")
    unchanged = head + start + before + section
    suffix = variables + end + tail
    if FLAG in unchanged + suffix:
        raise ValueError("Unmanaged activity setting")
    return unchanged + (LINE if enable else "") + suffix


def check(config, enable):
    # Compose's resolved configuration can contain credentials. Never print it.
    env = config["services"]["backend"]["environment"]
    if env.get(FLAG, "false") != ("true" if enable else "false"):
        raise ValueError("Unexpected resolved activity setting")
    if enable:
        url = urlsplit(env["DATABASE_URL"])
        if (url.scheme not in ("postgres", "postgresql") or url.username != "ohvat" or
                url.hostname != "db" or url.port != 5432 or url.path != "/ohvat" or
                url.query not in ("", "sslmode=disable") or url.fragment):
            raise ValueError("Expected the local PostgreSQL service")


if __name__ == "__main__":
    try:
        mode, *files = sys.argv[1:]
        if mode not in ("enable", "disable"):
            raise ValueError()
        if files:
            src, dst = map(Path, files)
            dst.write_text(render(src.read_text(), mode == "enable"))
        else:
            check(json.load(sys.stdin), mode == "enable")
    except Exception:
        sys.exit("Activity setup requires the standard Compose release and local database.")
