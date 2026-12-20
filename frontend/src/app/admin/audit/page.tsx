import Admin from '../../../features/admin/Admin';
import Icon from '../../../shared/ui/Icon';
import { adminGet, qs, when, type AuditPage } from '../../../lib/admin';
import { requireStaff } from '../../../server/session';
import { notFound } from 'next/navigation';
import { toSearchParams, type Query } from '../../../server/query';
export const metadata = { title: 'Журнал — админка Охвата', robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const { adm, request } = await requireStaff('audit.view');
  const query = toSearchParams(await searchParams);
  // Журнал действий (только администратор): кто, что, над чем, до/после, причина, адрес и устройство. Записи не
  // изменяются и не удаляются (запрещено в базе). Поиск и отбор по действию, предмету, периоду; новые сверху.

  const sp = query;
  const f = {
    q: sp.get('q') ?? '',
    action: sp.get('action') ?? '',
    subject: sp.get('subject') ?? '',
    subjectId: sp.get('subjectId') ?? '',
    actor: sp.get('actor') ?? '',
  };
  const before = sp.get('before') ?? '';
  const r = adm.permissions.includes('audit.view')
    ? await adminGet<AuditPage>(request, `/api/admin/audit${qs({ ...f, before, limit: 50 })}`)
    : null;
  if (!r) notFound();
  const d = r && r.ok ? r.data : null;
  const ACTIONS: Record<string, string> = {
    'review.decision': 'Решение',
    'review.undo': 'Отмена решения',
    'review.applied': 'Решение применено',
    'review.category': 'Своя сфера',
    'review.format': 'Свой формат',
    'user.block': 'Блокировка',
    'user.unblock': 'Разблокировка',
    'role.set': 'Роль',
    'role.bootstrap': 'Роль из ADMIN_EMAILS',
    'complaint.resolve': 'Жалоба',
    'settings.update': 'Настройка',
    '2fa.enabled': '2FA включена',
    '2fa.reset': '2FA сброшена',
    '2fa.backup_regen': 'Новые резервные коды',
    '2fa.backup_used': 'Вход по резервному коду',
    '2fa.locked': 'Перебор кодов 2FA',
  };
  const json = (v: unknown) => (v === null || v === undefined ? '' : JSON.stringify(v));

  return (
    <Admin page="audit">
      <div className="head">
        <h1>Журнал действий</h1>
      </div>
      {!r ? (
        <p className="banner is-err">Журнал доступен только администратору.</p>
      ) : (
        <>
          <form className="qf" method="get" action="/admin/audit">
            <div className="qf-row">
              <label className="lbl-sr" htmlFor="a-q">
                Поиск
              </label>
              <input
                className="inp"
                id="a-q"
                name="q"
                defaultValue={f.q}
                placeholder="Действие, причина, сотрудник, адрес или id"
                maxLength={100}
              />
              <label className="lbl-sr" htmlFor="a-sid">
                id предмета
              </label>
              <input
                className="inp sm"
                id="a-sid"
                name="subjectId"
                defaultValue={f.subjectId}
                placeholder="id предмета"
                maxLength={100}
              />
              <input type="hidden" name="action" defaultValue={f.action} />
              <button className="btn pill-dark" type="submit">
                <Icon name="search" size={18} />
                Найти
              </button>
            </div>
            <div className="qf-row">
              <a
                className="chip"
                aria-current={!f.action ? 'true' : undefined}
                href={`/admin/audit${qs({ ...f, action: '' })}`}
              >
                Все
              </a>
              {[
                'review.decision',
                'user.block',
                'role.set',
                'complaint.resolve',
                'settings.update',
                '2fa.reset',
              ].map((a, index) => (
                <a
                  key={index}
                  className="chip"
                  aria-current={f.action === a ? 'true' : undefined}
                  href={`/admin/audit${qs({ ...f, action: a })}`}
                >
                  {ACTIONS[a]}
                </a>
              ))}
            </div>
          </form>
          {!d ? (
            <p className="banner is-err">Не удалось загрузить журнал.</p>
          ) : d.items.length === 0 ? (
            <div className="empty">
              <Icon name="scroll-text" size={32} />
              <h2>Записей нет</h2>
            </div>
          ) : (
            <>
              <table className="tbl" data-audit>
                <thead>
                  <tr>
                    <th>Когда</th>
                    <th>Кто</th>
                    <th>Что</th>
                    <th>Над чем</th>
                    <th>До → после</th>
                    <th>Откуда</th>
                  </tr>
                </thead>
                <tbody>
                  {d.items.map((e, index) => (
                    <tr key={index}>
                      <td className="num">{when(e.at)}</td>
                      <td data-l="Кто">{e.actorLabel || (e.actorId ? `id ${e.actorId}` : 'система')}</td>
                      <td data-l="Что">
                        <b>{ACTIONS[e.action] ?? e.action}</b>
                        {e.reason && <span className="json">{e.reason}</span>}
                      </td>
                      <td data-l="Над чем">
                        {e.subject}
                        {e.subjectId && ` #${e.subjectId}`}
                      </td>
                      <td data-l="До → после">
                        <span className="json">
                          {json(e.before)}
                          {e.before && e.after ? ' → ' : ''}
                          {json(e.after)}
                        </span>
                      </td>
                      <td className="num" data-l="Откуда">
                        {e.ip}
                        {e.device && <span className="json">{e.device}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {d.next && (
                <div className="pager">
                  <span></span>
                  <a className="btn pill-ghost" href={`/admin/audit${qs({ ...f, before: d.next })}`}>
                    Старше
                  </a>
                </div>
              )}
            </>
          )}
        </>
      )}
    </Admin>
  );
}
