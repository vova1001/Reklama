import Icon from '../../shared/ui/Icon';
import type { Plan } from '../../lib/api';
interface Props {
  plans: Plan[];
  dark?: boolean;
}
export default function Plans(props: Props) {
  const { plans, dark = false } = props;
  // кнопки: на светлом — тёмная (выделенный — светлая), на тёмном — контурная (выделенный — тёмная)
  const btn = (hot: boolean) => (dark ? (hot ? 'b-d' : 'b-ol') : hot ? 'b-l' : 'b-d');
  return (
    <>
      <div className="plans g12">
        {plans.map((p, i) => (
          <div
            key={i}
            className={p.recommended ? 'cd plan plan-on' : 'cd plan'}
            data-reveal
            style={{ '--i': i } as React.CSSProperties}
          >
            <div className="pl-h">
              <h4>{p.name}</h4>
              {p.recommended && <span className="rec">Рекомендуем</span>}
            </div>
            <p className="pl-s">{p.subtitle}</p>
            <div className="price">
              {p.priceText}
              <small>/&nbsp;мес</small>
            </div>
            <ul>
              {p.features.map((f) => (
                <li key={f}>
                  <Icon name="check" size={22} />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
            <a className={'btn ' + btn(p.recommended)} href={`/pricing?for=${p.audience}&plan=${p.slug}`}>
              {p.cta}
            </a>
          </div>
        ))}
      </div>
    </>
  );
}
