import type { Category, Question } from '../../lib/api';
import { HERO } from '../../content/home';
import { AudienceLink, HomeNavLink } from './HomeAudience';
import { keepShortWords } from './typography';
import Heading from './Heading';
import s from './Landing.module.css';

const questions = [
  ['Сколько стоит регистрация?', 'Регистрация бесплатна. Условия дополнительных возможностей смотрите в тарифах.'],
  ['Сколько подписчиков нужно, чтобы начать?', 'Заполните анкету и укажите свои соцсети. Требования к аудитории зависят от конкретного задания.'],
  ['Что если блогер не выполнил работу?', 'Проверьте сроки и условия задания. Если договориться в чате не получилось, обратитесь в поддержку со ссылкой на задание.'],
  ['Что делать, если бренд не подтверждает работу?', 'Отправьте ссылку на публикацию в чат сделки и запросите проверку. Если ответа нет, обратитесь в поддержку.'],
  ['Как работает безопасная сделка?', 'Оплата резервируется до начала работы. После проверки публикации вознаграждение перечисляется автору.'],
];

function Answer({ title, text, group }: {title: string; text: string; group: string}) {
  return <details name={group}>
    <summary>{keepShortWords(title.trim().replace(/\.$/, ''))}</summary>
    <p>{keepShortWords(text.trim().replace(/\.$/, ''))}</p>
  </details>;
}

export function Questions({ faq, categories }: { faq: Question[]; categories: Category[] }) {
  const extra = faq.filter(q => !questions.some(([title]) => title === q.question));
  return (
    <section id="faq" className={s.questions}>
      <Heading title="Остались" accent="вопросы?" />
      <div>
        {questions.map(([title, text]) => <Answer key={title} group="home-faq" title={title} text={faq.find(q => q.question === title)?.answer ?? text} />)}
        {extra.length > 0 && <details name="home-faq"><summary>Другие вопросы</summary>
          {extra.map(q => <Answer key={q.id} group="home-faq-extra" title={q.question} text={q.answer} />)}
        </details>}
        {categories.length > 0 && (
          <details className={s.topics} name="home-faq">
            <summary>Темы заданий</summary>
            <ul>
              {categories.map(({ slug, title }) => (
                <li key={slug}><a href={`/tasks?topic=${encodeURIComponent(slug)}`}>{title}</a></li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}

export function Closing() {
  return (
    <>
      <section>
        <div className={s.join}>
          <Heading title="Первая коллаборация" accent="ближе, чем кажется" />
          <p>присоединяйтесь к платформе<br />и находите партнёров для коллабораций</p>
          <div className={s.actions}>
            <AudienceLink audience="creator" href="/creators/new">Я блогер</AudienceLink>
            <AudienceLink audience="business" href="/tasks/new">Я бренд</AudienceLink>
          </div>
        </div>
      </section>
      <div className={s.footerArea}>
        <footer>
          <div>
            <img src="/deal-do.svg" alt="deal do" width="104" height="24" />
            <p>платформа для коллабораций<br />блогеров и брендов</p>
          </div>
          <div>
            <h2 className={s.heading}>Навигация</h2>
            {HERO.nav.map(([label, href]) => <HomeNavLink key={href} href={href}>{label}</HomeNavLink>)}
          </div>
          <div>
            <h2 className={s.heading}>Документы</h2>
            <a href="/docs/terms">пользовательское соглашение</a>
            <a href="/docs/consent">согласие на обработку данных</a>
            <a href="/docs/privacy">политика конфиденциальности</a>
            <a href="/docs/rules">правила сделок</a>
          </div>
          <div>
            <h2 className={s.heading}>Контакты</h2>
            <a href="mailto:pochta.ru@mail.ru">pochta.ru@mail.ru</a>
          </div>
          <span className={s.copyright}>© 2026 deal do</span>
        </footer>
      </div>
    </>
  );
}
