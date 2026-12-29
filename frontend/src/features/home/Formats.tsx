import { keepShortWords } from './typography';
import Heading from './Heading';
import s from './Landing.module.css';

const formats = [
  ['Бартер вместо оплаты', 'товары, услуги и впечатления в обмен на публикации, обзоры и другой контент'],
  ['Оплачиваемые интеграции', 'бренды предлагают рекламные проекты, а блогеры получают вознаграждение за выполненные задания'],
  ['Подходящие партнёры', 'выбирайте сотрудничество по интересам, тематике контента и условиям проекта'],
];

export default function Formats() {
  const video = process.env.HOME_INTRO_VIDEO_URL;
  return (
    <section id="formats" className={s.formats}>
      <div>
        <Heading title="Один сервис для разных" accent="коллабораций" />
        <p>получайте товары за контент, работайте с брендами или находите авторов для продвижения бизнеса</p>
        <div className={s.stack}>
          {formats.map(([title, copy]) => (
            <article key={title}>
              <h3>{keepShortWords(title)}</h3>
              <p>{keepShortWords(copy)}</p>
            </article>
          ))}
        </div>
      </div>
      <div className={s.formatVideo}>
        {video
          ? <video src={video} controls playsInline preload="none" aria-label="Видео о сервисе" />
          : <span className={s.videoPlaceholder} role="img" aria-label="Место для видео о сервисе" />}
      </div>
    </section>
  );
}
