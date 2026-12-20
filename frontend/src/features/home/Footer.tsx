import Logo from '../../shared/ui/Logo';
import BigMark from './BigMark';
import type { Category } from '../../lib/api';
import { FOOTER } from '../../content/home';
interface Props {
  categories: Category[];
}
export default function Footer(props: Props) {
  const { categories } = props;
  const topics: [string, string][] = [
    ...categories.slice(0, 4).map((c) => [c.title, `/tasks?topic=${c.slug}`] as [string, string]),
    ['Все категории', '/categories'],
  ];
  const cols = [FOOTER.cols[0], FOOTER.cols[1], { title: 'Темы', links: topics }, FOOTER.cols[2]];
  return (
    <>
      <footer className="foot on-dark sheet">
        <div className="w">
          <div className="start g12">
            <div className="txt" data-reveal>
              <h2>Разместите первое задание</h2>
              <p className="lead">Начните бесплатно.</p>
              <div className="cta">
                <a className="btn b-l" href="/tasks/new">
                  Разместить задание
                </a>
                <a className="btn b-ol" href="/creators/new">
                  Я автор
                </a>
              </div>
            </div>
            <div className="mk" data-reveal>
              <BigMark />
            </div>
          </div>
          <div className="top g12">
            <div className="about">
              <Logo />
              <p>{FOOTER.about}</p>
              <a className="mail" href="/faq">
                {FOOTER.mail}
              </a>
            </div>
            {cols.map((c) => (
              <div key={c.title} className="col">
                <h3>{c.title}</h3>
                {c.links.map(([t, href]) => (
                  <a key={href} href={href}>
                    {t}
                  </a>
                ))}
              </div>
            ))}
          </div>
          <div className="bot">
            <span>
              © 2026 <b>Охват</b>. Все права защищены.
            </span>
            <span>{FOOTER.legal}</span>
          </div>
        </div>
      </footer>
    </>
  );
}
