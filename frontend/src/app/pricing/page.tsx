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
import styles from './Pricing.module.css';

export const metadata = publicMetadata('/pricing', 'Тарифы — deal do', 'Сравните планы Basic, Plus и Pro.');

const plans = [
  {
    slug: 'basic', name: 'Basic', price: '0', period: 'бесплатно',
    description: 'чтобы попробовать платформу', action: 'Начать бесплатно',
    features: [
      'до 3 принятых заданий в неделю',
      'новые задания видны через 20 минут',
      'неограниченные отклики',
      'статистика дохода и сравнения',
      'все базовые функции',
    ],
  },
  {
    slug: 'plus', name: 'Plus', price: '590', period: 'в месяц',
    description: 'больше заданий и продвижение анкеты', action: 'Выбрать Plus',
    features: [
      'всё, что в Basic',
      'до 15 принятых заданий в неделю',
      'новые задания видны через 10 минут',
      '50 часов продвижения анкеты в месяц',
      'выделение анкеты',
      'дополнительные фильтры',
      'посетители анкеты',
      'дата регистрации бизнеса',
      'приоритет модерации и при рассмотрении апелляций',
      'рекомендации в Telegram',
    ],
  },
  {
    slug: 'pro', name: 'Pro', price: '1 190', period: 'в месяц',
    description: 'доступ к новым заданиям сразу', action: 'Выбрать Pro',
    features: [
      'всё, что в Plus',
      'принятые задания без лимита',
      'новые задания видны сразу',
      '168 часов продвижения анкеты в месяц',
      'оформление анкеты',
      'статистика продвижения',
      'расширенные отчёты',
      'приоритет поддержки',
    ],
  },
];

const questions = [
  ['Как оплачиваются Plus и Pro?', 'В карточках указана стоимость за месяц. Подробности оплаты будут доступны при подключении тарифа'],
  ['Нужно ли платить за Basic?', 'Basic бесплатный. В карточке тарифа перечислены доступные функции'],
  ['Нужен ли профиль, чтобы оплатить тариф?', 'Выбор тарифа ведёт на регистрацию. Сначала нужно выбрать роль и создать профиль'],
  ['Когда начнёт действовать подписка?', 'Срок действия будет указан при подключении тарифа'],
];

export default async function PricingPage() {
  const dark = (await cookies()).get('deal-theme')?.value === 'dark';

  return (
    <div className={landing.homeSurface}>
      <IntroHeader initialDark={dark} account={null}>
        <section className={marketing.hero} aria-label="Тарифы">
          <Heading level={1} title="Выберите тариф" accent="для коллабораций" />
          <p>{keepShortWords('выберите, сколько заданий принимать и когда видеть новые')}</p>
        </section>
      </IntroHeader>
      <main className={landing.landing}>
        <section className={styles.plans}>
          <Heading title="Тарифы" />
          <div className={styles.grid}>
            {plans.map(plan => (
              <article key={plan.slug} className={styles.plan} data-featured={plan.slug === 'pro'}>
                <h3>{plan.name}</h3>
                <p>{keepShortWords(plan.description)}</p>
                <div className={styles.price}>
                  <strong>{plan.price}{'\u00a0₽'}</strong>
                  <span>{keepShortWords(plan.period)}</span>
                </div>
                <ul>
                  {plan.features.map(feature => <li key={feature}>{keepShortWords(feature)}</li>)}
                </ul>
                <a href={`/register?plan=${plan.slug}`}>{plan.action}</a>
              </article>
            ))}
          </div>
        </section>
        <section className={landing.questions}>
          <Heading title="Остались" accent="вопросы?" />
          <div>{questions.map(([title, text]) => <Answer key={title} title={title} text={text} group="pricing-questions" />)}</div>
        </section>
        <RegistrationBanner />
        <MarketingFooter />
      </main>
    </div>
  );
}
