import Icon from '../../shared/ui/Icon';
import { FORMATS } from '../../content/app';
import type { CategoryItem } from '../../lib/auth';
// Отбор ленты — компактно одной строкой: сферы (темы), форматы (только задания) — можно несколько, подходит любая
// из выбранных; город; сортировка — «Новые». Списки — свои (scripts/feed.ts): отметки ставятся сразу, лента
// открывается с отбором при закрытии списка (адрес запоминает).

interface Props {
  kind: 'tasks' | 'cards';
  categories: CategoryItem[];
  category: string[];
  city: string;
  format: string[];
}
export default function FeedFilters(props: Props & { children?: React.ReactNode }) {
  const { kind, categories, category, city, format } = props;
  const picks = [
    {
      name: 'category',
      label: kind === 'tasks' ? 'Сфера' : 'Тема',
      all: kind === 'tasks' ? 'Все сферы' : 'Все темы',
      max: 5,
      values: category,
      options: categories.map((c) => ({ v: c.slug, t: c.title })),
    },
    ...(kind === 'tasks'
      ? [
          {
            name: 'format',
            label: 'Формат',
            all: 'Все форматы',
            max: 6,
            values: format,
            options: FORMATS.map((f) => ({ v: f.id, t: f.title })),
          },
        ]
      : []),
  ];

  return (
    <>
      <form className="ff" method="get" action="/app" role="search" aria-label="Отбор" data-filters>
        {picks.map((p) => {
          const cur = p.options.filter((o) => p.values.includes(o.v));
          const text =
            cur.length === 0 ? p.label : cur.length === 1 ? cur[0].t : `${p.label} · ${cur.length}`;
          return (
            <div className="pk" data-pick data-name={p.name} data-label={p.label} data-max={p.max}>
              <span data-vals>
                {cur.map((o, index) => (
                  <input key={index} type="hidden" name={p.name} defaultValue={o.v} />
                ))}
              </span>
              <button
                className="pk-btn"
                type="button"
                aria-haspopup="listbox"
                aria-expanded="false"
                aria-label={`${p.label}: ${cur.length ? cur.map((o) => o.t).join(', ') : 'все'}`}
                data-on={cur.length ? '1' : undefined}
              >
                <span data-text>{text}</span>
                <Icon name="chevron-down" size={16} />
              </button>
              <ul
                className="pk-list"
                role="listbox"
                aria-label={`${p.label} — можно несколько`}
                aria-multiselectable="true"
                tabIndex={-1}
                hidden
              >
                <li
                  role="option"
                  id={`${p.name}-o0`}
                  data-v=""
                  aria-selected={!cur.length ? 'true' : 'false'}
                >
                  {p.all}
                </li>
                {p.options.map((o, i) => (
                  <li
                    key={i}
                    role="option"
                    id={`${p.name}-o${i + 1}`}
                    data-v={o.v}
                    data-t={o.t}
                    aria-selected={p.values.includes(o.v) ? 'true' : 'false'}
                  >
                    {o.t}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        <label className="ff-city" data-on={city ? '1' : undefined}>
          <Icon name="map-pin" size={16} />
          <div className="city-box">
            <input
              id="feed-city"
              name="city"
              defaultValue={city}
              maxLength={80}
              placeholder="Город"
              aria-label="Город"
              autoComplete="address-level2"
              enterKeyHint="search"
              role="combobox"
              aria-expanded="false"
              aria-controls="feed-cities"
            />
            <ul className="cb-list city-list" id="feed-cities" role="listbox" hidden data-city-list></ul>
          </div>
          {city && (
            <a className="ff-x" href="/app" aria-label="Сбросить город" data-clear-city>
              <Icon name="x" size={14} />
            </a>
          )}
        </label>
        <span className="ff-sort">
          <Icon name="clock" size={16} />
          Новые
        </span>
      </form>
    </>
  );
}
