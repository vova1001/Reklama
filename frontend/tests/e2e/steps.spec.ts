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
      await section.scrollIntoViewIfNeeded();
      await expect(number).toHaveText('01');
      await expect(section.getByRole('button', { name: 'Предыдущий шаг' })).toBeDisabled();
      for (const i of [1, 2, 3, 2, 1, 0]) {
        const forward = Number(await number.innerText()) === i;
        await section.getByRole('button', { name: forward ? 'Следующий шаг' : 'Предыдущий шаг' }).click();
        await section.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await expect(number).toHaveText('0' + (i + 1));
        if (i === 3) await expect(section.getByRole('button', { name: 'Следующий шаг' })).toBeDisabled();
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
  await expect(section.locator('strong')).toHaveText('02');
  await section.getByRole('button', { name: 'Брендам' }).click();
  await expect(section.locator('strong')).toHaveText('01');
  await section.getByRole('button', { name: 'Следующий шаг' }).click();
  await expect(section.locator('strong')).toHaveText('02');
  await expect(section.locator('[aria-live] h3')).toHaveText('Задача и отклики');
});

test('До смены содержимого поднимается старая карточка обеих ролей', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/#steps');
  const section = page.locator('#steps');
  const card = section.locator('[aria-hidden=true]');
  for (const [role, before, after] of [
    ['Блогерам', 'Создайте анкету автора', 'Подходящие партнёры'],
    ['Брендам', 'Создайте анкету бренда', 'Отклики на задачу'],
  ]) {
    await section.getByRole('button', { name: role }).click();
    await expect(card.locator('h3')).toHaveText(before);
    await card.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
    const midway = await section.evaluate(async el => {
      const panel = el.querySelector<HTMLElement>('[aria-hidden=true]')!;
      el.querySelector<HTMLButtonElement>('[aria-label="Следующий шаг"]')!.click();
      await new Promise(resolve => requestAnimationFrame(resolve));
      const [exit] = panel.getAnimations();
      exit.pause();
      exit.currentTime = Number(exit.effect!.getTiming().duration) / 2;
      const y = new DOMMatrix(getComputedStyle(panel).transform).m42;
      const title = panel.querySelector('h3')!.textContent;
      exit.play();
      return { title, y };
    });
    expect(midway.title).toBe(before);
    expect(midway.y).toBeLessThan(0);
    await expect(card.locator('h3')).toHaveText(after);
    await expect(card).toHaveCSS('transform', 'none');
    await section.getByRole('button', { name: 'Предыдущий шаг' }).click();
    await expect(card.locator('h3')).toHaveText(before);
  }
});
