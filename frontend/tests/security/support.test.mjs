import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api, serverFailure } from '../../src/lib/client.ts';

const id = 'a0b1c2d3e4f56789'.repeat(2);

test('5xx expose the support code, not server error details', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    error: { message: 'raw server details', fields: { user: 'private' } },
  }, { status: 503, headers: { 'X-Support-ID': id, 'Retry-After': '10' } }));
  for (const method of ['GET', 'POST']) {
    const result = await api(method, '/api/me');
    assert.equal(result.status, 503);
    assert.ok(result.error.message.endsWith('Код обращения: ' + id));
    assert.doesNotMatch(JSON.stringify(result), /private|raw server/);
    if (method === 'GET') assert.equal(result.error.retryAfter, 10);
  }
});

test('missing or malformed support codes never render and 4xx are unaffected', () => {
  assert.equal(serverFailure(403, id), undefined);
  for (const bad of [null, '', id + 'x', id.toUpperCase(), '<script>', '0'.repeat(31)]) {
    assert.equal(serverFailure(502, bad), 'Ошибка сервера. Попробуйте позже.');
  }
});

test('known 503 codes keep actionable advice without reflecting response text', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    error: { code: 'busy', message: 'raw server details' },
  }, { status: 503, headers: { 'X-Support-ID': id } }));
  const result = await api('GET', '/api/me');
  assert.equal(result.error.code, 'busy');
  assert.match(result.error.message, /Много загрузок/);
  assert.ok(result.error.message.endsWith(id));
  assert.doesNotMatch(result.error.message, /raw server/);
});
