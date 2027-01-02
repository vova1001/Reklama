import { publicMetadata } from '../../server/metadata';
import { cache } from 'react';
import { notFound, permanentRedirect } from 'next/navigation';
import { fetchPublicPage, type PageKind } from '../../lib/auth';
import { currentUser, visitorRequest } from '../../server/session';
import Mark from '../../shared/ui/Mark';
import App from '../workspace/App';
import Complain from '../workspace/Complain';
import WorkspaceBehavior from '../workspace/WorkspaceBehavior';
import PageView from './PageView';

const load = cache(async (kind: PageKind, slug: string) => {
  if (!/^[a-z0-9_-]+$/i.test(slug)) notFound();
  const result = await fetchPublicPage(await visitorRequest(), kind, slug.toLowerCase());
  if (result.status === 503) throw new Error('API недоступно');
  const data = result.data;
  if (data?.movedTo && /^[a-z0-9_-]+$/i.test(data.movedTo))
    permanentRedirect((kind === 'business' ? '/b/' : '/c/') + data.movedTo);
  if (!data?.page) notFound();
  return { ...data, page: data.page };
});

export async function profileMetadata(kind: PageKind, slug: string) {
  const { page } = await load(kind, slug);
  const about = page.blocks.find((b) => b.type === 'about')?.text;
  return publicMetadata(
    (kind === 'business' ? '/b/' : '/c/') + page.slug,
    page.title + ' — Охват',
    (about || [page.title, page.city].filter(Boolean).join(', ')).slice(0, 160),
  );
}
export default async function PublicProfile({ kind, slug }: { kind: PageKind; slug: string }) {
  const [data, me] = await Promise.all([load(kind, slug), currentUser()]);
  const { page, tasks, platforms, card } = data;
  const content = (
    <PageView page={page} tasks={tasks} platforms={platforms} card={card}>
      {me && me.user.id !== page.userId && <Complain subject="user" id={page.userId} />}
    </PageView>
  );
  if (me)
    return (
      <App title={page.title} page="feed" wide="editor">
        {content}
      </App>
    );
  return (
    <div className="app-body">
      <div className="app is-guest">
        <header className="pg-bar">
          <a className="rail-logo" href="/" aria-label="Охват — на главную">
            <Mark size={30} />
            <b>Охват</b>
          </a>
          <a className="btn pill-dark" href="/login">
            Войти
          </a>
        </header>
        <main id="main" className="col is-ed">
          {content}
        </main>
        <WorkspaceBehavior />
      </div>
    </div>
  );
}
