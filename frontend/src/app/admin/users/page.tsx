import Admin from '../../../features/admin/Admin';
import Icon from '../../../shared/ui/Icon';
import { adminGet, qs, ROLE_TITLE, when, type AdminUser } from '../../../lib/admin';
import { requireStaff } from '../../../server/session';

import { toSearchParams, type Query } from '../../../server/query';
export const metadata = { title: 'Пользователи — админка Охвата', robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const { request } = await requireStaff('users.view');
  const query = toSearchParams(await searchParams);
  // Пользователи: поиск по id, почте, имени и названиям профилей; отбор — сотрудники, заблокированные.

  const sp = query;
  const q = (sp.get('q') ?? '').slice(0, 100);
  const staff = sp.get('staff') === '1';
  const blocked = sp.get('blocked') === '1';
  const offset = Math.max(0, Number(sp.get('offset')) || 0);
  const r = await adminGet<{ items: AdminUser[] }>(
    request,
    `/api/admin/users${qs({ q, staff: staff ? '1' : '', blocked: blocked ? '1' : '', offset, limit: 50 })}`,
  );
  const items = r.ok ? r.data.items : null;
  const keep = (o: Record<string, string | number>) =>
    qs({ q, staff: staff ? '1' : '', blocked: blocked ? '1' : '', ...o });

  return (
    <Admin page="users">
      <div className="head">
        <h1>Пользователи</h1>
      </div>
      <form className="qf" method="get" action="/admin/users">
        <div className="qf-row">
          <label className="lbl-sr" htmlFor="u-q">
            Поиск
          </label>
          <input
            className="inp"
            id="u-q"
            name="q"
            defaultValue={q}
            placeholder="id, почта, имя или название"
            maxLength={100}
          />
          {staff && <input type="hidden" name="staff" defaultValue="1" />}
          {blocked && <input type="hidden" name="blocked" defaultValue="1" />}
          <button className="btn pill-dark" type="submit">
            <Icon name="search" size={18} />
            Найти
          </button>
        </div>
        <div className="qf-row">
          <a
            className="chip"
            aria-current={staff ? 'true' : undefined}
            href={`/admin/users${keep({ staff: staff ? '' : '1' })}`}
          >
            Сотрудники
          </a>
          <a
            className="chip"
            aria-current={blocked ? 'true' : undefined}
            href={`/admin/users${keep({ blocked: blocked ? '' : '1' })}`}
          >
            Заблокированные
          </a>
        </div>
      </form>
      {!items ? (
        <p className="banner is-err" role="alert">
          <Icon name="circle-alert" size={20} />
          Не удалось загрузить пользователей.
        </p>
      ) : items.length === 0 ? (
        <div className="empty">
          <Icon name="users" size={32} />
          <h2>Никого не нашли</h2>
        </div>
      ) : (
        <>
          <table className="tbl" data-users>
            <thead>
              <tr>
                <th>Кто</th>
                <th>Почта</th>
                <th>Профили</th>
                <th>Роль</th>
                <th>Зарегистрирован</th>
                <th>Вход</th>
              </tr>
            </thead>
            <tbody>
              {items.map((u, index) => (
                <tr key={index} data-user={u.id}>
                  <td>
                    <a className="row-lnk" href={`/admin/users/${u.id}`}>
                      {u.name || `id ${u.id}`}
                    </a>
                    {u.blocked && (
                      <span className="tag is-err" style={{ marginLeft: 6 }}>
                        заблокирован
                      </span>
                    )}
                  </td>
                  <td data-l="Почта">{u.email || '—'}</td>
                  <td data-l="Профили">
                    {[u.businessName, u.creatorName].filter(Boolean).join(' · ') || '—'}
                  </td>
                  <td data-l="Роль">
                    {u.role ? <span className="tag is-ok">{ROLE_TITLE[u.role]}</span> : '—'}
                  </td>
                  <td className="num" data-l="Зарегистрирован">
                    {when(u.createdAt)}
                  </td>
                  <td className="num" data-l="Вход">
                    {when(u.lastLoginAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="pager">
            {offset > 0 ? (
              <a
                className="btn pill-ghost"
                href={`/admin/users${keep({ offset: Math.max(0, offset - 50) })}`}
              >
                Назад
              </a>
            ) : (
              <span></span>
            )}
            {items.length === 50 && (
              <a className="btn pill-ghost" href={`/admin/users${keep({ offset: offset + 50 })}`}>
                Дальше
              </a>
            )}
          </div>
        </>
      )}
    </Admin>
  );
}
