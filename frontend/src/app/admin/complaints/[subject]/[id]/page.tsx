import Admin from '../../../../../features/admin/Admin';
import Icon from '../../../../../shared/ui/Icon';
import TaskPage from '../../../../../features/listings/TaskPage';
import CreatorPage from '../../../../../features/listings/CreatorPage';
import {
  adminGet,
  COMPLAINT_REASON,
  SUBJECT_TITLE,
  when,
  type ComplaintCase,
} from '../../../../../lib/admin';
import { requireStaff } from '../../../../../server/session';
import { notFound } from 'next/navigation';
export const metadata = { title: 'Жалоба — админка Охвата', robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ subject: string; id: string }> }) {
  const { request } = await requireStaff('complaints');

  // Жалобы на предмет: сам предмет (как видят пользователи), все жалобы, решение — «Жалоба не подтвердилась»,
  // «Снять с публикации» (причину увидит владелец), «Заблокировать владельца».

  const { subject = '', id = '' } = await params;
  const r =
    Object.hasOwn(SUBJECT_TITLE, subject) && /^\d+$/.test(id)
      ? await adminGet<ComplaintCase>(request, `/api/admin/complaints/${subject}/${id}`)
      : null;
  if (!r || !r.ok) notFound();
  const c = r && r.ok ? r.data : null;
  const open = c?.complaints.some((x) => x.status === 'open');

  return (
    <Admin page="complaints">
      <a className="btn pill-text back-lnk" href="/admin/complaints">
        <Icon name="arrow-left" size={18} />
        Жалобы
      </a>
      {!c ? (
        <div className="empty">
          <Icon name="inbox" size={32} />
          <h2>Не найдено</h2>
        </div>
      ) : (
        <div className="rv">
          <div className="rv-main">
            <p className="sub">
              {SUBJECT_TITLE[c.subject]} #{c.id}
              {c.target && (
                <>
                  {' '}
                  ·{' '}
                  <a href={`/admin/users/${c.target.id}`}>
                    {c.target.businessName || c.target.creatorName || c.target.name || c.target.email}
                  </a>
                </>
              )}
            </p>
            {c.task && <TaskPage task={c.task} />}
            {c.card && <CreatorPage card={c.card} topics={c.card.topicTitles ?? c.card.topics} />}
            {!c.task && !c.card && c.subject !== 'user' && <p className="banner">Уже не опубликовано.</p>}
          </div>
          <aside className="rv-side">
            {open && (
              <section className="rv-box" data-resolve>
                <h2>Решение</h2>
                <form
                  className="rv-form"
                  data-act={`POST /api/admin/complaints/${c.subject}/${c.id}/resolve`}
                  data-done="/admin/complaints"
                  noValidate
                >
                  <label className="lbl" htmlFor="c-note">
                    Причина (увидит владелец)
                  </label>
                  <textarea
                    className="inp"
                    id="c-note"
                    name="note"
                    maxLength={500}
                    rows={3}
                    data-input="note"
                  ></textarea>
                  <p className="ferr" data-err="note" role="alert"></p>
                  <button className="btn pill-ghost" type="submit" name="action" value="dismiss">
                    Жалоба не подтвердилась
                  </button>
                  {c.subject !== 'user' && (
                    <button
                      className="btn pill-dark"
                      type="submit"
                      name="action"
                      value="hide"
                      data-ask="Снять с публикации?|Владелец увидит причину и сможет исправить.|Снять"
                    >
                      Снять с публикации
                    </button>
                  )}
                  <button
                    className="btn pill-danger-ol"
                    type="submit"
                    name="action"
                    value="block"
                    data-ask="Заблокировать владельца?|Вход закроется, все сеансы завершатся, задания и анкета пропадут из ленты.|Заблокировать"
                  >
                    Заблокировать владельца
                  </button>
                </form>
              </section>
            )}
            <section className="rv-box">
              <h2>Жалобы: {c.complaints.length}</h2>
              <ul className="rv-hist">
                {c.complaints.map((x, index) => (
                  <li key={index}>
                    <span>
                      <b>{COMPLAINT_REASON[x.reason] ?? x.reason}</b> ·{' '}
                      {x.status === 'open'
                        ? 'открыта'
                        : x.status === 'dismissed'
                          ? 'не подтвердилась'
                          : 'решена'}
                    </span>
                    {x.comment && <span>{x.comment}</span>}
                    <span className="muted">
                      {when(x.createdAt)} · {x.reporter || `id ${x.reporterId}`}
                    </span>
                    {x.resolution && <span className="muted">Решение: {x.resolution}</span>}
                  </li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      )}
    </Admin>
  );
}
