import App from '../../../../features/workspace/App';
import Icon from '../../../../shared/ui/Icon';
import CreatorPage from '../../../../features/listings/CreatorPage';
import Complain from '../../../../features/workspace/Complain';
import { fetchPublicCard } from '../../../../lib/auth';
import { requireUser, visitorRequest } from '../../../../server/session';
import { notFound } from 'next/navigation';
export const metadata = { title: 'Автор — Охват', robots: { index: false } };
export default async function WorkspacePage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  const request = await visitorRequest();

  // Страница автора из ленты бизнеса: анкета целиком и «Предложить задание» (пока без сделок — сообщение).

  const id = Number((await params).id);
  const card = Number.isSafeInteger(id) && id > 0 ? await fetchPublicCard(request, id) : null;
  if (!card) notFound();

  return (
    <>
      <App title={card?.name || 'Автор'} page="feed">
        <a className="btn pill-text back-lnk" href="/app">
          <Icon name="arrow-left" size={18} />
          Лента
        </a>
        {!card ? (
          <div className="empty">
            <Icon name="inbox" size={32} />
            <h2>Анкета не найдена</h2>
            <p>Возможно, автор снял её с публикации.</p>
            <a className="btn pill-ghost" href="/app">
              В ленту
            </a>
          </div>
        ) : (
          <CreatorPage card={card} topics={card.topicTitles ?? []}>
            <div className="cta">
              <button
                className="btn pill-emerald"
                type="button"
                data-soon="Предложения появятся в ближайшем обновлении"
              >
                <Icon name="send" size={18} />
                Предложить задание
              </button>
            </div>
            {card.id !== me.user.id && <Complain subject="creator_card" id={card.id} />}
          </CreatorPage>
        )}
      </App>
    </>
  );
}
