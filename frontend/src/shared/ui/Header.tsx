import { currentUser } from '../../server/session';
import Logo from './Logo';
import Icon from './Icon';
import Avatar from './Avatar';
import { NAV } from '../../content/home';
import { shortName } from '../../lib/auth';
export default async function Header() {
  const me = await currentUser();
  return (
    <>
      <header className="bar" data-bar>
        <div className="shell">
          <Logo />
          <ul>
            {NAV.map((n) => (
              <li key={n.href}>
                <a className="lnk" href={n.href}>
                  {n.title}
                </a>
              </li>
            ))}
          </ul>
          <div className="r">
            {me ? (
              <a
                className="me-link"
                href="/app"
                aria-label={`Приложение: ${me.user.name || 'профиль'}`}
                data-me
              >
                <Avatar user={me.user} size={36} />
                <span className="nm">{shortName(me.user)}</span>
              </a>
            ) : (
              <a className="login lnk" href="/login">
                Войти
              </a>
            )}
            <a className="btn b-l" href="/tasks/new">
              Разместить задание
            </a>
            <button
              className="burger ring"
              type="button"
              aria-label="Меню"
              aria-expanded="false"
              aria-controls="menu"
              disabled
              data-burger
            >
              <Icon name="menu" size={22} className="ic-menu" />
              <Icon name="x" size={22} className="ic-x" />
            </button>
          </div>
        </div>
      </header>
      <nav className="menu" id="menu" aria-label="Меню" data-menu>
        <div className="w">
          <ul>
            {NAV.map((n) => (
              <li key={n.href}>
                <a href={n.href}>{n.title}</a>
              </li>
            ))}
            <li>{me ? <a href="/app">Приложение</a> : <a href="/login">Войти</a>}</li>
          </ul>
          <div className="cta">
            <a className="btn b-l" href="/tasks/new">
              Разместить задание
            </a>
            <a className="btn b-ol" href="/tasks">
              Найти заказы
            </a>
          </div>
        </div>
      </nav>
    </>
  );
}
