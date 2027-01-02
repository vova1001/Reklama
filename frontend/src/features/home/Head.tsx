// Заголовок раздела (h2) или подраздела зоны (h3, class="sub") + одна строка подзаголовка.
interface Props {
  title: string;
  lead?: string;
  id?: string;
  level?: 2 | 3;
}
export default function Head(props: Props) {
  const { title, lead, id, level = 2 } = props;
  const H = level === 3 ? 'h3' : 'h2';
  return (
    <>
      <div className={level === 3 ? 'hd sub' : 'hd'} data-reveal>
        <H id={id} dangerouslySetInnerHTML={{ __html: title }} />
        {lead && <p className="lead" dangerouslySetInnerHTML={{ __html: lead }} />}
      </div>
    </>
  );
}
