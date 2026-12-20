import { api, busy } from '../../lib/client';
import { confirmDialog, guard, toast } from '../../lib/ui';
document.querySelector<HTMLButtonElement>('[data-withdraw-card]')?.addEventListener('click', async (e) => {
  const b = e.currentTarget as HTMLButtonElement;
  if (
    b.dataset.published &&
    !(await confirmDialog(
      'Снять с публикации?',
      'Анкета пропадёт из ленты, пока вы не опубликуете её снова. Неотправленные изменения станут черновиком.',
      'Снять',
    ))
  )
    return b.focus();
  busy(b, true);
  const r = await api('POST', '/api/me/card/withdraw');
  if (r.ok) return location.reload();
  busy(b, false);
  if (!guard(r.status)) toast(r.error.message);
});
document.querySelector<HTMLButtonElement>('[data-discard-card]')?.addEventListener('click', async (e) => {
  const b = e.currentTarget as HTMLButtonElement;
  if (!(await confirmDialog('Отменить изменения?', 'Останется опубликованная анкета.', 'Отменить изменения')))
    return b.focus();
  busy(b, true);
  const r = await api('DELETE', '/api/me/card/revision');
  if (r.ok) return location.assign('/app/card');
  busy(b, false);
  if (!guard(r.status)) toast(r.error.message);
});
