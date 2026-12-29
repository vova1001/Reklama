import { cookies } from 'next/headers';
import { publicMetadata } from '../../server/metadata';
import Heading from '../../features/home/Heading';
import IntroHeader from '../../features/home/intro/IntroHeader';
import MarketingFooter from '../../features/home/MarketingFooter';
import RegistrationBanner from '../../features/home/RegistrationBanner';
import { Answer } from '../../features/home/Closing';
import { keepShortWords } from '../../features/home/typography';
import landing from '../../features/home/Landing.module.css';
import marketing from '../../features/home/MarketingPage.module.css';
import styles from './Faq.module.css';

export const metadata = publicMetadata('/faq', 'Вопросы и ответы — deal do', 'О профиле, заданиях и тарифах deal do.');

const questions = [
  ['Что такое deal do?', 'Площадка для коллабораций. Бренды публикуют задания, а блогеры находят подходящие проекты и откликаются на них'],
  ['С чего начать блогеру?', 'Создайте профиль автора, добавьте соцсети и примеры работ. Затем выберите подходящее задание и отправьте отклик'],
  ['С чего начать бренду?', 'Создайте профиль компании и подготовьте бриф. Укажите формат контента, сроки и вознаграждение'],
  ['Где посмотреть задания?', 'Задания собраны в ленте. В карточке задания можно посмотреть требования, сроки и вознаграждение'],
  ['Чем отклик отличается от принятого задания?', 'Отклик показывает, что вам интересно предложение. Задание становится принятым, когда стороны договариваются о работе'],
  ['Есть ли ограничение на количество откликов?', 'В тарифах указаны неограниченные отклики. Отдельный лимит действует на количество принятых заданий'],
  ['Можно ли пользоваться deal do бесплатно?', 'Да, Basic бесплатный. Сравнить его возможности с Plus и Pro можно на странице тарифов'],
  ['Сколько заданий можно принять за неделю?', 'На Basic можно принять до 3 заданий в неделю, на Plus — до 15. На Pro лимита нет'],
  ['Когда в каталоге появляются новые задания?', 'На Pro новые задания видны сразу, на Plus — через 10 минут, на Basic — через 20 минут'],
  ['Сколько стоят Plus и Pro?', 'Plus стоит 590 ₽ в месяц, Pro — 1 190 ₽ в месяц'],
  ['Нужен ли профиль, чтобы оплатить тариф?', 'Выбор тарифа ведёт на регистрацию. Сначала нужно выбрать роль и создать профиль'],
  ['Когда начнёт действовать подписка?', 'Срок действия подписки будет указан при подключении тарифа'],
];

export default async function FaqPage() {
  const dark = (await cookies()).get('deal-theme')?.value === 'dark';

  return (
    <div className={landing.homeSurface}>
      <IntroHeader initialDark={dark} account={null}>
        <section className={marketing.hero} aria-label="Вопросы и ответы">
          <Heading level={1} title="Вопросы" accent="и ответы" />
          <p>{keepShortWords('о профиле, заданиях и тарифах')}</p>
        </section>
      </IntroHeader>
      <main className={landing.landing}>
        <section className={`${landing.questions} ${styles.questions}`} aria-labelledby="faq-section">
          <div id="faq-section"><Heading title="Частые" accent="вопросы" /></div>
          <div>{questions.map(([title, text]) => <Answer key={title} title={title} text={text} group="public-faq" />)}</div>
        </section>
        <RegistrationBanner />
        <MarketingFooter />
      </main>
    </div>
  );
}
