import type { Question } from '../../lib/api';
import { HERO, FOOTER } from '../../content/home';
import Heading from './Heading';
import s from './Landing.module.css';

const questions = [
  ['Сколько стоит регистрация?', 'Регистрация бесплатна. Условия дополнительных возможностей смотрите в тарифах.'],
  ['Сколько подписчиков нужно, чтобы начать?', 'Заполните анкету и укажите свои соцсети. Требования к аудитории зависят от конкретного задания.'],
  ['Что если блогер не выполнил работу?', 'Проверьте сроки и условия задания. Если договориться в чате не получилось, обратитесь в поддержку со ссылкой на задание.'],
  ['Что делать, если бренд не подтверждает работу?', 'Отправьте ссылку на публикацию в чат сделки и запросите проверку. Если ответа нет, обратитесь в поддержку.'],
  ['Как работает безопасная сделка?', 'Оплата резервируется до начала работы. После проверки публикации вознаграждение перечисляется автору.'],
];

function Answer({ title, text }: {title: string; text: string}) {
  return <details><summary>{title}</summary><p>{text}</p></details>;
}

export function Questions({ faq }: {faq: Question[]}) {
  const extra = faq.filter(q => !questions.some(([title]) => title === q.question));
  return (
    <section id="faq" className={s.questions}>
      <Heading title="Остались" accent="вопросы?" />
      <div>
        {questions.map(([title, text]) => <Answer key={title} title={title} text={faq.find(q => q.question === title)?.answer ?? text} />)}
        {extra.length > 0 && <details><summary>Другие вопросы</summary>
          {extra.map(q => <Answer key={q.id} title={q.question} text={q.answer} />)}
        </details>}
      </div>
    </section>
  );
}

export function Closing() {
  const docs = FOOTER.cols.find(c => c.title === 'Документы');
  return (
    <>
      <section>
        <div className={s.join}>
          <Heading title="Первая коллаборация" accent="ближе, чем кажется" />
          <p>присоединяйтесь к платформе<br />и находите партнеров для коллабораций</p>
          <div className={s.actions}><a href="/creators/new">Я блогер</a><a href="/tasks/new">Я бренд</a></div>
        </div>
      </section>
      <footer>
        <div><img src="/deal-do.svg" alt="deal do" width="104" height="24" /><p>платформа для коллабораций<br />блогеров и брендов</p></div>
        <div><b>Навигация</b>{HERO.nav.map(([label, href]) => <a key={href} href={href}>{label}</a>)}</div>
        <div><b>Документы</b>{docs?.links.map(([label, href]) => <a key={href} href={href}>{label}</a>)}</div>
        <div><b>Контакты</b><a href="/faq">Поддержка</a><span>© 2026 deal do</span></div>
      </footer>
    </>
  );
}
