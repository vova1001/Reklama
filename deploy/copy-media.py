"""One-way cutover with writers paused. Credentials only on curl stdin."""
import base64
import hashlib
import json
import os
import re
import secrets
import subprocess
import sys
import tempfile
import time
from urllib.parse import quote

endpoint, bucket, env = sys.argv[1:]
assert re.fullmatch(r'http://[0-9.]+:8333', endpoint)
assert re.fullmatch(r'dealdo-(dev|prod|test)', bucket)
values = dict(line.rstrip().split('=', 1) for line in open(env) if line.startswith('STORAGE_'))
auth = values['STORAGE_ACCESS_KEY'] + ':' + values['STORAGE_SECRET_KEY']
if not re.fullmatch(r'[a-zA-Z0-9]+:[a-zA-Z0-9]+', auth):
    raise ValueError('Unexpected key format')


def request(method, key, data=b'', mime='application/octet-stream'):
    url = endpoint + '/' + bucket + '/' + quote(key, safe='/')
    args = ['curl', '--noproxy', '*', '-sS', '--max-time', '180', '--config', '-',
            '--aws-sigv4', 'aws:amz:us-east-1:s3', '-X', method, url,
            '-H', 'x-amz-content-sha256: ' + hashlib.sha256(data).hexdigest(),
            '-w', '%{http_code}']
    with tempfile.NamedTemporaryFile() as f:
        if method == 'PUT':
            f.write(data)
            f.flush()
            args += ['-T', f.name, '-H', 'Content-Type: ' + mime]
        result = subprocess.check_output(args, input=f'user = "{auth}"\n'.encode())
    return int(result[-3:]), result[:-3]


def copy(key, mime, data):
    if any(p in ('.', '..', '') for p in key.split('/')) or '\r' in mime or '\n' in mime:
        raise ValueError('Unsafe object path or type')
    status, old = request('GET', key)
    if status == 404:
        code, _ = request('PUT', key, data, mime)
        if code not in (200, 201, 204):
            raise RuntimeError(f'S3 PUT returned {code}')
        status, old = request('GET', key)
    if status != 200 or old != data:
        raise RuntimeError(f'S3 read mismatch or conflict ({status})')


probe = 'check-' + secrets.token_hex(16)
for attempt in range(30):
    try:
        if request('GET', probe)[0] == 404:
            break
    except subprocess.CalledProcessError:
        pass
    time.sleep(1)
copy(probe, 'text/plain', b'dealdo')
anon = subprocess.check_output(['curl', '--noproxy', '*', '-sS', '--max-time', '10',
                                '-o', '/dev/null', '-w', '%{http_code}', endpoint + '/' + bucket + '/' + probe])
if anon not in (b'401', b'403') or request('DELETE', probe)[0] not in (200, 204):
    raise RuntimeError('S3 access check failed')
count = 0
for line in sys.stdin:
    key, mime, payload = json.loads(line)
    copy(key, mime, base64.b64decode(payload))
    count += 1
print(f'Private S3 verified, copied and compared {count} objects')
