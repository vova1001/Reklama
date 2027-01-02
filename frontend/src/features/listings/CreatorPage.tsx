import Icon from '../../shared/ui/Icon';
import TaskBody from '../../features/listings/TaskBody';
import { PLATFORM_TITLE } from '../../content/app';
import { socialFacts } from '../../lib/format';
import type { Card } from '../../lib/auth';
import { webLink } from '../../lib/web-link';
// Анкета автора целиком: фото, имя, город, темы, подтверждённые соцсети (цифры — от площадки, дата обновления),
// блоки, работы. Слот — действие внизу.

interface Props {
  card: Card;
  topics: string[];
}
export default function CreatorPage(props: Props & { children?: React.ReactNode }) {
  const { card: c, topics } = props;

  return (
    <article className="page" data-card-page={c.id} data-lb-group>
      <div className="pv-who">
        {c.avatar ? (
          <img className="pv-ava page-ava" src={c.avatar.src} alt="" width="96" height="96" />
        ) : (
          <span className="pv-ava page-ava"></span>
        )}
        <div>
          <h1 className="page-t">{c.name}</h1>
          <p className="page-meta">
            {c.city}
            {c.pageSlug && (
              <>
                {c.city && ' · '}
                <a className="brand-lnk" href={`/c/${c.pageSlug}`} data-profile-link>
                  Профиль автора
                </a>
              </>
            )}
          </p>
        </div>
      </div>
      {topics.length > 0 && (
        <div className="chips pv-tags">
          {topics.map((t, index) => (
            <span key={index} className="chip is-static">
              {t}
            </span>
          ))}
        </div>
      )}
      <ul className="rows">
        {c.platforms.map((p, index) => (
          <li key={index} data-platform={p.kind}>
            <Icon name="badge-check" size={20} className="ic-ok" />
            <div>
              <p className="row-t">
                {PLATFORM_TITLE[p.kind] ?? p.kind} ·{' '}
                {p.url ? (
                  <a href={webLink(p.url)} target="_blank" rel="noopener nofollow ugc">
                    {p.title || `@${p.handle}`}
                  </a>
                ) : (
                  p.title
                )}
              </p>
              <p className="row-s">
                <span className="soc-badge">Подтверждено</span> {socialFacts(p)}
              </p>
            </div>
            <span className="row-v">
              {p.followersHidden ? 'скрыто' : `${p.followers.toLocaleString('ru-RU')}`}
            </span>
          </li>
        ))}
      </ul>
      <TaskBody blocks={c.blocks} photos={c.works} />
      {props.children}
    </article>
  );
}
