import { publicMetadata } from '../server/metadata';
import Intro from '../features/home/intro/Intro';
import { getHome } from '../lib/api';
import Heading from '../features/home/Heading';
import type { Plan } from '../lib/api';
import HomeAudience, { AudienceContent } from '../features/home/HomeAudience';
import Formats from '../features/home/Formats';
import Steps from '../features/home/Steps';
import { Creators, Brands } from '../features/home/Audiences';
import { Questions, Closing } from '../features/home/Closing';
import s from '../features/home/Landing.module.css';

export const dynamic = 'force-dynamic';
export function generateMetadata() {
  return publicMetadata(
    '/',
    'deal do — Коллаборации начинаются здесь',
    'Находите партнёров, создавайте контент и развивайте свои проекты.',
  );
}
export default async function HomePage() {
  const home = await getHome();
  return (
    <HomeAudience>
      <Intro />
      <main className={s.landing}>
        <Formats />
        <Steps />
        <AudienceContent
          creator={<><Creators /><Pricing id="creator-pricing" plans={home.creatorPlans} /></>}
          business={<><Brands /><Pricing id="pricing" plans={home.businessPlans} /></>}
        />
        <Questions faq={home.faq} categories={home.categories} />
        <Closing />
      </main>
    </HomeAudience>
  );
}

function Pricing({ id, plans }: { id: 'pricing' | 'creator-pricing'; plans: Plan[] }) {
  const business = id === 'pricing';

  return (
    <section className={s.pricing} id={id} data-has-plans={plans.length > 0}>
      <a className={s.closePricing} href={business ? '#business' : '#creators'}>Закрыть ×</a>
      <Heading title={business ? 'Тарифы для брендов' : 'Тарифы для блогеров'} />
      <div className={s.planGrid}>
        {plans.map(plan => (
          <article key={plan.slug}>
            <h3>{plan.name}</h3>
            <p>{plan.subtitle}</p>
            <strong>{plan.priceText}</strong>
            <ul>{plan.features.map(feature => <li key={feature}>{feature}</li>)}</ul>
            <a href={`/pricing?for=${plan.audience}&plan=${plan.slug}`}>{plan.cta}</a>
          </article>
        ))}
        {plans.length === 0 && <p>Тарифы пока недоступны.</p>}
      </div>
    </section>
  );
}
