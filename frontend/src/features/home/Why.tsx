import { Fragment } from 'react';
// «Зачем это»: мысль подсвечивается по словам, схема прорисовывается отрезками между кругами, три тезиса.
import Icon from '../../shared/ui/Icon';
import { WHY } from '../../content/home';
export default function Why() {
  const words = WHY.thought.split(' ');
  return (
    <>
      <section className="zone light sheet why" id="why" aria-labelledby="why-h">
        <div className="w">
          <p className="eyebrow" data-reveal>
            Зачем это
          </p>
          <h2
            className="thought"
            id="why-h"
            data-words
            data-progress="0.92,0.42"
            style={{ '--n': words.length } as React.CSSProperties}
          >
            {words.map((w, i) => (
              <Fragment key={i}>
                <span className="tw" style={{ '--w': i } as React.CSSProperties}>
                  {w}
                </span>{' '}
              </Fragment>
            ))}
          </h2>
          <div
            className="flow"
            data-flow
            data-progress="0.88,0.45"
            aria-label="Как проходит сделка"
            style={{ '--n': WHY.flow.length - 1 } as React.CSSProperties}
          >
            <ol>
              {WHY.flow.map((s, i) => (
                <li key={i} className="node" data-node style={{ '--k': i } as React.CSSProperties}>
                  <i className="ring">
                    <Icon name={s.icon} size={26} />
                  </i>
                  <b>{s.title}</b>
                  {i < WHY.flow.length - 1 && (
                    <span className="seg" aria-hidden="true">
                      <span></span>
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </div>
          <ul className="points g12">
            {WHY.points.map((p, i) => (
              <li key={i} data-reveal style={{ '--i': i } as React.CSSProperties}>
                <i className="ring">
                  <Icon name={p.icon} size={24} />
                </i>
                <p>{p.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
