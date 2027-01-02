// Аватар: фото из Telegram/Google или первая буква имени на изумрудном тинте.
import type { User } from '../../lib/auth';
import { initial } from '../../lib/auth';
interface Props {
  user: User;
  size?: number;
}
export default function Avatar(props: Props) {
  const { user, size = 40 } = props;
  return (
    <>
      <span className="ava" style={{ '--s': size + 'px' } as React.CSSProperties} aria-hidden="true">
        {user.avatarUrl ? (
          <img
            src={user.avatarUrl}
            alt=""
            width={size}
            height={size}
            referrerPolicy="no-referrer"
            loading="lazy"
            decoding="async"
          />
        ) : (
          initial(user)
        )}
      </span>
    </>
  );
}
