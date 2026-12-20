import TaskTile from '../../../features/listings/TaskTile';
import CreatorTile from '../../../features/listings/CreatorTile';
import { fetchCardFeed, fetchFeed } from '../../../lib/auth';
import { currentUser } from '../../../server/session';
import { feedQuery } from '../../../features/listings/feed-query';
export async function GET(request: Request) {
  const me = await currentUser();
  const query = new URL(request.url).searchParams;
  // Следующая страница ленты — только разметка карточек (без оболочки) для догрузки в scripts/feed.ts.
  // kind=tasks | cards, курсор и отбор — как у ленты.

  if (!me) return new Response(null, { status: 401 });
  const kind = query.get('kind') === 'cards' ? 'cards' : 'tasks';
  const q = { ...feedQuery(query, kind), cursor: query.get('cursor') ?? '' };
  const feed = kind === 'tasks' ? await fetchFeed(request, q) : null;
  const cards = kind === 'cards' ? await fetchCardFeed(request, q) : null;
  if (!feed && !cards) return new Response(null, { status: 502 });

  const next = (feed ?? cards)!.next ?? '';

  const { renderToStaticMarkup } = await import('react-dom/server');
  return new Response(
    renderToStaticMarkup(
      <ul data-page data-next={next}>
        {feed
          ? feed.tasks.map((t) => <TaskTile key={t.id} task={t} />)
          : cards!.cards.map((c) => <CreatorTile key={c.id} card={c} />)}
      </ul>,
    ),
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' } },
  );
}
