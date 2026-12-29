import { test, expect, type Page } from '@playwright/test';

// Ошибки консоли и страницы собираем на каждом тесте — их быть не должно.
function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  return errors;
}

test('главная открывается, все блоки на месте, ошибок нет', async ({ page }) => {
  const errors = watchErrors(page);
  const res = await page.goto('/');
  expect(res?.status()).toBe(200);
  await expect(page).toHaveTitle(/deal do/);
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('h1')).toHaveAccessibleName('Коллаборации начинаются здесь');
  expect(await page.locator('main > section[id]').evaluateAll(nodes => nodes.map(n => n.id)))
    .toEqual(['formats', 'steps', 'creators', 'faq']);
  for (const id of ['formats', 'steps', 'creators', 'faq']) {
    await expect(page.locator('#' + id + ' h2').first()).toBeVisible();
  }
  await expect(page.locator('footer')).toBeVisible();
  expect(errors).toEqual([]);
});

test('API задаёт темы и ответы на главной', async ({ page, request }) => {
  const api = await request.get('/api/home');
  expect(api.ok()).toBeTruthy();
  const home = await api.json();
  expect(home.categories.length).toBeGreaterThan(0);
  expect(home.faq.length).toBeGreaterThan(0);
  await page.goto('/');
  const links = page.locator('#faq li a');
  await expect(links).toHaveCount(home.categories.length);
  for (const [i, topic] of home.categories.entries()) {
    await expect(links.nth(i)).toHaveText(topic.title);
    await expect(links.nth(i)).toHaveAttribute('href', '/tasks?topic=' + encodeURIComponent(topic.slug));
  }
  for (const item of home.faq) {
    await expect(page.locator('#faq')).toContainText(item.answer.trim().replace(/\.$/, ''));
  }
});

test('FAQ раскрывается, закрывает соседний ответ и сворачивается', async ({ page }) => {
  await page.goto('/');
  const rows = page.locator('#faq details[name="home-faq"]');
  for (const i of [0, 1]) {
    await rows.nth(i).locator('summary').first().click();
    await expect(rows.nth(i).locator('p').first()).toBeVisible();
  }
  await expect(rows.first().locator('p').first()).toBeHidden();
  await rows.nth(1).locator('summary').first().click();
  await expect(rows.nth(1).locator('p').first()).toBeHidden();
});

test('Страницы меню доступны, незавершённые разделы и 404 различаются', async ({ page }) => {
  for (const path of ['/pricing', '/brands', '/bloggers', '/faq']) {
    expect((await page.goto(path))?.status()).toBe(200);
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(page.locator('h1').first()).not.toHaveText('Скоро');
  }
  await page.goto('/tasks');
  await expect(page.locator('h1')).toHaveText('Скоро');
  expect((await page.goto('/missing-e2e-page'))?.status()).toBe(404);
});

test('нет горизонтальной прокрутки', async ({ page }) => {
  await page.goto('/');
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over).toBeLessThanOrEqual(0);
});

test('мобильное меню открывается и закрывается', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'меню проверяем на телефоне');
  await page.goto('/');
  const burger = page.locator('[data-home-burger]');
  await burger.click();
  await expect(burger).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('[data-home-menu]')).toBeVisible();
  await page.locator('[data-home-menu] a', { hasText: 'вопросы' }).click();
  await expect(burger).toHaveAttribute('aria-expanded', 'false');
});

test('Гость может войти и выбрать роль', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#join a').first()).toHaveAttribute('href', '/register/creator');
  await expect(page.locator('#join a').last()).toHaveAttribute('href', '/register/business');
  await page.locator('[data-login]').click();
  await expect(page).toHaveURL(/\/login$/);
});

test('Переключение роли меняет пример и содержимое страницы', async ({ page }) => {
  await page.goto('/#steps');
  for (const [name, id] of [['Брендам', 'business'], ['Блогерам', 'creators']]) {
    const button = page.locator('#steps').getByRole('button', { name });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#' + id)).toBeVisible();
    await expect(page.locator('#business, #creators')).toHaveCount(1);
  }
});

test('Прямая ссылка открывает нужный блок', async ({ page }) => {
  await page.goto('/#business');
  await expect(page.locator('#business')).toBeInViewport();
  await page.goto('/#creators');
  await expect(page.locator('#creators')).toBeInViewport();
});

test('Уменьшение движения сохраняет доступ к форматам и вопросам', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('#formats h3')).toHaveCount(3);
  await page.locator('#faq summary').first().click();
  await expect(page.locator('#faq p').first()).toBeVisible();
});
