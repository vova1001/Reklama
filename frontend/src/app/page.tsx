import { publicMetadata } from '../server/metadata';
import Intro from '../features/home/intro/Intro';
import { getHome } from '../lib/api';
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
    <>
      <Intro />
      <main className={s.landing}>
        <Formats />
        <Steps />
        <Creators />
        <Brands />
        {([['pricing', home.businessPlans, 'Тарифы для брендов'], ['creator-pricing', home.creatorPlans, 'Тарифы для блогеров']] as const).map(([id, plans, title]) => (
          <section className={s.pricing} key={id} id={id}>
            <a href={id === 'pricing' ? '#business' : '#creators'}>Закрыть ×</a>
            <h2>{title}</h2>
            <div className={s.tiles}>
              {plans.map(plan => <article key={plan.slug}>
                <h3>{plan.name}</h3>
                <p>{plan.subtitle}</p>
                <strong>{plan.priceText}</strong>
                <ul>{plan.features.map(f => <li key={f}>{f}</li>)}</ul>
                <a href={`/pricing?for=${plan.audience}&plan=${plan.slug}`}>{plan.cta}</a>
              </article>)}
            </div>
          </section>
        ))}
        <Questions faq={home.faq} />
        <details className={s.topics}>
          <summary>Темы заданий</summary>
          {home.categories.map(c => <a key={c.slug} href={`/tasks?topic=${c.slug}`}>{c.title}</a>)}
        </details>
        <Closing />
      </main>
    </>
  );
}
