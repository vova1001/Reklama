import Heading from './Heading';
import s from './Landing.module.css';

const formats = [
  ['Бартер вместо оплаты', 'товары, услуги и впечатления в обмен на публикации, обзоры и другой контент'],
  ['Оплачиваемые интеграции', 'бренды предлагают рекламные проекты, а блогеры получают вознаграждение за выполненные задания'],
  ['Подходящие партнёры', 'выбирайте сотрудничество по интересам, тематике контента и условиям проекта'],
];

export default function Formats() {
  return (
    <section id="formats" className={s.formats}>
      <div>
        <Heading title="Один сервис для разных" accent="коллабораций" />
        <p>получайте товары за контент, работайте с брендами или находите авторов для продвижения бизнеса</p>
      </div>
      <div className={s.stack}>
        {formats.map(([title, copy]) => (
          <article key={title}>
            <Heading level={3} title={title} />
            <p>{copy}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
