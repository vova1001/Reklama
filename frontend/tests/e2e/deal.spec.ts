import { test, expect } from '@playwright/test';

test('Первый экран deal do соответствует сетке Figma', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready.then(() => true));
  for (const [selector, x, y, width, height] of [
    ['[data-intro]', 0, 0, 1440, 800],
    ['[data-intro] header', 0, 0, 1440, 88],
    ['[aria-label="deal do"]', 64, 32, 104, 24],
    ['h1', 347, 288, 746, 160],
    ['#join a:first-child', 528, 552, 184, 48],
  ] as const) {
    expect(await page.locator(selector).boundingBox(), selector).toEqual({ x, y, width, height });
  }
  const lineWidths = await page
    .locator('h1 > span')
    .evaluateAll((lines) => lines.map((line) => line.getBoundingClientRect().width));
  expect(Math.abs(lineWidths[0] - 596)).toBeLessThan(3);
  expect(Math.abs(lineWidths[1] - 746)).toBeLessThan(3);
  await expect(page.getByRole('heading', { name: 'Коллаборации начинаются здесь' })).toBeVisible();
  await expect(page.locator('#join a').last()).toHaveAttribute('href', '/register/business');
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

test('Первый экран без фотографий за указателем', async ({page}) => {
  await page.goto('/');
  await page.mouse.move(100,300);
  await page.mouse.move(650,350,{steps:10});
  await expect(page.locator('[data-trail], [data-cylinder], [data-intro] section img')).toHaveCount(0);
});

test('Ограничение движения отключает появление букв', async ({page}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('h1 > span > span > span').first()).toHaveCSS('animation-name','none');
});
test('Заголовок появляется по буквам с размытием только слова «здесь»', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const letters = page.locator('h1 > span > span > span');
  await expect(letters).toHaveCount('Коллаборацииначинаютсяздесь'.length);
  expect(await letters.first().evaluate((el) => getComputedStyle(el).animationName)).not.toBe('none');
  expect(
    await letters.last().evaluate((el) => parseFloat(getComputedStyle(el).animationDelay)),
  ).toBeGreaterThan(0.6);
  const style = await page.addStyleTag({ content: 'h1 span span span { animation: none !important; }' });
  await style.evaluate(el => {
    void document.body.offsetWidth;
    el.textContent = 'h1 span span span { animation-play-state: paused !important; animation-delay: -160ms !important; }';
  });
  const blurred = await letters.evaluateAll(nodes => nodes
    .filter(node => getComputedStyle(node).filter !== 'none')
    .map(node => node.textContent).join(''));
  expect(blurred).toBe('здесь');
  await letters.evaluateAll(nodes => nodes.forEach(node => node.getAnimations().forEach(a => a.finish())));
  await expect(letters.last()).toHaveCSS('filter', 'none');
  await expect(letters.last()).toHaveCSS('opacity', '1');
});

test('Эффекты кнопок и меню', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto('/');
  const active = 'rgb(96, 57, 223)';
  const login = page.locator('[data-login]');
  await login.hover();
  await expect(login).toHaveCSS('background-color', active);
  await expect(page.locator('header a[href="/#join"]:visible')).toHaveCSS(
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
      .locator('h1 > span, header a:visible, #join a, [data-theme-toggle]')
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

test('Навигация по центру макета и не перекрывает кнопки на узком экране', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const menu = page.locator('[data-home-menu]');
  for (const width of [1440, 1366, 1280, 1200, 1152, 1120, 1119, 768, 375, 320]) {
    await page.setViewportSize({ width, height: 800 });
    if (width < 1120) {
      await expect(menu).toBeHidden();
      await expect(page.locator('[data-home-burger]')).toBeVisible();
      continue;
    }
    const nav = (await menu.boundingBox())!;
    const logo = (await page.locator('header a[aria-label="deal do"]').boundingBox())!;
    const login = (await page.locator('[data-login]').boundingBox())!;
    expect(nav.x).toBeGreaterThanOrEqual(logo.x + logo.width + 24);
    expect(login.x - nav.x - nav.width).toBeGreaterThanOrEqual(23.99);
    expect(nav.y + nav.height / 2).toBeCloseTo(login.y + login.height / 2, 0);
    if (width === 1440) expect(nav.x + nav.width / 2).toBeCloseTo(720, 0);
  }
});
