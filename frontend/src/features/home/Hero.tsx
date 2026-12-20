import { Fragment } from 'react';
import Icon from '../../shared/ui/Icon';
import { HERO } from '../../content/home';
export default function Hero() {
  let n = 0;
  return (
    <>
      <section className="hero on-dark">
        <div className="w">
          <h1>
            {HERO.title.map((line, li) => (
              <Fragment key={li}>
                {line.map((word) => (
                  <Fragment key={n}>
                    <span className="wd" style={{ '--i': n++ } as React.CSSProperties}>
                      {word}
                    </span>{' '}
                  </Fragment>
                ))}
                {li < HERO.title.length - 1 && <br className="br-lg" />}
              </Fragment>
            ))}
          </h1>
          <p className="sub">{HERO.sub}</p>
          <div className="cta">
            <a className="btn b-l" href="/tasks/new">
              Разместить задание
            </a>
            <a className="btn b-ol" href="/tasks">
              Найти заказы
            </a>
          </div>
          <div className="pics g12" data-parallax>
            {HERO.photos.map((p, i) => (
              <div key={i} className="pic" style={{ '--i': i } as React.CSSProperties}>
                <img
                  src={`/img/${p.file}-564.webp`}
                  srcSet={`/img/${p.file}-282.webp 282w, /img/${p.file}-564.webp 564w`}
                  sizes="(min-width: 1200px) 276px, (min-width: 768px) 24vw, 48vw"
                  width="564"
                  height="800"
                  alt=""
                  fetchPriority={i < 2 ? 'high' : 'auto'}
                  decoding="async"
                />
                <span>
                  <Icon name={p.icon} size={20} />
                  {p.title}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
