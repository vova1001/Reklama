import { test } from 'node:test';
import assert from 'node:assert/strict';
import { observePage } from '../../src/lib/activity.ts';
import { api } from '../../src/lib/client.ts';

function tab(t, visibilityState = 'visible') {
  const doc = Object.assign(new EventTarget(), { visibilityState });
  globalThis.document = doc;
  t.after(() => { delete globalThis.document; });
  return doc;
}

test('only known app and admin pages produce a fixed label', (t) => {
  tab(t);
  const cases = [
    ['/app', 'app.feed'],
    ['/app/card', 'app.card'],
    ['/app/creator/41', 'app.creator'],
    ['/app/notifications', 'app.notifications'],
    ['/app/page', 'app.page'],
    ['/app/profile', 'app.profile'],
    ['/app/settings', 'app.settings'],
    ['/app/task/53', 'app.task'],
    ['/app/tasks', 'app.tasks'],
    ['/app/tasks/54', 'app.task_edit'],
    ['/app/tasks/new', 'app.task_new'],
    ['/admin', 'admin.dashboard'],
    ['/admin/2fa', 'admin.2fa'],
    ['/admin/audit', 'admin.audit'],
    ['/admin/complaints', 'admin.complaints'],
    ['/admin/complaints/creator_card/12', 'admin.complaint'],
    ['/admin/queue', 'admin.queue'],
    ['/admin/review/task_revision/secret-id', 'admin.review'],
    ['/admin/settings', 'admin.settings'],
    ['/admin/users', 'admin.users'],
    ['/admin/users/33', 'admin.user'],
  ];
  for (const [pathname, page] of cases) {
    const sent = [];
    observePage(pathname, { current: null }, (view) => sent.push(view));
    assert.deepEqual(sent, [{ page }], pathname);
  }
  for (const path of [null, '', '/login', '/app/more', '/app/task/secret', '/admin/users?q=private']) {
    observePage(path, { current: null }, () => assert.fail('Unexpected page ' + path));
  }
});

test('hidden pages wait for display, clean up on navigation and ignore repeated effects', (t) => {
  const doc = tab(t, 'hidden');
  const sent = [];
  const last = { current: null };
  const mount = (path) => observePage(path, last, (view) => sent.push(view));
  mount('/app')();
  const cleanup = mount('/app/task/23');
  assert.deepEqual(sent, []);
  doc.visibilityState = 'visible';
  doc.dispatchEvent(new Event('visibilitychange'));
  doc.dispatchEvent(new Event('visibilitychange'));
  cleanup();
  mount('/app/task/23');
  assert.deepEqual(sent, [{ page: 'app.task' }]);
  mount('/app/task/24');
  assert.deepEqual(sent, [{ page: 'app.task' }, { page: 'app.task' }]);
});

test('CSRF and the page report omit the current path, failures stay local', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push([url, options]);
    if (url === '/api/auth/config') return Response.json({ csrfToken: 'test-token' });
    throw new Error('offline');
  });
  const result = await api('POST', '/api/me/activity/page', { page: 'app.feed' });
  assert.equal(result.ok, false);
  assert.equal(calls.length, 2);
  for (const [, options] of calls) {
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.referrerPolicy, 'strict-origin');
  }
  assert.equal(calls[1][1].headers['X-CSRF-Token'], 'test-token');
  assert.equal(calls[1][1].body, '{"page":"app.feed"}');
});
