import { feedQuery } from '../../features/listings/feed-query';
import App from '../../features/workspace/App';
import Icon from '../../shared/ui/Icon';
import Nudge from '../../features/workspace/Nudge';
import FeedFilters from '../../features/listings/FeedFilters';
import TaskTile from '../../features/listings/TaskTile';
import CreatorTile from '../../features/listings/CreatorTile';
import { fetchCardFeed, fetchCategories, fetchFeed } from '../../lib/auth';
import { requireUser, visitorRequest } from '../../server/session';

import { toSearchParams, type Query } from '../../server/query';
export const metadata = { title: 'Лента — Охват', robots: { index: false } };
export default async function WorkspacePage({ searchParams }: { searchParams: Promise<Query> }) {
  const me = await requireUser();
  const request = await visitorRequest();
  const query = toSearchParams(await searchParams);
  // Лента — у всех. Автор — опубликованные задания, бизнес — опубликованные анкеты авторов. Сетка небольших карточек
  // (фото и название; при наведении — главное), по нажатию — страница целиком. Отбор сверху, новые — первыми,
  // следующие страницы — по курсору без перезагрузки. Без выдуманных данных: пусто — так и говорим.

  const isCreator = me.user.mode === 'creator';
  const q = feedQuery(query, isCreator ? 'tasks' : 'cards');
  const [feed, cards, categories] = await Promise.all([
    isCreator ? fetchFeed(request, q) : Promise.resolve(null),
    isCreator ? Promise.resolve(null) : fetchCardFeed(request, q),
    fetchCategories(request),
  ]);
  const page = isCreator ? feed : cards;
  const count = isCreator ? (feed?.tasks.length ?? 0) : (cards?.cards.length ?? 0);
  const filtered = !!(q.category.length || q.city || q.format.length);

  return (
    <>
      <App title="Лента" page="feed" wide="grid">
        <Nudge me={me} />
        <section aria-labelledby="feed-t" className="feed">
          <div className="head">
            <h1 id="feed-t">{isCreator ? 'Задания' : 'Авторы'}</h1>
            {!isCreator && (
              <a className="btn pill-emerald" href="/app/tasks/new" data-create-task>
                Создать задание
              </a>
            )}
          </div>
          <FeedFilters
            kind={isCreator ? 'tasks' : 'cards'}
            categories={categories.common}
            category={q.category}
            city={q.city}
            format={q.format}
          />

          {!page ? (
            <div className="empty">
              <Icon name="circle-alert" size={32} />
              <h2>Лента не загрузилась</h2>
              <p>Обновите страницу через минуту.</p>
            </div>
          ) : count === 0 ? (
            filtered ? (
              <div className="empty" data-empty>
                <Icon name="search" size={32} />
                <h2>Ничего не нашлось</h2>
                <p>Попробуйте другой город или сферу.</p>
                <a className="btn pill-ghost" href="/app">
                  Сбросить отбор
                </a>
              </div>
            ) : isCreator ? (
              <div className="empty" data-empty>
                <Icon name="inbox" size={32} />
                <h2>Заданий пока нет</h2>
                <p>Появятся, как только бизнес их опубликует.</p>
                <a className="btn pill-dark" href="/app/card">
                  <Icon name="id-card" size={20} />
                  Заполнить анкету
                </a>
              </div>
            ) : (
              <div className="empty" data-empty>
                <Icon name="users" size={32} />
                <h2>Анкет пока нет</h2>
                <p>Авторы появятся здесь, как только опубликуют анкеты.</p>
              </div>
            )
          ) : (
            <>
              <ul className="tiles" data-tiles={isCreator ? 'tasks' : 'cards'}>
                {isCreator
                  ? feed!.tasks.map((t) => <TaskTile key={t.id} task={t} />)
                  : cards!.cards.map((c) => <CreatorTile key={c.id} card={c} />)}
              </ul>
              <div className="more" hidden={!page.next}>
                <button className="btn pill-ghost" type="button" data-more={page.next ?? ''}>
                  Показать ещё
                </button>
              </div>
            </>
          )}
        </section>
      </App>
    </>
  );
}
