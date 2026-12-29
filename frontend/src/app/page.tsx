import { publicMetadata } from '../server/metadata';
import Intro from '../features/home/intro/Intro';
import { getHome } from '../lib/api';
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
          creator={<Creators />}
          business={<Brands />}
        />
        <Questions faq={home.faq} categories={home.categories} />
        <Closing />
      </main>
    </HomeAudience>
  );
}
