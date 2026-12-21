import { test, expect } from '@playwright/test';

for (const [width, height] of [[1440, 900], [1280, 720], [768, 1024], [375, 760], [320, 568], [844, 390]]) {
  test('Прокрутка и стрелки для обеих ролей ' + width + '×' + height, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/#steps');
    await page.evaluate(() => document.fonts.ready);
    const section = page.locator('#steps');
    const number = section.locator('strong');
    for (const role of ['Блогерам', 'Брендам']) {
      const tab = section.getByRole('button', { name: role });
      await tab.click();
      await expect(tab).toHaveAttribute('aria-pressed', 'true');
      for (const i of [0, 1, 2, 3, 2, 1, 0]) {
        await section.evaluate((el, step) => {
          const start = scrollY + el.getBoundingClientRect().top;
          const distance = el.clientHeight - innerHeight;
          scrollTo({ top: start + distance * step / 3, behavior: 'instant' });
        }, i);
        await expect(number).toHaveText('0' + (i + 1));
      }
      for (const i of [1, 2, 3, 2, 1, 0]) {
        const forward = Number(await number.innerText()) === i;
        await section.getByRole('button', { name: forward ? 'Следующий шаг' : 'Предыдущий шаг' }).click();
        await section.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await expect(number).toHaveText('0' + (i + 1));
      }
      await expect(section.getByRole('button', { name: 'Предыдущий шаг' })).toBeDisabled();
      await expect(section.locator('[aria-live] h3')).toHaveText(role === 'Блогерам' ? 'Регистрация блогера' : 'Регистрация бренда');
    }
  });
}

test('При уменьшенном движении шаги доступны по стрелкам', async ({page}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#steps');
  const section = page.locator('#steps');
  await section.getByRole('button', { name: 'Следующий шаг' }).click();
  await section.getByRole('button', { name: 'Брендам' }).click();
  await expect(section.locator('strong')).toHaveText('02');
  await expect(section.locator('[aria-live] h3')).toHaveText('Задача и отклики');
});
