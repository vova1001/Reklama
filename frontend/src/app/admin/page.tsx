import Admin from '../../features/admin/Admin';
import Icon from '../../shared/ui/Icon';
import { requireStaff } from '../../server/session';
import { adminGet, can, KIND_TITLE, waited, type Dashboard } from '../../lib/admin';
export const metadata = { title: 'Сводка — админка Охвата', robots: { index: false } };
export default async function Page() {
  const { adm, request } = await requireStaff('dashboard');
  const r = await adminGet<Dashboard>(request, '/api/admin/dashboard');
  const d = r.ok ? r.data : null;
  const inQueue = d?.queue.reduce((s, q) => s + q.total, 0) ?? 0;
  const avg = d
    ? d.avgReviewSeconds < 3600
      ? `${Math.round(d.avgReviewSeconds / 60)} мин`
      : `${(d.avgReviewSeconds / 3600).toFixed(1).replace('.', ',')} ч`
    : '—';

  return (
    <Admin page="dashboard">
      <div className="head">
        <h1>Сводка</h1>
        {can(adm, 'review') && (
          <a className="btn pill-emerald" href="/admin/queue">
            <Icon name="list-checks" size={18} />К проверке
          </a>
        )}
      </div>
      {!d ? (
        <p className="banner is-err" role="alert">
          <Icon name="circle-alert" size={20} />
          Не удалось загрузить сводку. Обновите страницу.
        </p>
      ) : (
        <>
          <dl className="stats" data-stats>
            <div className="stat">
              <dt>В очереди сейчас</dt>
              <dd data-stat="queue">{inQueue}</dd>
            </div>
            <div className="stat">
              <dt>Решено сегодня</dt>
              <dd>
                {d.decidedToday} <small>за неделю {d.decidedWeek}</small>
              </dd>
            </div>
            <div className="stat">
              <dt>Среднее время проверки</dt>
              <dd>
                {avg} <small>за 7 дней</small>
              </dd>
            </div>
            <div className="stat">
              <dt>Новые пользователи</dt>
              <dd>
                {d.usersToday} <small>за неделю {d.usersWeek}</small>
              </dd>
            </div>
            <div className="stat">
              <dt>Открытые жалобы</dt>
              <dd>
                <a href="/admin/complaints">{d.openComplaints}</a>
              </dd>
            </div>
          </dl>
          <section className="sec" aria-labelledby="q-h">
            <h2 className="sec-h" id="q-h">
              Ждут проверки
            </h2>
            {d.queue.length === 0 ? (
              <p className="muted">Очередь пуста.</p>
            ) : (
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Что</th>
                    <th>Сколько</th>
                    <th>Ждёт дольше всех</th>
                  </tr>
                </thead>
                <tbody>
                  {d.queue.map((q) => (
                    <tr key={q.type}>
                      <td>
                        <a className="row-lnk" href={`/admin/queue?type=${q.type}`}>
                          {KIND_TITLE[q.type]}
                        </a>
                      </td>
                      <td className="num" data-l="Сколько">
                        {q.total}
                      </td>
                      <td className="num" data-l="Ждёт">
                        {waited(q.oldest)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </Admin>
  );
}
