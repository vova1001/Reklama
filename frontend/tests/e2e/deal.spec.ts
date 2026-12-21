import { test, expect } from '@playwright/test';

test('Первый экран deal do с каруселью сохраняет сетку шапки', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready.then(() => true));
  for (const [selector, x, y, width, height] of [
    ['[data-intro]', 0, 0, 1440, 800],
    ['[data-intro] header', 0, 0, 1440, 56],
    ['[aria-label="deal do"]', 24, 16, 104, 24],
  ] as const) {
    expect(await page.locator(selector).boundingBox(), selector).toEqual({ x, y, width, height });
  }
  const heading = await page.locator('h1').boundingBox();
  const gallery = await page.locator('[data-cylinder]').boundingBox();
  expect(heading!.x + heading!.width / 2).toBeCloseTo(gallery!.x + gallery!.width / 2, 0);
  for (const card of await page.locator('[data-photo]').all()) {
    const box = (await card.boundingBox())!;
    for (const line of await page.locator('h1 > span').all()) {
      const rect = (await line.boundingBox())!;
      expect(
        box.x + box.width <= rect.x || box.x >= rect.x + rect.width ||
        box.y + box.height <= rect.y || box.y >= rect.y + rect.height,
      ).toBe(true);
    }
  }
  await expect(page.getByRole('heading', { name: 'Коллаборации начинаются здесь' })).toBeVisible();
  await expect(page.locator('#join a').last()).toHaveAttribute('href', '#business');
});

test('Смена темы сохраняется после перезагрузки', async ({ page }) => {
  await page.goto('/');
  const toggle = page.locator('[data-theme-toggle]');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(page.locator('[data-intro]')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
});

test('Каждая группа вращается независимо', async ({ page }) => {
  await page.goto('/');
  const groups = page.locator('[data-group]');
  await expect(groups).toHaveCount(3);
  const positions = () => groups.evaluateAll((items) => items.map((item) =>
    Array.from(item.querySelectorAll('button'), (el) => getComputedStyle(el).transform),
  ));
  for (let i = 0; i < 3; i++) {
    const group = groups.nth(i);
    const cards = group.locator('[data-photo]');
    await expect(cards).toHaveCount([3, 2, 4][i]);
    const before = await positions();
    const first = (await cards.first().boundingBox())!;
    const side = (await cards.nth(1).boundingBox())!;
    await cards.nth(1).click();
    await expect(cards.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await group.evaluate(async (el) => {
      await Promise.all(el.getAnimations({ subtree: true }).filter((a) => a instanceof CSSTransition && a.transitionProperty === '--deal-turn').map((a) => a.finished));
    });
    const after = await positions();
    for (let j = 0; j < 3; j++) if (i !== j) expect(after[j]).toEqual(before[j]);
    const next = (await cards.nth(1).boundingBox())!;
    expect(next.width).toBeGreaterThan(side.width);
    expect(next.x).toBeCloseTo(first.x, 0);
    expect((await cards.first().boundingBox())!.width).toBeLessThan(first.width);
    await cards.nth(1).press('ArrowLeft');
    await expect(cards.first()).toHaveAttribute('aria-pressed', 'true');
    await group.evaluate(async (el) => {
      await Promise.all(el.getAnimations({ subtree: true }).filter((a) => a instanceof CSSTransition && a.transitionProperty === '--deal-turn').map((a) => a.finished));
    });
  }
  const first = (await groups.first().locator('button').first().boundingBox())!;
  const x = first.x + first.width / 2, y = first.y + first.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 90, y, { steps: 8 });
  await page.mouse.up();
  await expect(groups.first().locator('button').last()).toHaveAttribute('aria-pressed', 'true');
});

test('Ограничение движения отключает вращение и появление букв', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('h1 > span > span > span').first()).toHaveCSS('animation-name', 'none');
  await page.locator('[data-photo]').first().click();
  await expect(page.locator('[data-photo]').nth(1)).toHaveAttribute('aria-pressed', 'true');
  expect(
    await page.locator('[data-cylinder]').evaluate((el) => el.getAnimations({ subtree: true }).length),
  ).toBe(0);
});

test('Эффекты кнопок, меню и заголовка', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto('/');
  const letters = page.locator('h1 > span > span > span');
  await expect(letters).toHaveCount('Коллаборацииначинаютсяздесь'.length);
  expect(await letters.first().evaluate((el) => getComputedStyle(el).animationName)).not.toBe('none');
  expect(
    await letters.last().evaluate((el) => parseFloat(getComputedStyle(el).animationDelay)),
  ).toBeGreaterThan(0.6);
  for (const dark of [true, false]) {
    if (!dark) await page.locator('[data-theme-toggle]').click();
    const active = dark ? 'rgb(228, 249, 112)' : 'rgb(96, 57, 223)';
    const login = page.locator('[data-login]');
    await login.hover();
    await expect(login).toHaveCSS('background-color', active);
    await expect(page.locator('header a[href="#join"]:visible')).toHaveCSS(
      'background-color',
      'rgba(0, 0, 0, 0)',
    );
    const nav = page.locator('header nav a').first();
    await nav.hover();
    await expect(nav).toHaveCSS('background-color', active);
    await expect(nav).toHaveCSS('color', dark ? 'rgb(21, 24, 16)' : 'rgb(255, 255, 255)');
    await page.locator('#join a').last().hover();
    await expect(page.locator('#join a').last()).toHaveCSS('background-color', active);
    await expect(page.locator('#join a').first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  }
});

test('Некорректное значение cookie не попадает в разметку', async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: 'deal-theme', value: 'invalid-deal-theme', url: baseURL! }]);
  const response = await page.goto('/');
  expect(await response!.text()).not.toContain('invalid-deal-theme');
  await expect(page.locator('[data-intro]')).toHaveAttribute('data-theme', 'light');
});

test('Компактное меню доступно с клавиатуры', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 760 });
  await page.goto('/');
  const menu = page.locator('[data-home-burger]');
  await expect(menu).toBeEnabled();
  await menu.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-home-menu] a').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(page.locator('[data-home-menu]')).toBeHidden();
});

test('Первый экран без обрезки в промежуточных размерах', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready.then(() => true));
  for (const width of [320, 375, 640, 641, 768, 800, 1024, 1119, 1120, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const outside = await page
      .locator('h1 > span, [data-photo], header a:visible, #join a, [data-theme-toggle]')
      .evaluateAll((items) =>
        items
          .filter((item) => {
            const { left, right } = item.getBoundingClientRect();
            return left < 0 || right > window.innerWidth;
          })
          .map((item) => item.textContent),
      );
    expect(outside, String(width)).toEqual([]);
  }
});
