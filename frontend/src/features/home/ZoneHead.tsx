// Начало зоны «Для бизнеса» / «Для авторов»: метка, крупный заголовок, ценность в 1–2 строки.
import Icon from '../../shared/ui/Icon';
interface Props {
  icon: string;
  eyebrow: string;
  title: string;
  lead: string;
}
export default function ZoneHead(props: Props) {
  const { icon, eyebrow, title, lead } = props;
  return (
    <>
      <div className="zh g12">
        <p className="eyebrow" data-reveal>
          <Icon name={icon} size={20} />
          {eyebrow}
        </p>
        <h2 data-reveal style={{ '--i': 1 } as React.CSSProperties}>
          {title}
        </h2>
        <p className="lead" data-reveal style={{ '--i': 2 } as React.CSSProperties}>
          {lead}
        </p>
      </div>
    </>
  );
}
