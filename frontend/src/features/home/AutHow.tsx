// Как это работает для автора: три шага в один ряд (на телефоне — столбиком), между кругами — отрезки линии.
import Icon from '../../shared/ui/Icon';
import Head from './Head';
import { AUT } from '../../content/home';
export default function AutHow() {
  return (
    <>
      <div className="blk aut-how">
        <Head level={3} title="Как это работает" />
        <div
          className="flow flow3"
          data-flow
          data-progress="0.85,0.5"
          style={{ '--n': AUT.steps.length - 1 } as React.CSSProperties}
        >
          <ol>
            {AUT.steps.map((s, i) => (
              <li key={i} className="node" data-node style={{ '--k': i } as React.CSSProperties}>
                <i className="ring">
                  <Icon name={s.icon} size={26} />
                </i>
                <div>
                  <h4>
                    <span className="sn">{i + 1}</span>
                    {s.title}
                  </h4>
                  <p>{s.text}</p>
                </div>
                {i < AUT.steps.length - 1 && (
                  <span className="seg" aria-hidden="true">
                    <span></span>
                  </span>
                )}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </>
  );
}
