import { api, busy } from '../../lib/client';
import { confirmDialog, guard, toast } from '../../lib/ui';
document.querySelector<HTMLButtonElement>('[data-withdraw]')?.addEventListener('click', async (e) => {
  const b = e.currentTarget as HTMLButtonElement;
  if (
    b.dataset.published &&
    !(await confirmDialog(
      'Снять с публикации?',
      'Задание пропадёт из ленты, пока вы не опубликуете его снова. Неотправленные изменения станут черновиком.',
      'Снять',
    ))
  )
    return b.focus();
  busy(b, true);
  const r = await api('POST', `/api/me/tasks/${b.dataset.withdraw}/withdraw`);
  if (r.ok) return location.reload();
  busy(b, false);
  if (!guard(r.status)) toast(r.error.message);
});
document.querySelector<HTMLButtonElement>('[data-discard]')?.addEventListener('click', async (e) => {
  const b = e.currentTarget as HTMLButtonElement;
  if (!(await confirmDialog('Отменить изменения?', 'Останется опубликованная версия.', 'Отменить изменения')))
    return b.focus();
  busy(b, true);
  const r = await api('DELETE', `/api/me/tasks/${b.dataset.discard}/revision`);
  if (r.ok) return location.assign(location.pathname);
  busy(b, false);
  if (!guard(r.status)) toast(r.error.message);
});
