"""Install only the optional Sentry bind mount in the server's existing release manifest."""
from pathlib import Path
import sys

mount = """    volumes:
      - type: bind
        source: ./.sentry-dsn
        target: /run/secrets/dealdo-sentry-dsn
        read_only: true
        bind:
          create_host_path: false
"""


def render(source, enable):
    prefix, sep, backend = source.partition("\n  backend:\n")
    block, rest, tail = backend.partition("\n  frontend:\n")
    if not sep or not rest or "\n  backend:\n" in backend:
        raise ValueError("Unrecognised release layout")
    if block.startswith(mount):
        block = block[len(mount):]
    if "    volumes:" in block or ".sentry-dsn" in block:
        raise ValueError("Custom backend mounts require manual review")
    return prefix + sep + (mount if enable else "") + block + rest + tail


if __name__ == "__main__":
    src, dst, mode = sys.argv[1:]
    if mode not in ("enable", "disable"):
        raise ValueError("Expected enable or disable")
    Path(dst).write_text(render(Path(src).read_text(), mode == "enable"))
