import { api, busy } from '../../lib/client';
import { confirmDialog, guard, toast } from '../../lib/ui';
const root = document.querySelector<HTMLElement>('[data-view-page]');
const kind = root?.dataset.viewPage;
document.querySelector<HTMLButtonElement>('[data-withdraw-page]')?.addEventListener('click', async (e) => {
  const b = e.currentTarget as HTMLButtonElement;
  if (
    b.dataset.published &&
    !(await confirmDialog(
      'Снять с публикации?',
      'Страница перестанет открываться по ссылке, пока вы не опубликуете её снова. Неотправленные изменения станут черновиком.',
      'Снять',
    ))
  )
    return b.focus();
  busy(b, true);
  const r = await api('POST', `/api/me/pages/${kind}/withdraw`);
  if (r.ok) return location.assign(`/app/page?kind=${kind}`);
  busy(b, false);
  if (!guard(r.status)) toast(r.error.message);
});
document.querySelector<HTMLButtonElement>('[data-discard-page]')?.addEventListener('click', async (e) => {
  const b = e.currentTarget as HTMLButtonElement;
  if (
    !(await confirmDialog('Отменить изменения?', 'Останется опубликованная страница.', 'Отменить изменения'))
  )
    return b.focus();
  busy(b, true);
  const r = await api('DELETE', `/api/me/pages/${kind}/revision`);
  if (r.ok) return location.assign(`/app/page?kind=${kind}`);
  busy(b, false);
  if (!guard(r.status)) toast(r.error.message);
});
