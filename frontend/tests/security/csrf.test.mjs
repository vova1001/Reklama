import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../../src/lib/client.ts';

test('CSRF token is attached to mutations and renewed at most once', async (t) => {
  const calls = [];
  let issued = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.credentials, 'same-origin');
    if (url === '/api/auth/config') return Response.json({ csrfToken: 'token-' + ++issued });
    calls.push([options.method, options.headers['X-CSRF-Token']]);
    if (options.method === 'GET') return Response.json({});
    return Response.json({ error: { code: 'csrf', message: 'Expired' } }, { status: 403 });
  });
  assert.equal((await api('GET', '/api/me')).ok, true);
  assert.equal((await api('POST', '/api/example', {})).status, 403);
  assert.equal(issued, 2);
  assert.deepEqual(calls, [
    ['GET', undefined],
    ['POST', 'token-1'],
    ['POST', 'token-2'],
  ]);
});
