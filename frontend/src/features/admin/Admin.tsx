import Icon from '../../shared/ui/Icon';
import Mark from '../../shared/ui/Mark';
import Overlays from '../../shared/ui/Overlays';
import PageActivity from '../../shared/PageActivity';
import AdminBehavior from './AdminBehavior';
import { can, ROLE_TITLE } from '../../lib/admin';
import { requireStaff } from '../../server/session';
import '../../styles/auth.css';
import '../../styles/app.css';
import '../../styles/admin.css';
type AdminPage = 'dashboard' | 'queue' | 'complaints' | 'users' | 'audit' | 'settings' | '2fa';
const nav: { id: AdminPage; title: string; icon: string; href: string; perm: string }[] = [
  { id: 'dashboard', title: 'Сводка', icon: 'gauge', href: '/admin', perm: 'dashboard' },
  { id: 'queue', title: 'Проверка', icon: 'list-checks', href: '/admin/queue', perm: 'review' },
  { id: 'complaints', title: 'Жалобы', icon: 'flag', href: '/admin/complaints', perm: 'complaints' },
  { id: 'users', title: 'Пользователи', icon: 'users', href: '/admin/users', perm: 'users.view' },
  { id: 'audit', title: 'Журнал', icon: 'scroll-text', href: '/admin/audit', perm: 'audit.view' },
  { id: 'settings', title: 'Настройки', icon: 'settings-2', href: '/admin/settings', perm: 'settings' },
];

export default async function Admin({ page, children }: { page: AdminPage; children: React.ReactNode }) {
  const bare = page === '2fa';
  const { me, adm } = await requireStaff(bare ? null : nav.find((n) => n.id === page)!.perm);
  const items = bare ? [] : nav.filter((n) => can(adm, n.perm));
  return (
    <div className="app-body">
      <div className="app adm" data-app data-admin data-role={adm.role} data-undo={adm.undoSeconds}>
        <a className="skip" href="#main">
          К содержимому
        </a>
        <aside className="rail" aria-label="Разделы админки">
          <a className="rail-logo" href="/admin" aria-label="Админка — сводка">
            <Mark size={30} />
            <b>Охват</b>
          </a>
          <nav className="rail-nav" aria-label="Разделы">
            {items.map((n) => (
              <a
                className="nv"
                key={n.id}
                href={n.href}
                aria-current={page === n.id ? 'page' : undefined}
                data-tip={n.title}
              >
                <Icon name={n.icon} size={24} />
                <span>{n.title}</span>
              </a>
            ))}
          </nav>
          <div className="adm-who">
            <p className="adm-role">
              <Icon name="shield-check" size={18} />
              <span>{ROLE_TITLE[adm.role]}</span>
            </p>
            <p className="adm-mail">{me.user.email ?? me.user.name}</p>
            <a className="nv" href="/app" data-tip="В приложение">
              <Icon name="arrow-left" size={24} />
              <span>В приложение</span>
            </a>
          </div>
        </aside>
        {!bare && (
          <nav className="adm-tabs" aria-label="Разделы админки">
            {items.map((n) => (
              <a key={n.id} href={n.href} aria-current={page === n.id ? 'page' : undefined}>
                <Icon name={n.icon} size={18} />
                {n.title}
              </a>
            ))}
            <a href="/app">
              <Icon name="arrow-left" size={18} />
              Приложение
            </a>
          </nav>
        )}
        <main id="main" className="col is-adm" tabIndex={-1}>
          {children}
        </main>
        <Overlays />
      </div>

      <AdminBehavior />
      {me.activityEnabled === true && <PageActivity userId={me.user.id} />}
    </div>
  );
}
