import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { once } from 'node:events';

const dashboardReads = [];
const privateReads = [];
const pageReports = [];
const api = createServer((req, res) => {
  if (req.url === '/api/me/activity/page') pageReports.push(req.method);
  if (req.url === '/api/tasks?cursor=test') {
    return res.end(
      JSON.stringify({
        tasks: [{ id: 7, title: '<em>Тест</em>', formats: [], goal: 'views', minViews: 100 }],
        next: 'end',
      }),
    );
  }
  if (req.url === '/api/cards?cursor=test') {
    return res.end(
      JSON.stringify({
        cards: [{ id: 8, name: '<em>Тест</em>', platforms: [], works: [], blocks: [] }],
        next: 'end',
      }),
    );
  }
  const session = req.headers.cookie?.split('=')[1];
  if (req.url === '/api/me' && ['business', 'creator'].includes(session))
    return res.end(
      JSON.stringify({
        user: { id: 42, name: 'Проверка', mode: session },
        providers: [],
        activityEnabled: session === 'creator' ? true : undefined,
        profiles: { business: true, creator: true },
      }),
    );
  if (req.url.startsWith('/api/admin/') && req.url !== '/api/admin/me') privateReads.push([session, req.url]);
  if (['pending', 'staff', 'limited'].includes(session)) {
    if (req.url === '/api/me')
      return res.end(JSON.stringify({ user: { name: 'Сотрудник', staffRole: 'admin' }, activityEnabled: true }));
    if (req.url === '/api/admin/me')
      return res.end(
        JSON.stringify({
          role: 'admin',
          permissions: session === 'limited' ? [] : ['dashboard'],
          twoFactor: { enabled: true, verified: session !== 'pending' },
        }),
      );
    if (req.url === '/api/admin/dashboard') {
      dashboardReads.push(session);
      return res.end(JSON.stringify({ queue: [], avgReviewSeconds: 60, usersToday: 74321 }));
    }
  }
  if (req.url === '/api/auth/config') return res.end(JSON.stringify({ email: true, google: true }));
  if (req.url === '/api/me' && req.headers.cookie === 'ohvat_session=fixture')
    return res.end(JSON.stringify({ user: { name: 'Тест' } }));
  if (req.url !== '/api/home') return res.writeHead(404).end();
  res.setHeader('content-type', 'application/json');
  res.end(
    JSON.stringify({
      businessPlans: [],
      creatorPlans: [],
      categories: [{ slug: 'test', title: 'Тестовая категория', icon: 'tags' }],
      faq: [{ id: 1, question: 'Вопрос из API', answer: 'Ответ из API' }],
    }),
  );
});
api.listen(0, '127.0.0.1');
await once(api, 'listening');
const next = spawn(
  process.execPath,
  ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', '0'],
  {
    env: { ...process.env, BACKEND_URL: 'http://127.0.0.1:' + api.address().port },
    stdio: ['ignore', 'pipe', 'inherit'],
  },
);
try {
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Next startup timeout')), 15000);
    next.stdout.on('data', (data) => {
      const match = data.toString().match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) {
        clearTimeout(timer);
        resolve(match[0]);
      }
    });
  });
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, 200);
  const html = await response.text();
  for (const marker of [
    '<h1',
    'href="/brands"',
    'id="creators"',
    'Тестовая категория',
    'Вопрос из API',
    'Ответ из API',
    '</footer>',
  ])
    assert.ok(html.includes(marker), marker);
  for (const [path, status, marker] of [
    ['/login?error=google_cancel', 200, 'Вход через Google отменён'],
    ['/login', 200, 'data-email-form'],
    ['/pricing', 200, 'Выберите тариф'],
    ['/faq', 200, 'Что такое deal do?'],
    ['/missing-path', 404, 'Страница не найдена'],
    ['/robots.txt', 200, 'Sitemap:'],
    ['/sitemap.xml', 200, '<urlset'],
    ['/account', 301, ''],
  ]) {
    const res = await fetch(url + path, { redirect: 'manual' });
    assert.equal(res.status, status, path);
    assert.ok((await res.text()).includes(marker), path);
  }
  const login = await fetch(url + '/login', {
    redirect: 'manual',
    headers: { cookie: 'ohvat_session=fixture' },
  });
  assert.equal(login.status, 307);
  assert.equal(login.headers.get('location'), '/app');
  const visit = (path, session) =>
    fetch(url + path, { redirect: 'manual', headers: session ? { cookie: 'ohvat_session=' + session } : {} });
  for (const [session, status, target] of [
    [null, 307, '/login'],
    ['fixture', 404],
    ['pending', 307, '/admin/2fa'],
    ['limited', 404],
    ['staff', 200],
    ['fixture', 404],
  ]) {
    const res = await visit('/admin', session);
    assert.equal(res.status, status, session || 'guest');
    if (target) assert.equal(res.headers.get('location'), target);
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.match(res.headers.get('cache-control') || '', /no-store/);
    assert.equal((await res.text()).includes('74321'), session === 'staff');
  }
  assert.deepEqual(dashboardReads, ['staff']);
  privateReads.length = 0;
  for (const path of [
    '/admin/audit',
    '/admin/queue',
    '/admin/complaints',
    '/admin/complaints/task/1',
    '/admin/review/task/1',
    '/admin/users',
    '/admin/users/1',
    '/admin/settings',
  ]) {
    for (const [session, status, target] of [
      [null, 307, '/login'],
      ['fixture', 404],
      ['pending', 307, '/admin/2fa'],
      ['staff', 404],
    ]) {
      const result = await visit(path, session);
      assert.equal(result.status, status, path + ' ' + session);
      if (target) assert.equal(result.headers.get('location'), target);
      assert.equal(result.headers.get('x-frame-options'), 'DENY');
      assert.match(result.headers.get('cache-control') || '', /no-store/);
      await result.text();
    }
  }
  assert.deepEqual(privateReads, [], 'No protected API calls before access checks');
  for (const path of [
    '/app',
    '/app/tasks',
    '/app/tasks/new',
    '/app/tasks/1',
    '/app/task/1',
    '/app/creator/1',
    '/app/settings',
    '/app/profile',
    '/app/notifications',
    '/app/card',
    '/app/page',
  ]) {
    const guestResponse = await visit(path);
    assert.equal(guestResponse.status, 307, path);
    assert.equal(guestResponse.headers.get('location'), '/login', path);
    await guestResponse.text();
  }
  assert.equal((await visit('/app/more')).status, 401);
  for (const mode of ['creator', 'business']) {
    const settings = await visit('/app/settings', mode);
    assert.equal(settings.status, 200);
    assert.equal((await settings.text()).includes('Журнал действий'), mode === 'creator');
  }
  assert.deepEqual(pageReports, [], 'SSR must not report page views');
  for (const [kind, session] of [
    ['tasks', 'creator'],
    ['cards', 'business'],
  ]) {
    const more = await visit('/app/more?kind=' + kind + '&cursor=test', session);
    assert.equal(more.status, 200, kind);
    assert.match(more.headers.get('cache-control') ?? '', /no-store/);
    const fragment = await more.text();
    assert.match(fragment, /data-next="end"/);
    assert.match(fragment, /&lt;em&gt;Тест&lt;\/em&gt;/);
    assert.doesNotMatch(fragment, /<em>/);
  }
  for (const [mode, path] of [
    ['business', '/app/card'],
    ['creator', '/app/tasks/new'],
  ]) {
    const wrongMode = await visit(path, mode);
    assert.equal(wrongMode.status, 307, path);
    assert.equal(wrongMode.headers.get('location'), '/app');
  }
  const challenge = await visit('/admin/2fa?next=https%3A%2F%2Fexample.org', 'pending');
  assert.equal(challenge.status, 200);
  assert.match(await challenge.text(), /data-next="\/admin"/);
  const guest = await visit('/login?error=constructor');
  assert.equal(guest.status, 200);
  assert.equal((await guest.text()).includes('data-flash'), false);
  console.log('Public SSR and admin access checks OK');
} finally {
  next.kill();
  api.close();
  api.closeAllConnections();
}
