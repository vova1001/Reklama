import App from '../../../features/workspace/App';
import Editor from '../../../features/workspace/Editor';
import Icon from '../../../shared/ui/Icon';
import PageForm from '../../../features/editor/PageForm';
import PageView from '../../../features/listings/PageView';
import ReviewNote from '../../../features/workspace/ReviewNote';
import { PAGE_PATH, PAGE_TITLE, STATUS } from '../../../content/app';
import { fetchCategories, fetchMyPage, fetchProfiles, type PageKind } from '../../../lib/auth';
import { requireUser, visitorRequest } from '../../../server/session';

import { toSearchParams, type Query } from '../../../server/query';
export const metadata = { title: 'Моя страница — Охват', robots: { index: false } };
export default async function WorkspacePage({ searchParams }: { searchParams: Promise<Query> }) {
  const me = await requireUser();
  const request = await visitorRequest();
  const query = toSearchParams(await searchParams);
  // Своя страница бизнеса (?kind=business) или профиль автора (?kind=creator; по умолчанию — по режиму). Черновик,
  // отклонённая и «на доработке» — редактор на весь экран; на проверке и опубликованная — как увидят все, с действиями:
  // «Изменить» (?edit=1 — правка, все видят прежнюю, пока правку не одобрят), «Открыть страницу», «Снять с публикации».

  const q = query.get('kind');
  const kind: PageKind = q === 'business' || q === 'creator' ? q : me.user.mode;
  const [profiles, categories] = await Promise.all([fetchProfiles(request), fetchCategories(request)]);
  const profile = kind === 'creator' ? profiles.creator : profiles.business;
  const r = await fetchMyPage(request, kind, profile?.name ?? '');
  if (r === undefined) throw new Error('API недоступно');
  const p = r.page;
  const rev = p?.revision ?? null;
  const revEditable = !rev || rev.status !== 'pending_review';
  const editRevision = !!p && p.status === 'published' && query.get('edit') === '1' && revEditable;
  const editable =
    !p || p.status === 'draft' || p.status === 'rejected' || p.status === 'changes_requested' || editRevision;
  const formPage =
    editRevision && rev
      ? {
          ...rev.page,
          id: p!.id,
          status: p!.status,
          slug: p!.slug,
          reviewNotes: p!.reviewNotes,
          updatedAt: p!.updatedAt,
        }
      : p;
  const sent = query.get('sent') === '1';
  const title = PAGE_TITLE[kind];
  const href = p ? `${PAGE_PATH[kind]}${p.slug}` : '';
  const titleOf = (slug: string) =>
    [...categories.common, ...categories.own].find((c) => c.slug === slug)?.title ?? slug;
  const view = p
    ? {
        ...p,
        sphereTitles: p.spheres.map(titleOf),
        blocks: p.blocks.map((b) => (b.type === 'topics' ? { ...b, itemTitles: b.items.map(titleOf) } : b)),
      }
    : null;

  return (
    <>
      {editable ? (
        <Editor title={title} page="profile" only={kind}>
          <PageForm
            kind={kind}
            page={formPage}
            suggestedSlug={r.suggestedSlug ?? ''}
            profile={profile}
            user={me.user}
            categories={categories}
            revision={editRevision ? rev : null}
          />
        </Editor>
      ) : (
        <App title={title} page="profile" wide="editor">
          <div data-view-page={kind}>
            <div className="head">
              <h1>{title}</h1>
              <span className="st" data-s={p!.status}>
                {STATUS[p!.status]}
              </span>
            </div>
            {p!.status === 'pending_review' && (
              <p className="banner" role="status">
                {sent ? 'Отправлено. ' : ''}Проверим и опубликуем — обычно в течение дня.
              </p>
            )}
            {p!.status === 'published' && sent && !rev && (
              <p className="banner is-ok" role="status">
                <Icon name="check" size={20} />
                Опубликовано — страница открыта по ссылке.
              </p>
            )}
            {rev?.status === 'pending_review' && (
              <p className="banner" role="status" data-revision="pending">
                <Icon name="clock" size={20} />
                {sent ? 'Изменения отправлены. ' : ''}Изменения на проверке — пока все видят прежнюю версию.
              </p>
            )}
            {rev?.status === 'draft' && (
              <p className="banner" role="status" data-revision="draft">
                <Icon name="pencil" size={20} />
                Есть неотправленные изменения.
              </p>
            )}
            {rev && (
              <ReviewNote status={rev.status} reason={rev.rejectReason} notes={p!.reviewNotes} revision />
            )}
            <div className="ed-bar is-plain pg-act">
              {p!.status === 'published' ? (
                <>
                  <a className="btn pill-emerald" href={href} data-open-page>
                    <Icon name="arrow-up-right" size={18} />
                    Открыть страницу
                  </a>
                  {revEditable && (
                    <a className="btn pill-dark" href={`/app/page?kind=${kind}&edit=1`} data-edit>
                      <Icon name="pencil" size={18} />
                      {rev ? 'Продолжить правку' : 'Изменить'}
                    </a>
                  )}
                  {rev && (
                    <button className="btn pill-ghost" type="button" data-discard-page>
                      <Icon name="undo-2" size={18} />
                      Отменить изменения
                    </button>
                  )}
                  <button className="btn pill-text" type="button" data-withdraw-page data-published="1">
                    Снять с публикации
                  </button>
                </>
              ) : (
                <>
                  <p className="ed-state">Нужно поправить?</p>
                  <button className="btn pill-ghost" type="button" data-withdraw-page>
                    <Icon name="undo-2" size={18} />В черновик
                  </button>
                </>
              )}
            </div>
            <PageView page={view!} explain />
          </div>
        </App>
      )}
    </>
  );
}
