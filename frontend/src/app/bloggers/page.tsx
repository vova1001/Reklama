import { cookies } from 'next/headers';
import { publicMetadata } from '../../server/metadata';
import Heading from '../../features/home/Heading';
import IntroHeader from '../../features/home/intro/IntroHeader';
import MarketingFooter from '../../features/home/MarketingFooter';
import { Answer } from '../../features/home/Closing';
import { keepShortWords } from '../../features/home/typography';
import landing from '../../features/home/Landing.module.css';
import styles from '../../features/home/MarketingPage.module.css';

export const metadata = publicMetadata('/bloggers', 'Блогерам — deal do', 'От предложения до коллаборации с брендом.');

const steps = [
  ['Выберите задание', 'Сверьте тему, формат, сроки и вознаграждение. Если условия подходят, отправьте отклик'],
  ['Договоритесь с брендом', 'После ответа обсудите детали: как получить продукт или когда прийти, что снять и где разместить'],
  ['Создайте контент', 'Подготовьте материал в согласованном формате и передайте его бренду или опубликуйте, как договорились'],
];

const topics = [
  'Еда и кафе', 'Красота и уход', 'Спорт и фитнес', 'Цветы и подарки', 'Мода и стиль',
  'Дети и семья', 'Животные', 'Техника', 'Авто', 'Дом и ремонт', 'Образование', 'Путешествия',
];

const features = [
  ['Basic', 'Задания по теме и городу', 'Находите проекты, которые подходят вашему контенту, и предложения рядом с вами'],
  ['Все тарифы', 'Отклики без ограничений', 'В неделю можно принять до 3 заданий на Basic, до 15 на Plus и без лимита на Pro'],
  ['Plus и Pro', 'Раньше видеть новые задания', 'Через 10 минут на Plus и сразу на Pro'],
  ['Pro', 'Оформление анкеты и отчёты', 'Для авторов, которым нужны настройки анкеты и больше статистики'],
];

const questions = [
  ['Нужна ли подписка, чтобы начать?', 'Начать можно с Basic. Условия и возможности каждого плана описаны на странице тарифов'],
  ['Можно ли снять контент без визита?', 'Это зависит от задания. Проверьте формат и согласуйте с брендом, как получить продукт и подготовить материал'],
  ['Кто оплачивает доставку?', 'Уточните условия доставки в задании или договоритесь с брендом до начала работы'],
];

function CreatorActions() {
  return (
    <div className={styles.actions}>
      <a href="/register/creator">Присоединиться</a>
      <a href="/pricing">Тарифы</a>
    </div>
  );
}

export default async function BloggersPage() {
  const dark = (await cookies()).get('deal-theme')?.value === 'dark';

  return (
    <div className={landing.homeSurface}>
      <IntroHeader initialDark={dark} account={null}>
        <section className={styles.hero} aria-label="Блогерам">
          <Heading level={1} title="От предложения" accent="до коллаборации" />
          <p>{keepShortWords('как оценить условия задания, что спросить у бренда и как написать первый отклик')}</p>
          <CreatorActions />
        </section>
      </IntroHeader>
      <main className={landing.landing}>
        <section className={styles.process}>
          <Heading title="Как проходит" accent="коллаборация" />
          <ol className={styles.steps}>
            {steps.map(([title, copy], index) => (
              <li key={title}>
                <span aria-hidden="true">0{index + 1}</span>
                <h3>{keepShortWords(title)}</h3>
                <p>{keepShortWords(copy)}</p>
              </li>
            ))}
          </ol>
        </section>
        <section className={styles.topics}>
          <div>
            <Heading title="О чём можно" accent="снимать контент" />
            <p>{keepShortWords('примеры направлений для коллабораций. конкретные задания и условия смотрите в ленте')}</p>
          </div>
          <ul>{topics.map(topic => <li key={topic}>{keepShortWords(topic)}</li>)}</ul>
        </section>
        <section className={styles.features}>
          <Heading title="Что доступно" accent="автору" />
          <div className={styles.featureGrid}>
            {features.map(([plan, title, copy]) => (
              <article key={title}>
                <small>{plan}</small>
                <div>
                  <h3>{keepShortWords(title)}</h3>
                  <p>{keepShortWords(copy)}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
        <section className={landing.questions}>
          <Heading title="Остались" accent="вопросы?" />
          <div>{questions.map(([title, text]) => <Answer key={title} title={title} text={text} group="blogger-questions" />)}</div>
        </section>
        <section>
          <div className={styles.banner}>
            <Heading title="Первая коллаборация" accent="ближе, чем кажется" />
            <p>присоединяйтесь к платформе<br />и находите партнёров для коллабораций</p>
            <CreatorActions />
          </div>
        </section>
        <MarketingFooter />
      </main>
    </div>
  );
}
