import { test, expect } from '@playwright/test';

test('Первый экран deal do с каруселью сохраняет сетку шапки', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready.then(() => true));
  for (const [selector, x, y, width, height] of [
    ['[data-intro]', 0, 0, 1440, 800],
    ['[data-intro] header', 0, 0, 1440, 88],
    ['[aria-label="deal do"]', 64, 32, 104, 24],
  ] as const) {
    expect(await page.locator(selector).boundingBox(), selector).toEqual({ x, y, width, height });
  }
  const heading = await page.locator('h1').boundingBox();
  const gallery = await page.locator('[data-cylinder]').boundingBox();
  expect(heading!.x + heading!.width).toBeLessThan(gallery!.x);
  await expect(page.getByRole('heading', { name: 'Коллаборации начинаются здесь' })).toBeVisible();
  await expect(page.locator('#join a').last()).toHaveAttribute('href', '#business');
});

test('Смена темы сохраняется после перезагрузки', async ({ page }) => {
  await page.goto('/');
  const toggle = page.locator('[data-theme-toggle]');
  await toggle.click();
  await expect(page.locator('[data-intro]')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
});

test('Карусель вращается только по выбору, выводит фото вперёд и замыкает круг', async ({ page }) => {
  await page.goto('/');
  const cards = page.locator('[data-photo]');
  const active = page.locator('[data-photo][aria-pressed=true]');
  const waitTurn = async () =>
    page.locator('[data-cylinder]').evaluate(async (root) => {
      await Promise.all(root.getAnimations({ subtree: true }).map((a) => a.finished));
    });
  await expect(page.locator('[data-trail]')).toHaveCount(0);
  await expect(page.locator('[data-theme-toggle]')).toBeEnabled();
  await page.mouse.move(90, 220);
  await expect(active).toHaveAccessibleName('Цветочная мастерская');
  const first = (await cards.first().boundingBox())!;
  const side = (await cards.nth(1).boundingBox())!;
  await cards.nth(1).click();
  await expect(active).toHaveAccessibleName('Фитнес');
  await waitTurn();
  const next = (await cards.nth(1).boundingBox())!;
  expect(next.width).toBeGreaterThan(side.width);
  expect(next.x).toBeCloseTo(first.x, 0);
  expect((await cards.first().boundingBox())!.width).toBeLessThan(first.width);
  await page.getByLabel('Предыдущее фото').click();
  await page.keyboard.press('ArrowLeft');
  await expect(active).toHaveAccessibleName('Барбершоп');
  await page.getByLabel('Следующее фото').click();
  await expect(active).toHaveAccessibleName('Цветочная мастерская');
  await waitTurn();
  const x = first.x + first.width / 2,
    y = first.y + first.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 90, y, { steps: 8 });
  await page.mouse.up();
  await expect(active).toHaveAccessibleName('Фитнес');
});

test('Ограничение движения отключает вращение и появление букв', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('h1 > span > span > span').first()).toHaveCSS('animation-name', 'none');
  await page.getByLabel('Следующее фото').click();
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
  const active = 'rgb(96, 57, 223)';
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
  await expect(nav).toHaveCSS('color', 'rgb(255, 255, 255)');
  await page.locator('#join a').last().hover();
  await expect(page.locator('#join a').last()).toHaveCSS('background-color', active);
  await expect(page.locator('#join a').first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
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
