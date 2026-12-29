import Icon from '../../shared/ui/Icon';
import { NUDGE } from '../../content/app';
import type { Me, Mode } from '../../lib/auth';
// Тонкая строка вверху ленты: профиль режима не заполнен. Закрывается (запоминается до конца сеанса).

interface Props {
  me: Me;
}
export default function Nudge(props: Props & { children?: React.ReactNode }) {
  const { me } = props;
  const modes: Mode[] = ['business', 'creator'];

  return (
    <>
      {modes.map((m, index) => (
        <div
          key={index}
          className="nudge"
          data-for-mode={m}
          data-nudge={m}
          hidden={me.profiles[m]}
          role="note"
        >
          <a href={`/app/profile?tab=${m}`}>
            <span>{NUDGE[m]}</span>
            <b>
              Заполнить
              <Icon name="arrow-right" size={16} />
            </b>
          </a>
          <button className="nudge-x" type="button" aria-label="Скрыть" data-nudge-close>
            <Icon name="x" size={16} />
          </button>
        </div>
      ))}
    </>
  );
}
