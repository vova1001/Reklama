import AccountDropdown from './AccountDropdown';
import Icon from '../../shared/ui/Icon';
import Avatar from '../../shared/ui/Avatar';
import type { Me } from '../../lib/auth';
// Аватар с меню: имя и почта, Профиль, Моя страница (бизнеса или автора — по режиму), Настройки, Выйти. up — меню открывается вверх (в левой колонке).

interface Props {
  me: Me;
  id: string;
  up?: boolean;
}
export default function AccountMenu(props: Props & { children?: React.ReactNode }) {
  const { me, id, up = false } = props;
  const u = me.user;

  return (
    <AccountDropdown
      id={id}
      up={up}
      trigger={
        <>
          <Avatar user={u} size={32} />
          <span className="acc-name">{u.name || 'Профиль'}</span>
        </>
      }
      logoutIcon={<Icon name="log-out" size={20} />}
    >
      <div className="mm-head" role="none">
        <p className="mm-name">{u.name || 'Без имени'}</p>
        <p className="mm-mail">{u.email ?? 'Почта не указана'}</p>
      </div>
      <a className="mm-it" role="menuitem" href="/app/profile" tabIndex={-1}>
        <Icon name="user-round" size={20} />
        Профиль
      </a>
      <a className="mm-it" role="menuitem" href="/app/page" tabIndex={-1} data-my-page-link>
        <Icon name={u.mode === 'creator' ? 'id-card' : 'store'} size={20} />
        Моя страница
      </a>
      <a className="mm-it" role="menuitem" href="/app/settings" tabIndex={-1}>
        <Icon name="settings-2" size={20} />
        Настройки
      </a>
      {u.staffRole && (
        <a className="mm-it" role="menuitem" href="/admin" tabIndex={-1} data-admin-link>
          <Icon name="shield-check" size={20} />
          Админка
        </a>
      )}
      <hr className="mm-sep" />
    </AccountDropdown>
  );
}
