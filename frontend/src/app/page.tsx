import { publicMetadata } from '../server/metadata';
import Header from '../shared/ui/Header';
import Hero from '../features/home/Hero';
import How from '../features/home/How';
import Head from '../features/home/Head';
import Plans from '../features/home/Plans';
import Topics from '../features/home/Topics';
import Why from '../features/home/Why';
import ZoneHead from '../features/home/ZoneHead';
import ZoneNav from '../features/home/ZoneNav';
import Promo from '../features/home/Promo';
import AutHow from '../features/home/AutHow';
import AutFeatures from '../features/home/AutFeatures';
import Faq from '../features/home/Faq';
import Footer from '../features/home/Footer';
import { getHome } from '../lib/api';
import { BIZ, AUT } from '../content/home';

export const dynamic = 'force-dynamic';
export function generateMetadata() {
  return publicMetadata(
    '/',
    'Охват — реклама у авторов видео с оплатой за результат',
    'Разместите задание с условиями: автор снимет ролик, сервис проверит просмотры и сам переведёт оплату. Начните бесплатно.',
  );
}
export default async function HomePage() {
  const home = await getHome();
  return (
    <>
      <Header />
      <ZoneNav />
      <main>
        <Hero />
        <Why />
        <section className="zone light biz-zone" id="business" data-zone="business" aria-label="Для бизнеса">
          <div className="w">
            <ZoneHead icon="store" eyebrow={BIZ.eyebrow} title={BIZ.title} lead={BIZ.lead} />
            <How />
            <Promo />
            <div className="blk biz" id="pricing">
              <Head level={3} title="Тарифы для бизнеса" />
              <Plans plans={home.businessPlans} />
            </div>
          </div>
        </section>
        <section
          className="zone on-dark sheet aut-zone"
          id="creators"
          data-zone="creators"
          aria-label="Для авторов"
        >
          <div className="w">
            <ZoneHead icon="video" eyebrow={AUT.eyebrow} title={AUT.title} lead={AUT.lead} />
            <AutHow />
            <AutFeatures />
            <div className="blk aut" id="creator-pricing">
              <Head level={3} title="Тарифы для авторов" />
              <Plans plans={home.creatorPlans} dark />
            </div>
          </div>
        </section>
        <section className="zone light sheet">
          <div className="w">
            <Topics categories={home.categories} />
            <Faq faq={home.faq} />
          </div>
        </section>
      </main>
      <Footer categories={home.categories} />
    </>
  );
}
