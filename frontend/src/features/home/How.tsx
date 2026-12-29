import Icon from '../../shared/ui/Icon';
import Head from './Head';
import { STEPS } from '../../content/home';
export default function How() {
  return (
    <>
      <div className="blk how">
        <Head level={3} title="Как это работает" />
        <ol className="steps g12">
          {STEPS.map((s, n) => (
            <li key={n} className="st cd" data-reveal style={{ '--i': n } as React.CSSProperties}>
              <div className="top">
                <i className="ring">
                  <Icon name={s.icon} size={26} />
                </i>
                <span className="num" aria-hidden="true">
                  0{n + 1}
                </span>
              </div>
              <h4>{s.title}</h4>
              <p dangerouslySetInnerHTML={{ __html: s.text }} />
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}
