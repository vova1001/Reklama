import { Fragment } from 'react';
import Admin from '../../../features/admin/Admin';
import Icon from '../../../shared/ui/Icon';
import {
  adminGet,
  KIND_TITLE,
  qs,
  reviewHref,
  waited,
  type Queue,
  type ReviewKind,
} from '../../../lib/admin';
import { fetchCategories } from '../../../lib/auth';
import { requireStaff } from '../../../server/session';

import { toSearchParams, type Query } from '../../../server/query';
export const metadata = { title: 'Проверка — админка Охвата', robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const { request } = await requireStaff('review');
  const query = toSearchParams(await searchParams);
  // Очередь проверки: задания, анкеты, правки опубликованного, свои сферы и форматы. Отбор (тип, сфера, город,
  // когда отправлено), поиск, «старые первыми». Взятые другими модераторами не видны. «Начать проверку» — берёт
  // первый по отбору и открывает карточку; дальше — следующий автоматически.

  const sp = query;
  const kinds = sp.getAll('type').filter((k): k is ReviewKind => Object.hasOwn(KIND_TITLE, k));
  const cats = sp.getAll('category');
  const city = (sp.get('city') ?? '').slice(0, 100);
  const q = (sp.get('q') ?? '').slice(0, 100);
  const sort = sp.get('sort') === 'newest' ? 'newest' : 'oldest';
  const period = sp.get('period') ?? '';
  const offset = Math.max(0, Number(sp.get('offset')) || 0);
  const PAGE = 50;

  // период — от и до по Москве (сервер принимает даты ГГГГ-ММ-ДД)
  const day = (d: number) => new Date(Date.now() + 3 * 3600_000 - d * 86400_000).toISOString().slice(0, 10);
  const PERIODS: Record<string, { title: string; from?: string; to?: string }> = {
    today: { title: 'Сегодня', from: day(0) },
    '3d': { title: '3 дня', from: day(2) },
    week: { title: 'Неделя', from: day(6) },
    older: { title: 'Старше недели', to: day(7) },
  };
  const per = PERIODS[period];
  const [r, categories] = await Promise.all([
    adminGet<Queue>(
      request,
      `/api/admin/queue${qs({ type: kinds, category: cats, city, q, sort, from: per?.from, to: per?.to, limit: PAGE, offset })}`,
    ),
    fetchCategories(request),
  ]);
  const data = r.ok ? r.data : null;
  const catTitle = (s: string) => categories.common.find((c) => c.slug === s)?.title ?? s;
  const keep = (o: Record<string, string | number | undefined>) =>
    qs({ type: kinds, category: cats, city, q, sort, period, ...o });

  return (
    <Admin page="queue">
      <div className="head">
        <div>
          <h1>Проверка</h1>
          {data && (
            <p className="sub">
              В очереди: <b>{data.total}</b>
              {data.oldest && (
                <>
                  {' '}
                  · дольше всех ждёт <b>{waited(data.oldest)}</b>
                </>
              )}
            </p>
          )}
        </div>
        <button
          className="btn pill-emerald"
          type="button"
          data-start-review
          disabled={!data || data.total === 0}
        >
          <Icon name="arrow-right" size={18} />
          Начать проверку
        </button>
      </div>

      <form className="qf" method="get" action="/admin/queue" data-queue-filter>
        <div className="qf-row" role="group" aria-label="Тип">
          {(Object.keys(KIND_TITLE) as ReviewKind[]).map((k) => (
            <Fragment key={k}>
              <input
                type="checkbox"
                className="lbl-sr"
                name="type"
                defaultValue={k}
                id={`t-${k}`}
                defaultChecked={kinds.includes(k)}
                tabIndex={-1}
                aria-hidden="true"
              />
              <button
                type="button"
                className="chip"
                aria-pressed={kinds.includes(k) ? 'true' : 'false'}
                data-toggle-input={`t-${k}`}
              >
                {KIND_TITLE[k]}
              </button>
            </Fragment>
          ))}
        </div>
        <div className="qf-row" role="group" aria-label="Сфера">
          {categories.common.map((c) => (
            <Fragment key={c.slug}>
              <input
                type="checkbox"
                className="lbl-sr"
                name="category"
                defaultValue={c.slug}
                id={`c-${c.slug}`}
                defaultChecked={cats.includes(c.slug)}
                tabIndex={-1}
                aria-hidden="true"
              />
              <button
                type="button"
                className="chip"
                aria-pressed={cats.includes(c.slug) ? 'true' : 'false'}
                data-toggle-input={`c-${c.slug}`}
              >
                {c.title}
              </button>
            </Fragment>
          ))}
        </div>
        <div className="qf-row">
          <label className="lbl-sr" htmlFor="qf-q">
            Поиск
          </label>
          <input
            className="inp"
            id="qf-q"
            name="q"
            defaultValue={q}
            placeholder="Название, имя или id"
            maxLength={100}
          />
          <label className="lbl-sr" htmlFor="qf-city">
            Город
          </label>
          <input
            className="inp sm"
            id="qf-city"
            name="city"
            defaultValue={city}
            placeholder="Город"
            maxLength={100}
          />
          <input type="hidden" name="from" defaultValue={per?.from ?? ''} />
          <input type="hidden" name="to" defaultValue={per?.to ?? ''} />
          <input type="hidden" name="period" defaultValue={period} />
          <input type="hidden" name="sort" defaultValue={sort} />
          <button className="btn pill-dark" type="submit">
            <Icon name="search" size={18} />
            Найти
          </button>
        </div>
        <div className="qf-row">
          <span className="muted">Отправлено:</span>
          {Object.entries(PERIODS).map(([k, p], index) => (
            <a
              key={index}
              className="chip"
              aria-current={period === k ? 'true' : undefined}
              href={`/admin/queue${keep({ period: period === k ? '' : k })}`}
            >
              {p.title}
            </a>
          ))}
          <span className="muted" style={{ marginLeft: 8 }}>
            Порядок:
          </span>
          <a
            className="chip"
            aria-current={sort === 'oldest' ? 'true' : undefined}
            href={`/admin/queue${keep({ sort: 'oldest' })}`}
          >
            Старые первыми
          </a>
          <a
            className="chip"
            aria-current={sort === 'newest' ? 'true' : undefined}
            href={`/admin/queue${keep({ sort: 'newest' })}`}
          >
            Новые первыми
          </a>
        </div>
      </form>

      {!data ? (
        <p className="banner is-err" role="alert">
          <Icon name="circle-alert" size={20} />
          Не удалось загрузить очередь. Обновите страницу.
        </p>
      ) : data.items.length === 0 ? (
        <div className="empty">
          <Icon name="check" size={32} />
          <h2>Проверять нечего</h2>
          <p>По этому отбору очередь пуста.</p>
        </div>
      ) : (
        <>
          <table className="tbl" data-queue>
            <thead>
              <tr>
                <th>Тип</th>
                <th>Название</th>
                <th>Кто</th>
                <th>Сфера</th>
                <th>Город</th>
                <th>Ждёт</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((it, index) => (
                <tr key={index} data-q-item={`${it.type}:${it.id}`}>
                  <td data-l="Тип">
                    <span className="tag">{KIND_TITLE[it.type]}</span>
                    {it.mine && (
                      <span className="tag is-ok" style={{ marginLeft: 6 }}>
                        В работе у вас
                      </span>
                    )}
                  </td>
                  <td>
                    <a className="row-lnk" href={reviewHref(it.type, it.id)}>
                      {it.title || 'Без названия'}
                    </a>
                  </td>
                  <td data-l="Кто">{it.ownerName || (it.ownerId ? `id ${it.ownerId}` : '—')}</td>
                  <td data-l="Сфера">{it.categories.map(catTitle).join(', ') || '—'}</td>
                  <td data-l="Город">{it.city || '—'}</td>
                  <td className="num" data-l="Ждёт">
                    {waited(it.waitingSince)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {(offset > 0 || offset + PAGE < data.total) && (
            <div className="pager">
              {offset > 0 ? (
                <a
                  className="btn pill-ghost"
                  href={`/admin/queue${keep({ offset: Math.max(0, offset - PAGE) })}`}
                >
                  Назад
                </a>
              ) : (
                <span></span>
              )}
              {offset + PAGE < data.total && (
                <a className="btn pill-ghost" href={`/admin/queue${keep({ offset: offset + PAGE })}`}>
                  Дальше
                </a>
              )}
            </div>
          )}
        </>
      )}
    </Admin>
  );
}
