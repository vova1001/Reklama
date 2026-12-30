"""Private DEV identity for a VPS that encrypts and reads its own Reports."""
import hmac
import os
from pathlib import Path
import subprocess
import tempfile

import export
from export import forum_files, private, require


KEY = Path("/etc/dealdo-activity/dev.key")


def _public(path):
    private(path)
    value = subprocess.run(["age-keygen", "-y", path], stdin=subprocess.DEVNULL,
                           capture_output=True, env=export.ENV, check=True, timeout=15).stdout
    public = value.decode("ascii").strip()
    require(forum_files.recipient_format(public))
    return public


def _generate():
    # Keep the secret out of Python strings, terminal output, argv and logs.
    with tempfile.NamedTemporaryFile(dir=KEY.parent) as tmp:
        subprocess.run(["age-keygen"], stdin=subprocess.DEVNULL, stdout=tmp,
                       stderr=subprocess.DEVNULL, env=export.ENV, check=True, timeout=15)
        os.fsync(tmp.fileno())
        _public(Path(tmp.name))
        os.link(tmp.name, KEY)  # Atomic, fails if another process published a key.
    export.sync_dir(KEY.parent)


def recipient(directory, *, create=False):
    """Call inside export.locked('dev'). Never rotate an existing recipient."""
    require(directory == export.DATA / "dev")
    private(directory, True)
    config = export.load_config(directory) if os.path.lexists(directory / "config.json") else None
    if config is None:
        require(all(p.name == ".lock" for p in directory.iterdir()))
    if create and config is None:
        KEY.parent.mkdir(mode=0o700, exist_ok=True)
    private(KEY.parent, True)
    if not os.path.lexists(KEY):
        require(create and config is None)
        _generate()
    public = _public(KEY)
    if config is not None:
        require(config["recipient"] == public)
    return public


def verify(ciphertext: bytes, expected: bytes):
    """Verify a local test message before turning on encrypted delivery."""
    private(KEY.parent, True)
    private(KEY)
    require(ciphertext.startswith(forum_files.HEADER) and len(ciphertext) <= 8192 and expected)
    plain = subprocess.run(["age", "-d", "-i", KEY], input=ciphertext, capture_output=True,
                           env=export.ENV, timeout=15, check=True).stdout
    require(hmac.compare_digest(plain, expected))
