import Mark from '../../shared/ui/Mark';
import Nav from '../../features/workspace/Nav';
import ModeSwitch from '../../features/workspace/ModeSwitch';
import AccountMenu from '../../features/workspace/AccountMenu';
import Bell from '../../features/workspace/Bell';
import BottomNav from '../../features/workspace/BottomNav';
import Overlays from '../../shared/ui/Overlays';
import PageActivity from '../../shared/PageActivity';
import type { Page } from '../../content/app';
import type { Mode } from '../../lib/auth';
import '../../styles/auth.css';
import '../../styles/app.css';
import { requireUser } from '../../server/session';
import WorkspaceBehavior from './WorkspaceBehavior';
// Приложение после входа. Всё служебное — слева: знак, навигация, режим «Бизнес / Автор», аватар с меню.
// Справа — только содержимое одной колонкой (~600px). Телефон: сверху знак, режим и аватар; внизу — навигация.
// Режим переключается без перезагрузки: элементы с data-for-mode видны по data-mode корня (scripts/app.ts).

// only — страница одного режима (редактор задания — бизнес, анкета — автор): при смене режима — в ленту
interface Props {
  title: string;
  page: Page;
  wide?: boolean | 'grid' | 'editor';
  only?: Mode;
}
export default async function App(props: Props & { children?: React.ReactNode }) {
  const { page, wide = false, only } = props;
  const me = await requireUser();

  return (
    <>
      <div className="app-body">
        <div
          className="app"
          data-app
          data-mode={me.user.mode}
          data-page={page}
          data-page-mode={only}
          data-business-filled={String(me.profiles.business)}
          data-creator-filled={String(me.profiles.creator)}
        >
          <a className="skip" href="#main">
            К содержимому
          </a>

          <aside className="rail" aria-label="Навигация">
            <a className="rail-logo" href="/app" aria-label="Охват — лента">
              <Mark size={30} />
              <b>Охват</b>
            </a>
            <nav className="rail-nav" aria-label="Разделы">
              <Nav page={page} variant="rail" />
            </nav>
            <ModeSwitch mode={me.user.mode} id="mode-rail" className="rail-mode" />
            <AccountMenu me={me} id="menu-rail" up />
          </aside>

          <header className="mbar">
            <a className="rail-logo" href="/app" aria-label="Охват — лента">
              <Mark size={30} />
            </a>
            <ModeSwitch mode={me.user.mode} id="mode-bar" />
            <Bell />
            <AccountMenu me={me} id="menu-bar" />
          </header>

          <main
            id="main"
            className={`col ${wide === 'grid' ? 'is-grid' : wide === 'editor' ? 'is-ed' : wide ? 'is-wide' : ''}`}
            tabIndex={-1}
          >
            {props.children}
          </main>

          <BottomNav page={page} />

          <Overlays />
        </div>
        <WorkspaceBehavior />
        {me.activityEnabled === true && <PageActivity userId={me.user.id} />}
      </div>
    </>
  );
}
