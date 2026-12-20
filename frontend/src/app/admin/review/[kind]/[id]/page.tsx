import Admin from '../../../../../features/admin/Admin';
import Icon from '../../../../../shared/ui/Icon';
import TaskPage from '../../../../../features/listings/TaskPage';
import CreatorPage from '../../../../../features/listings/CreatorPage';
import Fields from '../../../../../features/admin/Fields';
import PageView from '../../../../../features/listings/PageView';
import {
  ACTION_TITLE,
  adminGet,
  COMPLAINT_REASON,
  KIND_TITLE,
  ROLE_TITLE,
  waited,
  when,
  type ReviewItem,
  type ReviewKind,
} from '../../../../../lib/admin';
import { STATUS } from '../../../../../content/app';
import { requireStaff } from '../../../../../server/session';
import { notFound } from 'next/navigation';
export const metadata = { title: 'Проверка — админка Охвата', robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const { adm, request } = await requireStaff('review');

  // Карточка проверки: как увидят пользователи (фото — просмотр поверх), все поля (у правки — что изменилось),
  // подтверждённые соцсети, владелец и его история (прошлые решения, жалобы). Справа — решения: «Опубликовать» (A),
  // «Отклонить» (R, шаблоны причин + свой текст), «На доработку» (D, замечания по полям); J — следующий, K — назад.
  // Элемент берётся в работу при открытии (аренда 10 минут, другие его не видят).

  const kind = (await params).kind as ReviewKind;
  const id = (await params).id ?? '';
  const r =
    Object.hasOwn(KIND_TITLE, kind) && /^[a-zA-Z0-9_-]+$/.test(id)
      ? await adminGet<ReviewItem>(request, `/api/admin/review/${kind}/${encodeURIComponent(id)}`)
      : null;
  if (!r || !r.ok) notFound();
  const it = r && r.ok ? r.data : null;
  const isPage = kind === 'page' || kind === 'page_revision';
  const listing =
    kind === 'task' || kind === 'task_revision' || kind === 'card' || kind === 'card_revision' || isPage;
  const fieldsFor =
    kind === 'card' || kind === 'card_revision'
      ? ['general', 'name', 'city', 'topics', 'platforms', 'blocks', 'avatar', 'works']
      : isPage
        ? ['general', 'title', 'slug', 'spheres', 'city', 'logo', 'cover', 'blocks']
        : [
            'general',
            'title',
            'categories',
            'city',
            'formats',
            'minViews',
            'reward',
            'publishBy',
            'blocks',
            'cover',
            'photos',
          ];
  const statusOf = (s: string) => STATUS[s.replace('revision:', '')] ?? s;

  return (
    <Admin page="queue">
      <div
        data-review
        data-kind={kind}
        data-id={id}
        data-in-queue={it?.inQueue ? '1' : undefined}
        data-listing={listing ? '1' : undefined}
      >
        <div className="head">
          <a className="btn pill-text back-lnk" href="/admin/queue">
            <Icon name="arrow-left" size={18} />
            Очередь
          </a>
          <span className="keys" aria-hidden="true">
            {listing ? 'A — опубликовать · R — отклонить · D — на доработку · ' : ''}J — следующий · K — назад
          </span>
        </div>
        {!it ? (
          <div className="empty">
            <Icon name="inbox" size={32} />
            <h2>Не найдено</h2>
            <p>Возможно, уже проверено или удалено.</p>
            <button className="btn pill-emerald" type="button" data-next>
              Следующий
            </button>
          </div>
        ) : (
          <>
            <p className="sub">
              <span className="tag">{KIND_TITLE[kind]}</span>{' '}
              {it.inQueue ? (
                <>
                  ждёт <b>{waited(it.waitingSince)}</b>
                </>
              ) : (
                <b>уже не на проверке</b>
              )}
            </p>
            <p className="rv-lease" data-lease role="status" aria-live="polite"></p>
            <div className="rv">
              <div className="rv-main">
                {it.task && <TaskPage task={it.task} />}
                {it.card && <CreatorPage card={it.card} topics={it.card.topicTitles ?? it.card.topics} />}
                {it.page && (
                  <>
                    <p className="sub" data-page-addr>
                      {it.page.kind === 'creator' ? 'Профиль автора' : 'Страница бизнеса'} · адрес{' '}
                      <b>
                        /{it.page.kind === 'creator' ? 'c' : 'b'}/{it.page.slug}
                      </b>
                    </p>
                    <PageView page={it.page} explain />
                    {it.livePage && (
                      <details className="rv-diff">
                        <summary>Опубликовано сейчас</summary>
                        <PageView page={it.livePage} explain />
                      </details>
                    )}
                  </>
                )}
                {it.category && (
                  <section>
                    <h1>{it.category.title}</h1>
                    <p className="sub">
                      Своя сфера · id {it.category.id} · {it.category.slug}
                    </p>
                    <dl className="kv">
                      <div>
                        <dt>Выбрана</dt>
                        <dd>
                          в заданиях: {it.usage?.tasks ?? 0}, в анкетах: {it.usage?.cards ?? 0}
                        </dd>
                      </div>
                    </dl>
                  </section>
                )}
                {it.format && (
                  <section>
                    <h1>{it.format.title}</h1>
                    <p className="sub">Свой формат · в заданиях: {it.format.tasks}</p>
                  </section>
                )}
                {(it.task || it.card) && (
                  <details className="rv-diff" open={kind.endsWith('revision')}>
                    <summary>{kind.endsWith('revision') ? 'Что изменилось' : 'Все поля'}</summary>
                    <Fields task={it.task} live={it.liveTask} card={it.card} liveCard={it.liveCard} />
                  </details>
                )}
              </div>

              <aside className="rv-side" aria-label="Решение и история">
                {listing && it.inQueue && (
                  <section className="rv-box" data-decide>
                    <h2>Решение</h2>
                    <p className="muted">Применится через {adm.undoSeconds} с — можно отменить.</p>
                    <div className="rv-acts">
                      <button className="btn pill-emerald" type="button" data-act="approve">
                        <span>Опубликовать</span>
                        <span className="kbd">A</span>
                      </button>
                      <button
                        className="btn pill-ghost"
                        type="button"
                        data-act="rework"
                        aria-expanded="false"
                        aria-controls="f-rework"
                      >
                        <span>На доработку</span>
                        <span className="kbd">D</span>
                      </button>
                      <button
                        className="btn pill-danger-ol"
                        type="button"
                        data-act="reject"
                        aria-expanded="false"
                        aria-controls="f-reject"
                      >
                        <span>Отклонить</span>
                        <span className="kbd">R</span>
                      </button>
                    </div>
                    <form className="rv-form" id="f-reject" data-form="reject" hidden noValidate>
                      <p className="lbl">Причина — её увидит владелец</p>
                      <div className="tpls" role="group" aria-label="Шаблоны причин">
                        {adm.rejectTemplates.map((t, index) => (
                          <button
                            key={index}
                            type="button"
                            className="chip"
                            aria-pressed="false"
                            data-tpl={t.text}
                          >
                            {t.text}
                          </button>
                        ))}
                      </div>
                      <label className="lbl-sr" htmlFor="rj-reason">
                        Причина отказа
                      </label>
                      <textarea
                        className="inp"
                        id="rj-reason"
                        name="reason"
                        maxLength={500}
                        rows={3}
                        placeholder="Шаблон и/или свой текст"
                        data-input="reason"
                      ></textarea>
                      <p className="ferr" data-err="reason" role="alert"></p>
                      <button className="btn pill-danger" type="submit">
                        Отклонить
                      </button>
                    </form>
                    <form className="rv-form" id="f-rework" data-form="rework" hidden noValidate>
                      <p className="lbl">Что поправить — по полям</p>
                      <div className="notes">
                        {fieldsFor.map((f, index) => (
                          <div key={index} className="note-row">
                            <label className="lbl" htmlFor={`n-${f}`}>
                              {adm.reviewFields[f] ?? f}
                            </label>
                            <input
                              className="inp"
                              id={`n-${f}`}
                              name={f}
                              maxLength={300}
                              data-input={`notes.${f}`}
                            />
                            <p className="ferr" data-err={`notes.${f}`}></p>
                          </div>
                        ))}
                      </div>
                      <p className="ferr" data-err="notes" role="alert"></p>
                      <button className="btn pill-dark" type="submit">
                        Вернуть на доработку
                      </button>
                    </form>
                  </section>
                )}
                {kind === 'category' && it.category && it.inQueue && (
                  <section className="rv-box">
                    <h2>Решение</h2>
                    <form
                      className="rv-form"
                      data-act={`POST /api/admin/categories/${it.category.id}/decision`}
                      data-done="/admin/queue"
                      noValidate
                    >
                      <button className="btn pill-emerald" type="submit" name="action" value="approve">
                        Одобрить в общие
                      </button>
                      <p className="lbl" style={{ marginTop: 8 }}>
                        Объединить с общей
                      </p>
                      <div className="tpls">
                        {(it.targets ?? []).map((t, index) => (
                          <button
                            key={index}
                            type="submit"
                            className="chip"
                            name="into"
                            value={t.slug}
                            data-act={`POST /api/admin/categories/${it.category!.id}/decision`}
                          >
                            {t.title}
                          </button>
                        ))}
                      </div>
                      <input type="hidden" name="action" defaultValue="merge" />
                      <label className="lbl" htmlFor="cat-r">
                        Или отклонить — причина
                      </label>
                      <input className="inp" id="cat-r" name="reason" maxLength={500} data-input="reason" />
                      <p className="ferr" data-err="reason"></p>
                      <button className="btn pill-danger-ol" type="submit" name="action" value="reject">
                        Отклонить
                      </button>
                    </form>
                  </section>
                )}
                {kind === 'format' && it.format && it.inQueue && (
                  <section className="rv-box">
                    <h2>Решение</h2>
                    <form
                      className="rv-form"
                      data-act="POST /api/admin/formats/decision"
                      data-done="/admin/queue"
                      noValidate
                    >
                      <input type="hidden" name="norm" defaultValue={it.format.norm} />
                      <input type="hidden" name="action" defaultValue="merge" />
                      <button className="btn pill-emerald" type="submit" name="action" value="approve">
                        Одобрить в общие
                      </button>
                      <p className="lbl" style={{ marginTop: 8 }}>
                        Объединить с форматом
                      </p>
                      <div className="tpls">
                        {(it.formats ?? []).map((f, index) => (
                          <button key={index} type="submit" className="chip" name="into" value={f}>
                            {f}
                          </button>
                        ))}
                      </div>
                      <button
                        className="btn pill-danger-ol"
                        type="submit"
                        name="action"
                        value="reject"
                        data-ask="Отклонить формат?|Его больше нельзя будет выбрать.|Отклонить"
                      >
                        Отклонить
                      </button>
                    </form>
                  </section>
                )}
                {it.owner && (
                  <section className="rv-box">
                    <h2>{kind.startsWith('card') ? 'Автор' : 'Бизнес'}</h2>
                    <dl className="rv-facts">
                      <div>
                        <dt>Кто</dt>
                        <dd>
                          <a href={`/admin/users/${it.owner.id}`}>
                            {it.owner.businessName ||
                              it.owner.creatorName ||
                              it.owner.name ||
                              `id ${it.owner.id}`}
                          </a>
                        </dd>
                      </div>
                      <div>
                        <dt>Почта</dt>
                        <dd>{it.owner.email || '—'}</dd>
                      </div>
                      <div>
                        <dt>С нами с</dt>
                        <dd>{when(it.owner.createdAt)}</dd>
                      </div>
                      {it.owner.role && (
                        <div>
                          <dt>Роль</dt>
                          <dd>{ROLE_TITLE[it.owner.role]}</dd>
                        </div>
                      )}
                      {it.owner.blocked && (
                        <div>
                          <dt>Заблокирован</dt>
                          <dd>{it.owner.blockedReason}</dd>
                        </div>
                      )}
                    </dl>
                  </section>
                )}
                {it.decisions.length > 0 && (
                  <section className="rv-box">
                    <h2>Прошлые решения</h2>
                    <ul className="rv-hist">
                      {it.decisions.slice(0, 8).map((d, index) => (
                        <li key={index}>
                          <span>
                            <b>{ACTION_TITLE[d.action]}</b> · {KIND_TITLE[d.type]} #{d.itemId}
                          </span>
                          {d.reason && <span className="muted">{d.reason}</span>}
                          <span className="muted">
                            {when(d.createdAt)}
                            {d.moderator ? ` · ${d.moderator}` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {it.complaints.length > 0 && (
                  <section className="rv-box">
                    <h2>Жалобы на владельца: {it.complaints.length}</h2>
                    <ul className="rv-hist">
                      {it.complaints.slice(0, 8).map((c, index) => (
                        <li key={index}>
                          <span>
                            <b>{COMPLAINT_REASON[c.reason] ?? c.reason}</b> ·{' '}
                            {c.status === 'open'
                              ? 'открыта'
                              : c.status === 'dismissed'
                                ? 'не подтвердилась'
                                : 'решена'}
                          </span>
                          {c.comment && <span className="muted">{c.comment}</span>}
                          <span className="muted">{when(c.createdAt)}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {it.history.length > 0 && (
                  <section className="rv-box">
                    <h2>История статусов</h2>
                    <ul className="rv-hist">
                      {it.history
                        .slice(-10)
                        .reverse()
                        .map((h, index) => (
                          <li key={index}>
                            <span>
                              {statusOf(h.from)} → <b>{statusOf(h.to)}</b>
                              {h.from.startsWith('revision:') ? ' (правка)' : ''}
                            </span>
                            {h.reason && <span className="muted">{h.reason}</span>}
                            <span className="muted">
                              {when(h.at)}
                              {h.auto ? ' · автоматически' : ''}
                            </span>
                          </li>
                        ))}
                    </ul>
                  </section>
                )}
              </aside>
            </div>
          </>
        )}
      </div>
    </Admin>
  );
}
