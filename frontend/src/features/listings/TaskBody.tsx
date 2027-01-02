import type { components } from '../../lib/api.gen';
import { webLink } from '../../lib/web-link';
// Содержимое задания или анкеты: блоки (абзацы, пункты, ссылки) и фото — так, как увидят другие. Фото открываются
// поверх страницы (scripts/lightbox.ts): листание, счётчик, миниатюры; без новых вкладок.

type Block = components['schemas']['Block'];
type Photo = components['schemas']['Photo'];
type TaskVideo = components['schemas']['TaskVideo'];
interface Props {
  blocks: Block[];
  photos?: Photo[];
  videos?: TaskVideo[];
}
export default function TaskBody(props: Props & { children?: React.ReactNode }) {
  const { blocks, photos = [], videos = [] } = props;

  return (
    <div className="body">
      {blocks
        .filter((b) => b.items.length)
        .map((b, index) => (
          <section key={index} className="body-b">
            {b.title && <h3>{b.title}</h3>}
            {b.kind === 'text' ? (
              b.items.map((p, index) => <p key={index}>{p}</p>)
            ) : (
              <ul className={`k-${b.kind}`}>
                {b.items.map((i, index) => (
                  <li key={index}>
                    {b.kind === 'links' ? (
                      <a href={webLink(i)} rel="nofollow noopener noreferrer ugc" target="_blank">
                        {i.replace(/^https:\/\//, '')}
                      </a>
                    ) : (
                      i
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      {videos.map((v, index) => (
        <video key={index} className="body-vd" src={v.src} controls preload="metadata" playsInline />
      ))}
      {photos.length > 0 && (
        <div className="body-ph">
          {photos.map((p, i) => (
            <button
              key={i}
              type="button"
              className="lb-t"
              data-lb
              data-src={p.src}
              data-large={p.large}
              data-thumb={p.thumb}
              aria-label={`Открыть фото ${i + 1} из ${photos.length}`}
            >
              <img
                src={p.thumb}
                srcSet={`${p.thumb} 320w, ${p.src} 800w`}
                sizes="200px"
                alt=""
                loading="lazy"
                decoding="async"
                width="320"
                height="320"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
