import Admin from '../../../features/admin/Admin';
import Icon from '../../../shared/ui/Icon';
import {
  adminGet,
  COMPLAINT_REASON,
  qs,
  SUBJECT_TITLE,
  waited,
  type ComplaintGroups,
} from '../../../lib/admin';
import { requireStaff } from '../../../server/session';

import { toSearchParams, type Query } from '../../../server/query';
export const metadata = { title: 'Жалобы — админка Охвата', robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const { request } = await requireStaff('complaints');
  const query = toSearchParams(await searchParams);
  // Очередь жалоб: предметы с открытыми жалобами (сколько, причины, когда первая), старые первыми.

  const subject = query.get('subject') ?? '';
  const offset = Math.max(0, Number(query.get('offset')) || 0);
  const r = await adminGet<ComplaintGroups>(
    request,
    `/api/admin/complaints${qs({ subject, offset, limit: 50 })}`,
  );
  const d = r.ok ? r.data : null;

  return (
    <Admin page="complaints">
      <div className="head">
        <div>
          <h1>Жалобы</h1>
          {d && (
            <p className="sub">
              Открытых предметов: <b>{d.total}</b>
            </p>
          )}
        </div>
      </div>
      <div className="qf-row qf" role="group" aria-label="Что">
        <a className="chip" aria-current={!subject ? 'true' : undefined} href="/admin/complaints">
          Все
        </a>
        {Object.entries(SUBJECT_TITLE).map(([k, t], index) => (
          <a
            key={index}
            className="chip"
            aria-current={subject === k ? 'true' : undefined}
            href={`/admin/complaints?subject=${k}`}
          >
            {t}
          </a>
        ))}
      </div>
      {!d ? (
        <p className="banner is-err" role="alert">
          <Icon name="circle-alert" size={20} />
          Не удалось загрузить жалобы.
        </p>
      ) : d.items.length === 0 ? (
        <div className="empty">
          <Icon name="check" size={32} />
          <h2>Жалоб нет</h2>
          <p>Новые появятся здесь.</p>
        </div>
      ) : (
        <table className="tbl" data-complaints>
          <thead>
            <tr>
              <th>На что</th>
              <th>Чьё</th>
              <th>Причины</th>
              <th>Жалоб</th>
              <th>Ждёт</th>
            </tr>
          </thead>
          <tbody>
            {d.items.map((g, index) => (
              <tr key={index} data-c-item={`${g.subject}:${g.subjectId}`}>
                <td>
                  <a className="row-lnk" href={`/admin/complaints/${g.subject}/${g.subjectId}`}>
                    {SUBJECT_TITLE[g.subject] ?? g.subject} #{g.subjectId}
                  </a>
                </td>
                <td data-l="Чьё">{g.targetName || `id ${g.targetId}`}</td>
                <td data-l="Причины">{g.reasons.map((x) => COMPLAINT_REASON[x] ?? x).join(', ')}</td>
                <td className="num" data-l="Жалоб">
                  {g.total}
                </td>
                <td className="num" data-l="Ждёт">
                  {waited(g.firstAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Admin>
  );
}
