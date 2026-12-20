// Возможности для авторов: ровный список с разделителями (название + тариф справа) и превью выделенного профиля в каталоге.
import Icon from '../../shared/ui/Icon';
import Head from './Head';
import { AUT, CATALOG, TAGS } from '../../content/home';
export default function AutFeatures() {
  return (
    <>
      <div className="blk aut-feat">
        <Head level={3} title="Возможности для авторов" />
        <div className="af g12">
          <ul className="af-list">
            {AUT.features.map((f, i) => (
              <li key={i} data-reveal style={{ '--i': i } as React.CSSProperties}>
                <i className="ring">
                  <Icon name={f.icon} size={22} />
                </i>
                <h4>{f.title}</h4>
                <span className={`ptag t-${f.tag}`}>{TAGS[f.tag as keyof typeof TAGS]}</span>
              </li>
            ))}
          </ul>
          <div className="cat-pv" data-reveal aria-hidden="true">
            <div className="feed-h">
              <span>Каталог авторов</span>
              <span>Казань</span>
            </div>
            {CATALOG.map((c, i) => (
              <div key={i} className={i === 0 ? 'pf hot' : 'pf'}>
                {i === 0 && <div className="pf-cover"></div>}
                {i === 0 ? (
                  <img
                    src="/img/creator-avatar-144.webp"
                    width="144"
                    height="144"
                    alt=""
                    loading="lazy"
                    decoding="async"
                  />
                ) : (
                  <span className="av">{c.name[0]}</span>
                )}
                <div className="pf-t">
                  <b>
                    {c.name}
                    {i === 0 && (
                      <em className="pro">
                        <Icon name="badge-check" size={16} />
                        Про
                      </em>
                    )}
                  </b>
                  <span>
                    {c.city} · {c.topics.join(', ')}
                  </span>
                </div>
                <div className="pf-r">
                  {i === 0 && (
                    <em className="intop">
                      <Icon name="trending-up" size={16} />В топе
                    </em>
                  )}
                  <span>{c.done}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
