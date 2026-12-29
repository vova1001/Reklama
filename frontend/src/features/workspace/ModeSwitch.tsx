import Icon from '../../shared/ui/Icon';
import { MODES } from '../../content/app';
import type { Mode } from '../../lib/auth';
// Переключатель режима «Бизнес / Автор» — радиогруппа (стрелки, Home/End). Сохраняется сразу (PATCH /api/me/mode).

interface Props {
  mode: Mode;
  id: string;
  className?: string;
}
export default function ModeSwitch(props: Props & { children?: React.ReactNode }) {
  const { mode, id, className: cls = '' } = props;

  return (
    <>
      <div className={`mseg ${cls}`} role="radiogroup" aria-label="Режим" id={id} data-mode-switch>
        {MODES.map((m, index) => (
          <button
            key={index}
            type="button"
            role="radio"
            aria-checked={mode === m.id ? 'true' : 'false'}
            tabIndex={mode === m.id ? 0 : -1}
            data-mode-value={m.id}
            data-tip={m.title}
          >
            <Icon name={m.icon} size={18} />
            <span>{m.title}</span>
          </button>
        ))}
      </div>
    </>
  );
}
