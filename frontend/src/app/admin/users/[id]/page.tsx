import Admin from '../../../../features/admin/Admin';
import Icon from '../../../../shared/ui/Icon';
import {
  ACTION_TITLE,
  adminGet,
  can,
  COMPLAINT_REASON,
  KIND_TITLE,
  PROVIDER_TITLE,
  ROLE_TITLE,
  when,
  type UserCard,
} from '../../../../lib/admin';
import { STATUS, PLATFORM_TITLE } from '../../../../content/app';
import { webLink } from '../../../../lib/web-link';
import { requireStaff } from '../../../../server/session';
import { notFound } from 'next/navigation';
export const metadata = { title: 'Пользователь — админка Охвата', robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { adm, me, request } = await requireStaff('users.view');

  // Карточка пользователя: общие данные, профили, способы входа, задания и анкета, соцсети, входы, решения и жалобы.
  // Блокировка и разблокировка с причиной (блок — выход везде, контент скрыт из ленты); роль и сброс 2FA — только
  // администратор.

  const id = (await params).id ?? '';
  const r = /^\d+$/.test(id) ? await adminGet<UserCard>(request, `/api/admin/users/${id}`) : null;
  if (!r || !r.ok) notFound();
  const c = r && r.ok ? r.data : null;
  const u = c?.user;
  const self = u?.id === me.user.id;
  const canBlock = !!u && !self && can(adm, 'users.block') && (!u.role || can(adm, 'staff.block'));

  return (
    <Admin page="users">
      <a className="btn pill-text back-lnk" href="/admin/users">
        <Icon name="arrow-left" size={18} />
        Пользователи
      </a>
      {!c || !u ? (
        <div className="empty">
          <Icon name="inbox" size={32} />
          <h2>Не найдено</h2>
        </div>
      ) : (
        <div className="rv">
          <div className="rv-main">
            <div className="head">
              <h1>{u.name || `id ${u.id}`}</h1>
              {u.blocked ? (
                <span className="st" data-s="rejected">
                  Заблокирован
                </span>
              ) : u.role ? (
                <span className="st" data-s="published">
                  {ROLE_TITLE[u.role]}
                </span>
              ) : null}
            </div>
            {u.blocked && (
              <p className="banner is-err" role="status">
                <Icon name="ban" size={20} />
                {u.blockedReason} · {when(u.blockedAt)}
              </p>
            )}
            <dl className="kv">
              <div>
                <dt>id</dt>
                <dd>{u.id}</dd>
              </div>
              <div>
                <dt>Почта</dt>
                <dd>{u.email || '—'}</dd>
              </div>
              <div>
                <dt>Город</dt>
                <dd>{u.city || '—'}</dd>
              </div>
              <div>
                <dt>Способы входа</dt>
                <dd>{c.providers.map((p) => PROVIDER_TITLE[p] ?? p).join(', ') || '—'}</dd>
              </div>
              <div>
                <dt>Бизнес</dt>
                <dd>{c.business ? `${c.business.name}, ${c.business.city}` : '—'}</dd>
              </div>
              <div>
                <dt>Автор</dt>
                <dd>{c.creator ? `${c.creator.name}, ${c.creator.city}` : '—'}</dd>
              </div>
              <div>
                <dt>Зарегистрирован</dt>
                <dd>{when(u.createdAt)}</dd>
              </div>
              <div>
                <dt>Последний вход</dt>
                <dd>{when(u.lastLoginAt)}</dd>
              </div>
            </dl>

            <section className="sec">
              <h2 className="sec-h">Задания: {c.tasks.length}</h2>
              {c.tasks.length > 0 && (
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Название</th>
                      <th>Статус</th>
                      <th>Изменено</th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.tasks.map((t, index) => (
                      <tr key={index}>
                        <td>
                          {t.status === 'pending_review' ? (
                            <a className="row-lnk" href={`/admin/review/task/${t.id}`}>
                              {t.title || 'Без названия'}
                            </a>
                          ) : (
                            t.title || 'Без названия'
                          )}
                        </td>
                        <td data-l="Статус">
                          <span className="st" data-s={t.status}>
                            {STATUS[t.status]}
                          </span>
                          {t.revision && (
                            <span className="tag" style={{ marginLeft: 6 }}>
                              правка: {STATUS[t.revision.status]}
                            </span>
                          )}
                        </td>
                        <td className="num" data-l="Изменено">
                          {when(t.updatedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
            <section className="sec">
              <h2 className="sec-h">Анкета</h2>
              {c.card ? (
                <p>
                  <span className="st" data-s={c.card.status}>
                    {STATUS[c.card.status]}
                  </span>{' '}
                  {c.card.name}, {c.card.city}
                </p>
              ) : (
                <p className="muted">Нет</p>
              )}
            </section>
            <section className="sec">
              <h2 className="sec-h">Соцсети</h2>
              {c.socials.length === 0 ? (
                <p className="muted">Нет</p>
              ) : (
                <ul className="rows">
                  {c.socials.map((s, index) => (
                    <li key={index}>
                      <Icon name={s.status === 'verified' ? 'badge-check' : 'circle-alert'} size={20} />
                      <div>
                        <p className="row-t">
                          {PLATFORM_TITLE[s.platform] ?? s.platform} ·{' '}
                          {s.url ? (
                            <a href={webLink(s.url)} target="_blank" rel="noopener nofollow ugc">
                              {s.title || s.handle}
                            </a>
                          ) : (
                            s.title || s.handle
                          )}
                        </p>
                        <p className="row-s">
                          {s.status === 'verified' ? `подтверждено ${when(s.verifiedAt)}` : s.status}
                        </p>
                      </div>
                      <span className="row-v">{s.followers.toLocaleString('ru-RU')}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="sec">
              <h2 className="sec-h">Входы</h2>
              {c.logins.length === 0 ? (
                <p className="muted">Нет записей</p>
              ) : (
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Когда</th>
                      <th>Способ</th>
                      <th>Устройство</th>
                      <th>Адрес</th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.logins.map((l, index) => (
                      <tr key={index}>
                        <td className="num">{when(l.at)}</td>
                        <td data-l="Способ">{PROVIDER_TITLE[l.method] ?? l.method}</td>
                        <td data-l="Устройство">{l.device}</td>
                        <td className="num" data-l="Адрес">
                          {l.ip}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>
          <aside className="rv-side">
            {!self && (
              <section className="rv-box">
                <h2>Действия</h2>
                {canBlock &&
                  (u.blocked ? (
                    <form className="rv-form" data-act={`POST /api/admin/users/${u.id}/unblock`} noValidate>
                      <label className="lbl" htmlFor="ub-r">
                        Причина разблокировки
                      </label>
                      <input className="inp" id="ub-r" name="reason" maxLength={500} data-input="reason" />
                      <p className="ferr" data-err="reason"></p>
                      <button className="btn pill-dark" type="submit">
                        Разблокировать
                      </button>
                    </form>
                  ) : (
                    <form
                      className="rv-form"
                      data-act={`POST /api/admin/users/${u.id}/block`}
                      data-ask="Заблокировать?|Вход закроется, все сеансы завершатся, задания и анкета пропадут из ленты.|Заблокировать"
                      noValidate
                    >
                      <label className="lbl" htmlFor="b-r">
                        Причина блокировки
                      </label>
                      <input className="inp" id="b-r" name="reason" maxLength={500} data-input="reason" />
                      <p className="ferr" data-err="reason"></p>
                      <button className="btn pill-danger-ol" type="submit" data-block>
                        <Icon name="ban" size={18} />
                        Заблокировать
                      </button>
                    </form>
                  ))}
                {can(adm, 'staff.manage') && !u.blocked && (
                  <form className="rv-form" data-act={`PUT /api/admin/users/${u.id}/role`} noValidate>
                    <p className="lbl">Роль: {ROLE_TITLE[u.role]}</p>
                    <div className="tpls">
                      {u.role !== 'moderator' && (
                        <button className="chip" type="submit" name="role" value="moderator">
                          Сделать модератором
                        </button>
                      )}
                      {u.role && (
                        <button
                          className="chip"
                          type="submit"
                          name="role"
                          value=""
                          data-ask="Снять роль?|Доступ к админке закроется.|Снять"
                        >
                          Снять роль
                        </button>
                      )}
                    </div>
                    <p className="muted" style={{ marginTop: 8 }}>
                      Полных администраторов добавляет владелец через ADMIN_EMAILS — здесь только модераторы.
                    </p>
                  </form>
                )}
                {can(adm, 'staff.manage') && u.role && (
                  <form
                    className="rv-form"
                    data-act={`POST /api/admin/users/${u.id}/reset-2fa`}
                    data-ask="Сбросить 2FA?|При следующем входе сотрудник настроит защиту заново.|Сбросить"
                    data-done="2FA сброшена"
                    noValidate
                  >
                    <button className="btn pill-ghost" type="submit">
                      Сбросить 2FA
                    </button>
                  </form>
                )}
              </section>
            )}
            {c.decisions.length > 0 && (
              <section className="rv-box">
                <h2>Решения по его заданиям и анкете</h2>
                <ul className="rv-hist">
                  {c.decisions.map((d, index) => (
                    <li key={index}>
                      <span>
                        <b>{ACTION_TITLE[d.action]}</b> · {KIND_TITLE[d.type]} #{d.itemId}
                      </span>
                      {d.reason && <span className="muted">{d.reason}</span>}
                      <span className="muted">{when(d.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {c.complaints.length > 0 && (
              <section className="rv-box">
                <h2>Жалобы на него: {c.complaints.length}</h2>
                <ul className="rv-hist">
                  {c.complaints.map((x, index) => (
                    <li key={index}>
                      <span>
                        <a href={`/admin/complaints/${x.subject}/${x.subjectId}`}>
                          {COMPLAINT_REASON[x.reason] ?? x.reason}
                        </a>
                      </span>
                      <span className="muted">{when(x.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </aside>
        </div>
      )}
    </Admin>
  );
}
