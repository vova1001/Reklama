import Icon from '../../shared/ui/Icon';
import Head from './Head';
import type { Category } from '../../lib/api';
import { hasIcon } from '../../shared/ui/Icon';
interface Props {
  categories: Category[];
}
export default function Topics(props: Props) {
  const { categories } = props;
  return (
    <>
      <div className="blk" id="topics">
        <Head title="Задания в любой теме" />
        <div className="cgrid">
          {categories.map((c, i) => (
            <a
              key={i}
              className="cat cd"
              href={`/tasks?topic=${c.slug}`}
              data-reveal
              style={{ '--i': (i % 4) + Math.floor(i / 4) } as React.CSSProperties}
            >
              <i className="ring">
                <Icon name={hasIcon(c.icon) ? c.icon : 'tag'} size={24} />
              </i>
              {c.title}
            </a>
          ))}
        </div>
        <a className="btn b-d more" href="/categories" data-reveal>
          Все категории <Icon name="arrow-right" size={20} />
        </a>
      </div>
    </>
  );
}
