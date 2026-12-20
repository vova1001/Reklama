import App from '../../../features/workspace/App';
import Editor from '../../../features/workspace/Editor';
import Icon from '../../../shared/ui/Icon';
import CardForm from '../../../features/editor/CardForm';
import CreatorPage from '../../../features/listings/CreatorPage';
import ReviewNote from '../../../features/workspace/ReviewNote';
import { STATUS } from '../../../content/app';
import { fetchCard, fetchCategories, fetchProfiles } from '../../../lib/auth';
import { requireUser, visitorRequest } from '../../../server/session';
import { redirect } from 'next/navigation';
import { toSearchParams, type Query } from '../../../server/query';
export const metadata = { title: 'Анкета — Охват', robots: { index: false } };
export default async function WorkspacePage({ searchParams }: { searchParams: Promise<Query> }) {
  const me = await requireUser();
  const request = await visitorRequest();
  const query = toSearchParams(await searchParams);
  // Анкета автора: черновик, отклонённая и «на доработке» — редактор на весь экран; на проверке и опубликованная —
  // как увидит бизнес. Опубликованную меняют без снятия: «Изменить» (?edit=1) — правка, бизнес видит прежнюю,
  // пока правку не одобрят; «Снять с публикации» — в черновик.

  if (me.user.mode !== 'creator') redirect('/app');
  const card = await fetchCard(request);
  if (card === undefined) throw new Error('API недоступно');
  const rev = card?.revision ?? null;
  const revEditable = !rev || rev.status !== 'pending_review';
  const editRevision = !!card && card.status === 'published' && query.get('edit') === '1' && revEditable;
  const editable =
    !card ||
    card.status === 'draft' ||
    card.status === 'rejected' ||
    card.status === 'changes_requested' ||
    editRevision;
  const [categories, { creator }] = await Promise.all([fetchCategories(request), fetchProfiles(request)]);
  const titleOf = (slug: string) =>
    [...categories.common, ...categories.own].find((c) => c.slug === slug)?.title ?? slug;
  const sent = query.get('sent') === '1';
  const c = card!;
  const formCard =
    editRevision && rev
      ? {
          ...rev.card,
          id: c.id,
          status: c.status,
          reviewNotes: c.reviewNotes,
          platforms: c.platforms,
          updatedAt: c.updatedAt,
        }
      : card;

  return (
    <>
      {editable ? (
        <Editor title="Анкета" page="create" only="creator">
          <CardForm
            card={formCard}
            profile={creator}
            user={me.user}
            categories={categories}
            revision={editRevision ? rev : null}
          />
        </Editor>
      ) : (
        <App title="Анкета" page="create" only="creator">
          <div data-view-card>
            <div className="head">
              <h1>Анкета</h1>
              <span className="st" data-s={c.status} data-status-label>
                {STATUS[c.status]}
              </span>
            </div>
            {c.status === 'pending_review' && (
              <p className="banner" role="status">
                {sent ? 'Отправлено. ' : ''}Проверим и покажем бизнесу — обычно в течение дня.
              </p>
            )}
            {c.status === 'published' && sent && !rev && (
              <p className="banner is-ok" role="status">
                <Icon name="check" size={20} />
                Опубликовано — бизнес уже видит анкету в ленте.
              </p>
            )}
            {rev?.status === 'pending_review' && (
              <p className="banner" role="status" data-revision="pending">
                <Icon name="clock" size={20} />
                {sent ? 'Изменения отправлены. ' : ''}Изменения на проверке — пока бизнес видит прежнюю
                версию.
              </p>
            )}
            {rev?.status === 'draft' && (
              <p className="banner" role="status" data-revision="draft">
                <Icon name="pencil" size={20} />
                Есть неотправленные изменения.
              </p>
            )}
            {rev && (
              <ReviewNote status={rev.status} reason={rev.rejectReason} notes={c.reviewNotes} revision />
            )}
            <CreatorPage card={c} topics={c.topics.map(titleOf)} />
            <div className="ed-bar is-plain">
              {c.status === 'published' ? (
                <>
                  {revEditable && (
                    <a className="btn pill-dark" href="/app/card?edit=1" data-edit>
                      <Icon name="pencil" size={18} />
                      {rev ? 'Продолжить правку' : 'Изменить'}
                    </a>
                  )}
                  {rev && (
                    <button className="btn pill-ghost" type="button" data-discard-card>
                      <Icon name="undo-2" size={18} />
                      Отменить изменения
                    </button>
                  )}
                  <button className="btn pill-text" type="button" data-withdraw-card data-published="1">
                    Снять с публикации
                  </button>
                </>
              ) : (
                <>
                  <p className="ed-state">Нужно поправить?</p>
                  <button className="btn pill-ghost" type="button" data-withdraw-card>
                    <Icon name="undo-2" size={18} />В черновик
                  </button>
                </>
              )}
            </div>
          </div>
        </App>
      )}
    </>
  );
}
