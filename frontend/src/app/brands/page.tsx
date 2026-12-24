import { cookies } from 'next/headers';
import { publicMetadata } from '../../server/metadata';
import Heading from '../../features/home/Heading';
import IntroHeader from '../../features/home/intro/IntroHeader';
import MarketingFooter from '../../features/home/MarketingFooter';
import { Answer } from '../../features/home/Closing';
import { keepShortWords } from '../../features/home/typography';
import landing from '../../features/home/Landing.module.css';
import styles from '../../features/home/MarketingPage.module.css';

export const metadata = publicMetadata('/brands', 'Брендам — deal do', 'Найдите авторов под задачу бренда.');

const steps = [
  ['Опишите задачу', 'укажите, что продвигаете, какой контент нужен, где он должен выйти и что получит автор'],
  ['Сравните отклики', 'посмотрите примеры работ и идею автора. до старта согласуйте сроки и то, что будете проверять'],
  ['Проверьте материал', 'сверьте готовую работу с брифом. после публикации сравните результат с целью, которую задали в начале'],
];

const criteria = [
  ['Похожие работы', 'попросите один-два примера в нужном формате, чтобы понять, как автор показывает продукт'],
  ['Идея для продукта', 'сравните, что именно автор предлагает снять и как собирается показать продукт'],
  ['Что будете считать результатом', 'если цель — получить видео, проверьте качество файлов. если важен охват, заранее договоритесь, какие цифры будете отслеживать'],
];

const questions = [
  ['Нужно ли, чтобы автор публиковал ролик у себя?', 'Если вам нужен только материал, укажите, что автор передаёт готовый файл. Если важна публикация у автора, пропишите площадку и сроки в брифе'],
  ['Как выбрать между бартером и оплатой?', 'Опишите, что получит автор, и соотнесите вознаграждение с объёмом работы. Согласуйте условия до начала съёмки'],
  ['Как договориться о правках?', 'Заранее укажите, что будете проверять, в какие сроки дадите обратную связь и сколько раундов правок нужно'],
];

function BrandActions() {
  return (
    <div className={styles.actions}>
      <a href="/register/business">Присоединиться</a>
      <a href="/pricing">Тарифы</a>
    </div>
  );
}

export default async function BrandsPage() {
  const dark = (await cookies()).get('deal-theme')?.value === 'dark';

  return (
    <div className={landing.homeSurface}>
      <IntroHeader initialDark={dark} account={null}>
        <section className={styles.hero} aria-label="Брендам">
          <Heading level={1} title="Найдите авторов" accent="под задачу бренда" />
          <p>{keepShortWords('как собрать бриф, сравнить отклики и понять, что принесла коллаборация')}</p>
          <BrandActions />
        </section>
      </IntroHeader>
      <main className={landing.landing}>
        <section className={styles.process}>
          <Heading title="Как запустить" accent="коллаборацию" />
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
        <section className={styles.brandFeatures}>
          <Heading title="Как выбрать" accent="автора" />
          <div className={styles.featureGrid}>
            {criteria.map(([title, copy]) => (
              <article key={title}>
                <h3>{keepShortWords(title)}</h3>
                <p>{keepShortWords(copy)}</p>
              </article>
            ))}
          </div>
        </section>
        <section className={landing.questions}>
          <Heading title="Остались" accent="вопросы?" />
          <div>{questions.map(([title, text]) => <Answer key={title} title={title} text={text} group="brand-questions" />)}</div>
        </section>
        <section>
          <div className={styles.banner}>
            <Heading title="Опубликуйте" accent="первую задачу" />
            <p>{keepShortWords('создайте профиль компании и подготовьте бриф для авторов')}</p>
            <BrandActions />
          </div>
        </section>
        <MarketingFooter />
      </main>
    </div>
  );
}
