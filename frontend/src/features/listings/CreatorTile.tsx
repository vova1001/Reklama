import Icon from '../../shared/ui/Icon';
import { PLATFORM_TITLE } from '../../content/app';
import { num } from '../../lib/format';
import type { Card } from '../../lib/auth';
// Анкета автора в ленте бизнеса — карточка: фото и имя (+ город · тема). При наведении — «полотно»: подписчики,
// площадки, темы, цена из анкеты. На телефоне главное — строкой под фото.

interface Props {
  card: Card;
}
export default function CreatorTile(props: Props & { children?: React.ReactNode }) {
  const { card: c } = props;
  const photo = c.avatar ?? c.works[0] ?? null;
  const followers = c.platforms.reduce((s, p) => s + p.followers, 0);
  const where = [...new Set(c.platforms.map((p) => PLATFORM_TITLE[p.kind] ?? p.kind))].slice(0, 3).join(', ');
  const topics = (c.topicTitles ?? []).slice(0, 3).join(', ');
  const price = c.blocks.find((b) => b.kind === 'list' && b.items.length)?.items[0] ?? '';
  const brief = [followers ? `${num(followers)} подписч.` : '', where].filter(Boolean).join(' · ');

  return (
    <>
      <li className="tile" data-tile={c.id}>
        <a className="tile-a" href={`/app/creator/${c.id}`}>
          <div className="tile-ph">
            {photo ? (
              <img
                src={photo.thumb}
                srcSet={`${photo.thumb} 320w, ${photo.src} 800w`}
                sizes="(min-width: 1200px) 320px, (min-width: 768px) 30vw, 50vw"
                alt=""
                loading="lazy"
                decoding="async"
                width="320"
                height="240"
              />
            ) : (
              <span className="tile-none tile-init">{c.name.slice(0, 1).toUpperCase()}</span>
            )}
            <ul className="tile-sheet" data-sheet>
              {followers > 0 && (
                <li>
                  <Icon name="users" size={16} />
                  <b>{num(followers)}</b>&nbsp;подписч.
                </li>
              )}
              {where && (
                <li>
                  <Icon name="badge-check" size={16} />
                  {where} · подтверждено
                </li>
              )}
              {topics && (
                <li>
                  <Icon name="tag" size={16} />
                  {topics}
                </li>
              )}
              {price && (
                <li>
                  <Icon name="wallet" size={16} />
                  {price}
                </li>
              )}
            </ul>
          </div>
          <p className="tile-t">{c.name}</p>
          <p className="tile-m">{[c.city, c.topicTitles?.[0]].filter(Boolean).join(' · ')}</p>
          {brief && (
            <p className="tile-brief">
              {brief}
              {c.platforms.length > 0 && (
                <span className="tile-ok" aria-label="Подтверждено площадкой">
                  <Icon name="badge-check" size={14} />
                </span>
              )}
            </p>
          )}
        </a>
        {c.pageSlug && (
          <a className="tile-who" href={`/c/${c.pageSlug}`} data-profile-link>
            <Icon name="user-round" size={14} />
            Профиль автора
          </a>
        )}
      </li>
    </>
  );
}
