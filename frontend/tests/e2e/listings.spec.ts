import { fileURLToPath } from 'node:url';
import { test, expect, type Browser, type Page, type TestInfo } from '@playwright/test';
import { jsErrors, login, uniq } from './helpers';
import { botOn, chatId, connectTelegram, tgUser } from './social';

// Задание бизнеса и анкета автора: редактор на весь экран, черновик сохраняется сам, удобная проверка (ошибка после
// ухода с поля, «Опубликовать» ведёт к первому незаполненному, «Осталось: …»), блоки (Enter, Backspace, вставка
// строк, Alt+↑/↓, шаблоны), фото, предпросмотр, автоматическая проверка (MODERATION_MODE=auto — сразу «Опубликовано»),
// лента карточками у другого пользователя: наведение — главное поверх фото, нажатие — страница целиком.
const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const saved = (page: Page) => expect(page.locator('[data-state]')).toContainText('Сохранено', { timeout: 10_000 });
/** Задание сохранилось на сервере (не только черновик формы). */
async function taskSaved(page: Page) {
  await expect(page).toHaveURL(/\/app\/tasks\/\d+$/, { timeout: 10_000 });
}
/** Редактор готов (черновик восстановлен, обработчики на месте). */
const ready = (page: Page) => expect(page.locator('[data-editor][data-ready]')).toHaveCount(1);
const step = (page:Page)=>page.locator('[data-next]').click();
async function beginTask(page:Page){
  await page.locator('[data-biz] [data-v=offline]').click();
  await step(page);
  await page.locator('[data-goal-item=views] [data-goal-check]').click();
  await step(page);
  await expect(page.locator('[data-err="goal.views"]')).not.toBeEmpty();
  await page.locator('[name="target.views"]').fill('5000');
  await page.locator('[name="reward.views"]').fill('3000');
  await step(page);
}
async function goToDescription(page:Page){
  await beginTask(page);
  await page.locator('[data-cats] [data-slug]').first().click();
  await page.getByLabel('Город').fill('Казань');
  await page.getByRole('button',{name:'Reels',exact:true}).click();
  await step(page);
  await page.locator('[data-days="7"]').click();
  await step(page);
  await expect(page.locator('[data-step=look]')).toBeVisible();
}
const tag = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

test.beforeEach(async ({ context }) => {
  await context.route('https://telegram.org/**', (r) => r.abort());
});

const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
function dateIn(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const p = (n: number) => String(n).padStart(2, '0');
  return {
    ru: `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`, iso: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`,
    label: `${d.getDate()} ${MONTHS_GEN[d.getMonth()]} ${d.getFullYear()}`, month: d.getMonth(),
  };
}

async function csrf(page: Page) {
  return { 'X-CSRF-Token': (await (await page.request.get('/api/auth/config')).json()).csrfToken as string };
}

/** Второй пользователь в своём окне (тот же вид устройства), сразу в нужном режиме. */
async function otherUser(browser: Browser, info: TestInfo, name: string, mode: 'business' | 'creator') {
  const u = info.project.use;
  const ctx = await browser.newContext({ baseURL: u.baseURL, viewport: u.viewport, isMobile: u.isMobile, hasTouch: u.hasTouch, userAgent: u.userAgent, deviceScaleFactor: u.deviceScaleFactor });
  const page = await ctx.newPage();
  await login(page, uniq(info.project.name, name));
  expect((await page.request.patch('/api/me/mode', { headers: await csrf(page), data: { mode } })).status()).toBe(200);
  return page;
}


/** Карточка в ленте: на устройствах с наведением — «полотно» поверх фото, на телефоне — строка под фото. */
async function expectTileSummary(tile: ReturnType<Page['locator']>, text: RegExp, info: TestInfo) {
  if (info.project.use.hasTouch) {
    await expect(tile.locator('.tile-brief')).toBeVisible();
    await expect(tile.locator('.tile-brief')).toContainText(text);
    await expect(tile.locator('[data-sheet]')).toBeHidden();
  } else {
    const sheet = tile.locator('[data-sheet]');
    await expect(sheet).toHaveCSS('opacity', '0');
    await tile.hover();
    await expect(sheet).toHaveCSS('opacity', '1');
    await expect(sheet).toContainText(text);
    await expect(tile.locator('.tile-brief')).toBeHidden();
  }
}

test('задание: редактор на весь экран, проверка у полей, блоки, фото → сразу опубликовано, видно автору', async ({ page, browser }, info) => {
  test.slow();
  const errors = jsErrors(page);
  const city = `Казань ${tag()}`;
  await login(page, uniq(info.project.name, 'task'));
  await page.goto('/app/tasks/new');
  await ready(page);
  await expect(page.locator('.rail:visible, .bn:visible')).toHaveCount(1);
  await expect(page.getByRole('link', {name:'Закрыть'})).toBeVisible();
  await expect(page.getByRole('tab', {name:'Просмотр'})).toBeVisible();
  await step(page);
  await expect(page.locator('[data-err="biz"]')).not.toBeEmpty();
  await beginTask(page);
  await taskSaved(page);
  const id = Number(page.url().split('/').pop());
  await expect(page.locator('[data-err="biz"]')).toBeHidden();
  await page.getByLabel('Город').fill(city);
  // сфер — несколько: отмечены галочкой
  const cats = page.locator('[data-cats] [data-slug]');
  await cats.nth(0).click();
  await cats.nth(1).click();
  await expect(cats.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(cats.nth(1).locator('.ic').first()).toHaveCSS('opacity', '1');
  const slugs = [await cats.nth(0).getAttribute('data-slug'), await cats.nth(1).getAttribute('data-slug')];
  const fmt = page.locator('[data-formats]');
  for(const name of ['Reels','Shorts','TikTok']) {
    await fmt.getByRole('button',{name,exact:true}).click();
    await expect(fmt.getByRole('button',{name,exact:true})).toHaveAttribute('aria-pressed','true');
  }
  await step(page);
  await page.getByRole('radio', { name: 'После одобрения' }).click();
  // срок обязателен: пилюли или «+ Свой» — свой календарь (от завтра до 90 дней) и время по желанию;
  // без «Своего» поля даты не видно
  const due = page.locator('[data-due]');
  await expect(due.locator('[data-due-panel]')).toBeHidden();
  await due.getByRole('button', { name: 'Неделя' }).click();
  await expect(due.getByRole('button', { name: 'Неделя' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('input[name="publishBy"]')).toHaveValue(dateIn(7).ru);
  await due.getByRole('button', { name: 'Своя дата' }).click();
  await expect(due.locator('[data-due-panel]')).toBeVisible();
  await expect(due.getByRole('button', { name: 'Своя дата' })).toHaveAttribute('aria-pressed', 'true');
  if (dateIn(0).month !== dateIn(7).month) await due.getByRole('button', { name: 'Предыдущий месяц' }).click();
  await expect(due.getByRole('button', { name: dateIn(0).label, exact: true })).toBeDisabled(); // сегодня — нельзя
  if (dateIn(10).month !== dateIn(0).month) await due.getByRole('button', { name: 'Следующий месяц' }).click();
  await due.getByRole('button', { name: dateIn(10).label, exact: true }).click();
  await expect(due.getByRole('button', { name: dateIn(10).label, exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Время').fill('1830');
  await expect(page.getByLabel('Время')).toHaveValue('18:30');
  await expect(due.locator('[data-due-sum]')).toContainText('18:30 по Москве');
  await expect(page.locator('input[name="publishBy"]')).toHaveValue(dateIn(10).ru);
  await expect(page.locator('[data-err="publishBy"]')).toBeHidden();
  await step(page);
  await step(page);
  await expect(page.locator('[data-err="title"]')).not.toBeEmpty();
  await page.locator('[name=title]').fill('Сторис о новом осеннем меню');
  await page.locator('[name=description]').fill('Снимите завтрак при утреннем свете');
  await page.locator('[name=script]').fill('Сырники и интерьер');

  await page.getByText('Материалы для автора',{exact:true}).click();
  // обложка — с кадрированием 16:9; два фото «что показать»
  await page.locator('[data-cover] input[type=file]').setInputFiles(fixture('photo.jpg'));
  await page.getByRole('dialog', { name: 'Кадрирование' }).getByRole('button', { name: 'Готово' }).click();
  await expect(page.locator('[data-cover] .up-t[data-id]')).toHaveCount(1, { timeout: 15_000 });
  await page.locator('[data-photos] input[type=file]').setInputFiles([fixture('photo.jpg'), fixture('portrait.jpg')]);
  await expect(page.locator('[data-photos] .up-t[data-id]')).toHaveCount(2, { timeout: 20_000 });
  await saved(page);
  await expect.poll(async () => (await (await page.request.get(`/api/me/tasks/${id}`)).json()).photos.length, { timeout: 10_000 }).toBe(2);

  const draft = await (await page.request.get(`/api/me/tasks/${id}`)).json();
  expect(draft.status).toBe('draft');
  expect(draft.formats).toEqual(['reels', 'shorts', 'tiktok']);
  expect(draft.categories).toEqual(slugs);
  expect(draft.access).toBe('approval');
  expect(draft.rewardKopecks).toBe(300000);
  expect(draft.publishBy).toBe(dateIn(10).iso);
  expect(draft.publishTime).toBe('18:30');
  expect(draft.deadlineAt).toBeTruthy();
  expect(draft.minLikes).toBeUndefined();
  expect(draft.blocks[0].title).toBe('Описание');
  expect(draft.blocks[0].items).toEqual(['Снимите завтрак при утреннем свете']);
  expect(draft.script).toBe('Сырники и интерьер');
  expect(draft.photos).toHaveLength(2);
  // фото черновика — только владельцу
  const guest = await browser.newContext();
  expect((await guest.request.get(new URL(draft.cover.src, page.url()).toString())).status()).toBe(404);
  await guest.close();

  // предпросмотр — как увидят авторы
  await page.getByRole('tab', { name: 'Просмотр' }).click();
  const pv = page.locator('[data-preview]');
  await expect(pv.locator('.it-t')).toHaveText('Сторис о новом осеннем меню');
  await expect(pv).toContainText(/3\s000\s₽/);
  await expect(pv.locator('.body-b h3')).toHaveText(['Описание', 'Сценарий']);
  await page.getByRole('tab', { name: 'Форма' }).click();

  // опубликовать — проверка автоматическая: сразу «Опубликовано», в журнале — «одобрено автоматически»
  await step(page);
  await page.locator('[data-submit]').click();
  await page.waitForURL(`**/app/tasks/${id}?sent=1`);
  await expect(page.locator('[data-status-label]')).toHaveText('Опубликовано');
  await expect(page.locator('.banner.is-ok')).toContainText('Опубликовано');
  expect((await (await page.request.get(`/api/me/tasks/${id}`)).json()).status).toBe('published');
  await page.goto('/app/tasks');
  await expect(page.locator('.it', { hasText: 'Сторис о новом осеннем меню' }).locator('.task-status')).toHaveText('Опубликовано');

  // другой пользователь (автор) видит задание в ленте карточкой; отбор по городу
  const other = await otherUser(browser, info, 'task-viewer', 'creator');
  await other.goto(`/app?city=${encodeURIComponent(city)}`);
  await expect(other.getByRole('heading', { level: 1, name: 'Задания' })).toBeVisible();
  const tile = other.locator(`[data-tile="${id}"]`);
  await expect(tile.locator('.tile-t')).toHaveText('Сторис о новом осеннем меню');
  await expect(tile.locator('.tile-facts')).toContainText(city);
  const deadlineLabel = dateIn(10).label.replace(' ' + new Date().getFullYear(), '');
  await expect(tile.locator('.tile-facts')).toContainText('до ' + deadlineLabel + ', 18:30');
  await expect(tile.locator('.tile-ph img')).toBeVisible();
  await expect(tile.locator('.tile-facts')).toContainText(/3\s000\s₽/);
  await other.goto('/app?city=Нетакогогорода');
  await expect(other.locator(`[data-tile="${id}"]`)).toHaveCount(0);
  // отбор по нескольким сферам — подходит любая из выбранных
  await other.goto(`/app?city=${encodeURIComponent(city)}&category=${slugs[1]}&category=nosuch-cat`);
  await expect(other.locator(`[data-tile="${id}"]`)).toHaveCount(1);
  await expect(other.locator('.pk-btn').first()).toHaveAttribute('data-on', '1');
  // нажатие — страница задания целиком
  await other.goto(`/app?city=${encodeURIComponent(city)}`);
  await other.locator(`[data-tile="${id}"] a`).click();
  await other.waitForURL(`**/app/task/${id}`);
  await expect(other.getByRole('heading', { level: 1, name: 'Сторис о новом осеннем меню' })).toBeVisible();
  await expect(other.locator('.terms')).toContainText(/3\s000\s₽/);
  await expect(other.locator('.terms')).toContainText('до ' + deadlineLabel + ', 18:30');
  await expect(other.locator('.terms')).not.toContainText('лайк');
  await expect(other.locator('.body-b h3')).toHaveText(['Описание', 'Сценарий']);
  await expect(other.locator('.terms')).toContainText('Reels, Shorts, TikTok');
  // фото — поверх страницы: счётчик, стрелки и клавиши, миниатюры; Esc — закрыть, фокус — обратно; без новых вкладок
  const photo2 = other.locator('.body-ph [data-lb]').first();
  await photo2.click();
  const lb = other.getByRole('dialog', { name: 'Просмотр фото' });
  await expect(lb).toBeVisible();
  await expect(lb.locator('.lb-count')).toHaveText('2 / 3'); // обложка — первая
  await expect(lb.locator('.lb-th')).toHaveCount(3);
  await expect(lb.locator('.lb-th').nth(1)).toHaveAttribute('aria-current', 'true');
  await other.keyboard.press('ArrowRight');
  await expect(lb.locator('.lb-count')).toHaveText('3 / 3');
  await expect(lb.getByRole('button', { name: 'Следующее фото' })).toBeDisabled();
  await lb.getByRole('button', { name: 'Предыдущее фото' }).click();
  await lb.getByRole('button', { name: 'Фото 1 из 3' }).click();
  await expect(lb.locator('.lb-count')).toHaveText('1 / 3');
  await expect(lb.locator('.lb-img')).toHaveAttribute('src', /\/media\/.+\/800\.webp/);
  await other.keyboard.press('Escape');
  await expect(lb).toBeHidden();
  await expect(photo2).toBeFocused();
  expect(other.context().pages()).toHaveLength(1);
  // щелчок по фону — закрыть
  await other.locator('.page-cover-b').click();
  await expect(lb.locator('.lb-count')).toHaveText('1 / 3');
  await lb.locator('.lb-stage').click({ position: { x: 4, y: 4 } });
  await expect(lb).toBeHidden();
  await other.getByRole('button', { name: 'Откликнуться' }).click();
  await expect(other.locator('[data-toast]')).toContainText('Отклики появятся');

  // снять и изменить — пропадает из ленты, снова правится
  await page.goto(`/app/tasks/${id}`);
  await page.getByRole('button', { name: 'Снять с публикации' }).click();
  await page.getByRole('dialog', { name: 'Снять с публикации?' }).getByRole('button', { name: 'Снять' }).click();
  await expect(page.locator('[name=title]')).toHaveValue('Сторис о новом осеннем меню');
  expect((await other.request.get(`/api/tasks/${id}`)).status()).toBe(404);
  await other.context().close();
  expect(errors).toEqual([]);
});

test('черновик: сохраняется сам, ✕ закрывает, открывается из «Мои», удаляется', async ({ page }, info) => {
  const errors = jsErrors(page);
  await login(page, uniq(info.project.name, 'draft'));
  await page.goto('/app/tasks/new');
  await ready(page);
  await goToDescription(page);
  await page.locator('[name=title]').fill('Черновик про кофе');
  await page.locator('[name=description]').fill('Пока только идея');
  await taskSaved(page);
  // ✕ — сохраняет, если не успели, и закрывает
  await page.getByRole('link', { name: 'Закрыть' }).click();
  await page.waitForURL('**/app/tasks');
  await page.getByRole('button', { name: /Черновик/ }).click();
  const row = page.locator('.it', { hasText: 'Черновик про кофе' });
  await expect(row.locator('.task-status')).toHaveText('Черновик');
  await row.getByRole('link', { name: 'Изменить' }).click();
  await ready(page);
  await expect(page.locator('[name=title]')).toHaveValue('Черновик про кофе');
  await expect(page.locator('[name="target.views"]')).toHaveValue('5 000');
  await expect(page.locator('[name=description]')).toHaveValue('Пока только идея');
  expect((await (await page.request.get('/api/me/tasks')).json()).tasks[0].status).toBe('draft');
  // удалить из «Мои»
  await page.goto('/app/tasks');
  await page.locator('.it', { hasText: 'Черновик про кофе' }).getByRole('button', { name: 'Удалить' }).click();
  await page.getByRole('dialog', { name: 'Удалить задание?' }).getByRole('button', { name: 'Удалить' }).click();
  await expect(page.locator('.it', { hasText: 'Черновик про кофе' })).toHaveCount(0);
  expect((await (await page.request.get('/api/me/tasks')).json()).tasks).toHaveLength(0);
  expect(errors).toEqual([]);
});

// Баг 09: анкета автора не отправлялась — текст «О себе» без Enter не считался, «О себе» было обязательным,
// кнопка была недоступна без объяснения. Задача 12: подписчики — только из подтверждённой соцсети (Telegram — ботом).
test('анкета автора: из профиля, текст без Enter, без блоков → сразу опубликована, видна бизнесу', async ({ page, browser, request, context }, info) => {
  test.slow();
  test.skip(!(await botOn(request)), 'подтверждение Telegram — нужен стек make e2e-up');
  await context.route('https://t.me/**', (r) => r.fulfill({ body: 'telegram' }));
  const errors = jsErrors(page);
  const city = `Самара ${tag()}`;
  await login(page, uniq(info.project.name, 'card'));
  const h = await csrf(page);
  expect((await page.request.patch('/api/me/mode', { headers: h, data: { mode: 'creator' } })).status()).toBe(200);
  // как у заказчика: профиль автора из первого входа — темы и каналы (ссылка и @ник)
  expect((await page.request.put('/api/me/profile/creator', { headers: h, data: { name: 'Алина', city, spheres: ['food', 'beauty'], channels: ['https://t.me/alina', '@alina_ig'] } })).status()).toBe(200);
  await page.goto('/app/card');
  await ready(page);
  await expect(page.locator('.rail:visible, .bn:visible')).toHaveCount(1);
  await expect(page.getByLabel('Имя')).toHaveValue('Алина');
  await expect(page.locator('[data-cats] [aria-pressed="true"]')).toHaveCount(2);
  // соцсеть не подтверждена — «Осталось: соцсети», «Опубликовать» ведёт к кнопке «Подключить»
  await expect(page.locator('[data-left]')).toContainText('соцсети');
  const submit = page.getByRole('button', { name: 'Опубликовать' });
  await submit.click();
  await expect(page.locator('[data-err="platforms"]')).toHaveText('Подтвердите хотя бы одну соцсеть');
  await expect(page.locator('[data-platform="telegram"] [data-act]')).toBeFocused();
  await connectTelegram(page, request, tgUser(), { id: chatId(), type: 'channel', title: 'Алина ест', username: 'alina_eats', members: 12_000 });
  await expect(page.locator('[data-err="platforms"]')).toBeHidden();
  await expect(page.locator('[data-left]')).toBeHidden();
  // своя тема (подсказки похожих)
  await page.getByRole('button', { name: 'Своя' }).click();
  const cb = page.getByRole('combobox', { name: 'Своя категория' });
  await cb.fill('Настольные игры');
  await page.getByRole('option', { name: 'Добавить «Настольные игры»' }).click();
  await expect(page.locator('[data-cats] .chip.is-own[aria-pressed="true"]')).toContainText('Настольные игры');
  // «О себе» — текст без Enter
  await page.locator('[data-blocks] .bk').first().locator('.bi-in').first().fill('Снимаю еду и городские места');
  // фото
  await page.locator('[data-cover] input[type=file]').setInputFiles(fixture('portrait.jpg'));
  await page.getByRole('dialog', { name: 'Кадрирование' }).getByRole('button', { name: 'Готово' }).click();
  await page.locator('[data-photos] input[type=file]').setInputFiles([fixture('photo.jpg'), fixture('portrait.jpg')]);
  await expect(page.locator('[data-cover] .up-t[data-id], [data-photos] .up-t[data-id]')).toHaveCount(3, { timeout: 20_000 });
  await saved(page);
  await expect.poll(async () => (await (await page.request.get('/api/me/card')).json()).card?.works.length, { timeout: 10_000 }).toBe(2);
  const card = (await (await page.request.get('/api/me/card')).json()).card;
  expect(card.platforms).toMatchObject([{ kind: 'telegram', type: 'channel', url: 'https://t.me/alina_eats', followers: 12000, verified: true }]);
  expect(card.blocks[0].items).toEqual(['Снимаю еду и городские места']);
  expect(card.topics).toHaveLength(3);

  await submit.click();
  await page.waitForURL('**/app/card?sent=1');
  await expect(page.locator('[data-status-label]')).toHaveText('Опубликовано');
  expect((await (await page.request.get('/api/me/card')).json()).card.status).toBe('published');

  // бизнес видит анкету в ленте; наведение — главное; нажатие — анкета целиком
  const biz = await otherUser(browser, info, 'card-viewer', 'business');
  await biz.goto(`/app?city=${encodeURIComponent(city)}`);
  await expect(biz.getByRole('heading', { level: 1, name: 'Авторы' })).toBeVisible();
  const tile = biz.locator(`[data-tile="${card.id}"]`);
  await expect(tile.locator('.tile-t')).toHaveText('Алина');
  await expectTileSummary(tile, /12\s000/, info);
  await tile.locator('a').click();
  await biz.waitForURL(`**/app/creator/${card.id}`);
  await expect(biz.getByRole('heading', { level: 1, name: 'Алина' })).toBeVisible();
  await expect(biz.locator('.pv-tags')).toContainText('Настольные игры');
  await expect(biz.locator('.rows')).toContainText('Подтверждено');
  await expect(biz.locator('.rows .row-v')).toHaveText(/12\s000/);
  // портфолио — просмотр поверх страницы, листание
  await biz.locator('.body-ph [data-lb]').nth(1).click();
  const lb = biz.getByRole('dialog', { name: 'Просмотр фото' });
  await expect(lb.locator('.lb-count')).toHaveText('2 / 2');
  await biz.keyboard.press('ArrowLeft');
  await expect(lb.locator('.lb-count')).toHaveText('1 / 2');
  await lb.getByRole('button', { name: 'Закрыть' }).click();
  await expect(lb).toBeHidden();
  await biz.getByRole('button', { name: 'Предложить задание' }).click();
  await expect(biz.locator('[data-toast]')).toContainText('Предложения появятся');
  // фото опубликованной анкеты — всем
  expect((await biz.request.get(card.works[0].src)).status()).toBe(200);
  await biz.context().close();

  // снять и изменить
  await page.getByRole('button', { name: 'Снять с публикации' }).click();
  await page.getByRole('dialog', { name: 'Снять с публикации?' }).getByRole('button', { name: 'Снять' }).click();
  await expect(page.getByLabel('Имя')).toHaveValue('Алина');
  expect(errors).toEqual([]);
});

// Заполненное не теряется при обновлении: черновик формы — на сервере (Redis / PostgreSQL) и копия на устройстве.
test('черновик формы: заполнить → обновить → всё на месте; без связи — копия на устройстве', async ({ page }, info) => {
  const errors = jsErrors(page);
  await login(page, uniq(info.project.name, 'restore'));
  await page.goto('/app/tasks/new');
  await ready(page);
  await goToDescription(page);
  await page.locator('[name=title]').fill('Кофе');
  await page.locator('[name=description]').fill('Бариста и латте-арт');
  await saved(page);
  const slug=await page.locator('[data-cats] [data-slug]').first().getAttribute('data-slug');
  await page.reload();
  await ready(page);
  await expect(page.locator('[name=title]')).toHaveValue('Кофе');
  await expect(page.locator('[name="target.views"]')).toHaveValue('5 000');
  await expect(page.locator('[data-cats] [data-slug="'+slug+'"]')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('[name=description]')).toHaveValue('Бариста и латте-арт');
  for(let i=0;i<4;i++) await step(page);
  // нет связи с сервером черновиков — копия на устройстве; связь вернулась — уходит на сервер
  await page.route('**/api/me/drafts/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.abort()));
  await page.route('**/api/me/tasks**', (r) => r.abort());
  await page.locator('[name=title]').fill('Кофе с собой');
  await expect(page.locator('[data-state]')).toHaveText('Нет связи — сохранено на устройстве', { timeout: 10_000 });
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.reload();
  await ready(page);
  await expect(page.locator('[name=title]')).toHaveValue('Кофе с собой');
  const form = page.url().match(/\/app\/tasks\/(\d+)/) ? `task-${page.url().split('/').pop()}` : 'task-new';
  await expect.poll(async () => (await (await page.request.get(`/api/me/drafts/${form}`)).json()).draft?.data.fields.title, { timeout: 10_000 }).toBe('Кофе с собой');

  // анкета — так же
  await page.request.patch('/api/me/mode', { headers: await csrf(page), data: { mode: 'creator' } });
  await page.goto('/app/card');
  await ready(page);
  await page.getByLabel('Город').fill('Тверь');
  await page.locator('[data-blocks] .bk').first().locator('.bi-in').first().fill('Снимаю кофейни');
  await saved(page);
  await page.reload();
  await ready(page);
  await expect(page.getByLabel('Город')).toHaveValue('Тверь');
  await expect(page.locator('[data-blocks] .bk').first().locator('.bi-in').first()).toHaveValue('Снимаю кофейни');
  expect(errors).toEqual([]);
});

test('фото: понятные ошибки типа и размера, отмена загрузки', async ({ page }, info) => {
  await login(page, uniq(info.project.name, 'up'));
  await page.goto('/app/tasks/new');
  await ready(page);
  await goToDescription(page);
  await page.getByText('Материалы для автора',{exact:true}).click();
  const input = page.locator('[data-photos] input[type=file]');
  await input.setInputFiles(fixture('anim.gif'));
  await expect(page.locator('[data-toast]')).toContainText('JPEG, PNG, WebP или HEIC');
  await input.setInputFiles({ name: 'big.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(11 << 20, 1) });
  await expect(page.locator('[data-toast]')).toContainText('больше 10 МБ');
  await expect(page.locator('[data-photos] .up-t')).toHaveCount(0);
  // не фото под видом JPEG — отказ сервера у плитки
  await input.setInputFiles({ name: 'fake.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') });
  await expect(page.locator('[data-photos] .up-t.is-error .up-err')).toContainText('JPEG, PNG, WebP или HEIC');
  // отмена: медленная сеть — «Отменить загрузку»
  await page.route('**/api/me/media', async (r) => {
    await new Promise((res) => setTimeout(res, 3000));
    await r.continue().catch(() => {});
  });
  await input.setInputFiles(fixture('photo.jpg'));
  await page.locator('[data-photos] .up-t.is-loading').getByRole('button', { name: 'Отменить загрузку' }).click();
  await expect(page.locator('[data-photos] .up-t.is-loading')).toHaveCount(0);
});

test('сервер проверяет сам: неполное — 400 по полям, чужое — 404, лишнее поле — 400', async ({ page }, info) => {
  await login(page, uniq(info.project.name, 'api'));
  const csrf = (await (await page.request.get('/api/auth/config')).json()).csrfToken;
  const h = { 'X-CSRF-Token': csrf };
  const base = { title: '', city: '', nationwide: false, categories: [] as string[], formats: [] as string[], access: 'open', minViews: 0, rewardKopecks: 0, publishBy: '', blocks: [], cover: '', photos: [] };
  const created = await page.request.post('/api/me/tasks', { headers: h, data: base });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  const sub = await page.request.post(`/api/me/tasks/${id}/submit`, { headers: h });
  expect(sub.status()).toBe(400);
  const f = (await sub.json()).error.fields;
  for (const k of ['title', 'city', 'categories', 'formats', 'minViews', 'reward', 'publishBy', 'blocks']) expect(f[k], k).toBeTruthy();
  // свои форматы: нормализуются, до 10; сфер — до 5
  const norm = await page.request.put(`/api/me/tasks/${id}`, { headers: h, data: { ...base, formats: [' Reels', '  прямой   эфир ', 'обзор кофе', 'reels'] } });
  expect((await norm.json()).formats).toEqual(['reels', 'Прямой эфир', 'Обзор кофе']);
  const many = await page.request.put(`/api/me/tasks/${id}`, { headers: h, data: { ...base, formats: Array.from({length:11}, (_,i) => 'Обзор '+(i+1)) } });
  expect(many.status()).toBe(400);
  expect((await many.json()).error.fields.formats).toBe('Не больше 10 форматов');
  const link = await page.request.put(`/api/me/tasks/${id}`, { headers: h, data: { ...base, formats: ['vk.com/x'] } });
  expect((await link.json()).error.fields.formats).toBeTruthy();
  const cats = await page.request.put(`/api/me/tasks/${id}`, { headers: h, data: { ...base, categories: ['a', 'b', 'c', 'd', 'e', 'f'] } });
  expect((await cats.json()).error.fields.categories).toBe('Не больше 5 сфер');
  const hints = await (await page.request.get('/api/me/formats/similar?q=' + encodeURIComponent('обзор'))).json();
  expect(hints.items.map((x: { title: string }) => x.title)).toEqual(expect.arrayContaining(['Обзор', 'Обзор кофе']));
  const bad = await page.request.put(`/api/me/tasks/${id}`, { headers: h, data: { ...base, blocks: [{ kind: 'links', title: 'x', items: ['javascript:alert(1)'] }] } });
  expect((await bad.json()).error.fields['blocks.0']).toBeTruthy();
  expect((await page.request.put(`/api/me/tasks/${id}`, { headers: h, data: { ...base, status: 'published' } })).status()).toBe(400);
  expect((await page.request.get('/api/me/tasks/999999999')).status()).toBe(404);
});
