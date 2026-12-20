import Icon from '../../shared/ui/Icon';
import type { CategoryItem } from '../../lib/auth';
export default function ProfileTopics({
  categories,
  spheres,
}: {
  categories: CategoryItem[];
  spheres: string[];
}) {
  return (
    <>
      {' '}
      <div className="field">
        <span className="lbl">
          Сферы <span className="hint">· до 5</span>
        </span>
        <div className="chips" role="group" data-spheres>
          {categories.map((c) => (
            <button
              key={c.slug}
              type="button"
              className="chip"
              aria-pressed={spheres.includes(c.slug) ? 'true' : 'false'}
              data-slug={c.slug}
            >
              <Icon name={c.icon} size={16} />
              {c.title}
            </button>
          ))}
        </div>
        <p className="ferr" data-err="spheres"></p>
      </div>
      <p className="ferr" data-err="form" role="alert"></p>
      <div className="form-act">
        <button className="btn pill-dark" type="submit" data-submit>
          <span>Сохранить</span>
        </button>
        <p className="saved" role="status" data-saved></p>
      </div>
    </>
  );
}
