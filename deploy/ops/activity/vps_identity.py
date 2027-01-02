"""Per-environment private identity for a VPS that encrypts and reads its own Reports."""
import hmac
import os
from pathlib import Path
import subprocess
import tempfile

import export
from export import forum_files, private, require


KEYS = Path("/etc/dealdo-activity")


def key_for(env):
    require(env in ("dev", "prod"))
    return KEYS / f"{env}.key"


def _public(path):
    private(path)
    value = subprocess.run(["age-keygen", "-y", path], stdin=subprocess.DEVNULL,
                           capture_output=True, env=export.ENV, check=True, timeout=15).stdout
    public = value.decode("ascii").strip()
    require(forum_files.recipient_format(public))
    return public


def _generate(key):
    # Keep the secret out of Python strings, terminal output, argv and logs.
    with tempfile.NamedTemporaryFile(dir=key.parent) as tmp:
        subprocess.run(["age-keygen"], stdin=subprocess.DEVNULL, stdout=tmp,
                       stderr=subprocess.DEVNULL, env=export.ENV, check=True, timeout=15)
        os.fsync(tmp.fileno())
        _public(Path(tmp.name))
        os.link(tmp.name, key)  # Atomic, fails if another process published a key.
    export.sync_dir(key.parent)


def recipient(directory, *, create=False):
    """Call inside export.locked(env). Never rotate an existing recipient."""
    key = key_for(directory.name)
    require(directory == export.DATA / directory.name)
    private(directory, True)
    config = export.load_config(directory) if os.path.lexists(directory / "config.json") else None
    if config is None:
        require(all(p.name == ".lock" for p in directory.iterdir()))
    if create and config is None:
        key.parent.mkdir(mode=0o700, exist_ok=True)
    private(key.parent, True)
    if not os.path.lexists(key):
        require(create and config is None)
        _generate(key)
    public = _public(key)
    if config is not None:
        require(config["recipient"] == public)
    return public


def verify(env, ciphertext: bytes, expected: bytes):
    """Verify a local test message before turning on encrypted delivery."""
    key = key_for(env)
    private(key.parent, True)
    private(key)
    require(ciphertext.startswith(forum_files.HEADER) and len(ciphertext) <= 8192 and expected)
    plain = subprocess.run(["age", "-d", "-i", key], input=ciphertext, capture_output=True,
                           env=export.ENV, timeout=15, check=True).stdout
    require(hmac.compare_digest(plain, expected))
