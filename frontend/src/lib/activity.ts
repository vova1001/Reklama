import type { operations } from './api.gen';

type PageView = operations['reportPageView']['requestBody']['content']['application/json'];

// Сопоставляем только pathname. В журнал уходит константа, даже для карточек и редакторов.
const routes: [RegExp, PageView['page']][] = [
  [/^\/app$/, 'app.feed'],
  [/^\/app\/card$/, 'app.card'],
  [/^\/app\/creator\/\d+$/, 'app.creator'],
  [/^\/app\/notifications$/, 'app.notifications'],
  [/^\/app\/page$/, 'app.page'],
  [/^\/app\/profile$/, 'app.profile'],
  [/^\/app\/settings$/, 'app.settings'],
  [/^\/app\/task\/\d+$/, 'app.task'],
  [/^\/app\/tasks$/, 'app.tasks'],
  [/^\/app\/tasks\/\d+$/, 'app.task_edit'],
  [/^\/app\/tasks\/new$/, 'app.task_new'],
  [/^\/admin$/, 'admin.dashboard'],
  [/^\/admin\/2fa$/, 'admin.2fa'],
  [/^\/admin\/audit$/, 'admin.audit'],
  [/^\/admin\/complaints$/, 'admin.complaints'],
  [/^\/admin\/complaints\/[a-z_]+\/\d+$/, 'admin.complaint'],
  [/^\/admin\/queue$/, 'admin.queue'],
  [/^\/admin\/review\/[a-z_]+\/[a-zA-Z0-9_-]+$/, 'admin.review'],
  [/^\/admin\/settings$/, 'admin.settings'],
  [/^\/admin\/users$/, 'admin.users'],
  [/^\/admin\/users\/\d+$/, 'admin.user'],
];

/** Ждём открытия фоновой вкладки. Повторный запуск эффекта в StrictMode не создаёт второй просмотр. */
export function observePage(
  pathname: string | null,
  last: { current: string | null },
  send: (view: PageView, delayed: boolean) => void,
) {
  if (!pathname || last.current === pathname) return;
  const page = routes.find(([pattern]) => pattern.test(pathname))?.[1];
  if (!page) return;

  const delayed = document.visibilityState !== 'visible';
  const report = () => {
    if (document.visibilityState !== 'visible') return;
    document.removeEventListener('visibilitychange', report);
    last.current = pathname;
    send({ page }, delayed);
  };
  document.addEventListener('visibilitychange', report);
  report();
  return () => document.removeEventListener('visibilitychange', report);
}
