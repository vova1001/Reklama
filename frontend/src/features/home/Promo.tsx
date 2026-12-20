// Инструменты продвижения для бизнеса: «Топ ленты» и «Своё оформление» — с живыми мини-превью, остальные — с мини-примером.
import Icon from '../../shared/ui/Icon';
import Head from './Head';
import { BIZ, FEED } from '../../content/home';
export default function Promo() {
  const small = [BIZ.stats, BIZ.kinds, BIZ.deal, BIZ.report];
  const thumb = (f: string) => ({ src: `/img/${f}-282.webp`, width: 282, height: 400 });
  return (
    <>
      <div className="blk promo-blk">
        <Head level={3} title="Инструменты продвижения" />
        <div className="promo g12">
          <article className="pr pr-big pr-top cd" data-reveal>
            <div className="pr-h">
              <i className="ring">
                <Icon name={BIZ.top.icon} size={24} />
              </i>
              <span className="ptag">{BIZ.top.tag}</span>
            </div>
            <h4>{BIZ.top.title}</h4>
            <p>{BIZ.top.text}</p>
            <div className="feed" aria-hidden="true">
              <div className="feed-h">
                <span>Лента заданий</span>
                <span>Сегодня</span>
              </div>
              <div className="slots">
                {FEED.map((f, i) => (
                  <div
                    key={i}
                    className={i === 0 ? 'fc hot' : 'fc'}
                    style={{ '--s': i, '--s0': (i + 2) % 3 } as React.CSSProperties}
                  >
                    <img {...thumb(f.photo)} alt="" loading="lazy" decoding="async" />
                    <div className="fc-t">
                      <span>{f.tag}</span>
                      <b>{f.title}</b>
                    </div>
                    <div className="fc-p">
                      <b>{f.pay}</b>
                      <span>{f.goal}</span>
                    </div>
                    {i === 0 && (
                      <em className="badge">
                        <Icon name="arrow-up" size={16} />
                        Топ
                      </em>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </article>

          <article className="pr pr-big pr-brand cd" data-reveal>
            <div className="pr-h">
              <i className="ring">
                <Icon name={BIZ.brand.icon} size={24} />
              </i>
              <span className="ptag">{BIZ.brand.tag}</span>
            </div>
            <h4>{BIZ.brand.title}</h4>
            <p>{BIZ.brand.text}</p>
            <div className="stage" aria-hidden="true">
              <div className="bc">
                <div className="cover">
                  <img
                    src="/img/cafe-564.webp"
                    width="564"
                    height="800"
                    alt=""
                    loading="lazy"
                    decoding="async"
                  />
                  <em className="own">Сезонное меню</em>
                  <em className="sel">
                    <Icon name="badge-check" size={16} />
                    Выделено
                  </em>
                </div>
                <div className="bc-b">
                  <span className="bc-tag">{FEED[0].tag}</span>
                  <b>{FEED[0].title}</b>
                  <div className="bc-r">
                    <span>{FEED[0].goal}</span>
                    <strong>{FEED[0].pay}</strong>
                  </div>
                </div>
              </div>
              <div className="fc plain">
                <img
                  src={`/img/${FEED[1].photo}-282.webp`}
                  width="282"
                  height="400"
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
                <div className="fc-t">
                  <span>{FEED[1].tag}</span>
                  <b>{FEED[1].title}</b>
                </div>
                <div className="fc-p">
                  <b>{FEED[1].pay}</b>
                </div>
              </div>
            </div>
          </article>

          {small.map((f, i) => (
            <article key={i} className="pr pr-s cd" data-reveal style={{ '--i': i } as React.CSSProperties}>
              <div className="pr-h">
                <i className="ring">
                  <Icon name={f.icon} size={22} />
                </i>
                {'tag' in f && typeof f.tag === 'string' && <span className="ptag">{f.tag}</span>}
              </div>
              <h4>{f.title}</h4>
              <p>{f.text}</p>
              <div className="mini" aria-hidden="true">
                {i === 0 && (
                  <div className="bars">
                    {[
                      ['Казань', 100, '12,4 тыс.'],
                      ['Москва', 64, '8 тыс.'],
                      ['Самара', 30, '3,7 тыс.'],
                    ].map(([c, v, t], k) => (
                      <div
                        key={k}
                        className="bar-r"
                        style={{ '--v': Number(v) / 100, '--k': k } as React.CSSProperties}
                      >
                        <span>{c}</span>
                        <span>{t}</span>
                        <i>
                          <b></b>
                        </i>
                      </div>
                    ))}
                  </div>
                )}
                {i === 1 && (
                  <div className="kinds2">
                    <span>
                      <Icon name="zap" size={18} />
                      Открытое
                    </span>
                    <span className="on">
                      <Icon name="user-round-check" size={18} />С одобрением
                    </span>
                  </div>
                )}
                {i === 2 && (
                  <ol className="deal">
                    <li>
                      <b></b>На счёте
                    </li>
                    <li>
                      <b></b>Проверено
                    </li>
                    <li className="ok">
                      <b>
                        <Icon name="check" size={14} />
                      </b>
                      Оплачено
                    </li>
                  </ol>
                )}
                {i === 3 && (
                  <div className="file">
                    <Icon name="file-text" size={22} />
                    <span>Отчёт по заданиям</span>
                    <b>
                      <Icon name="download" size={18} />
                    </b>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      </div>
    </>
  );
}
