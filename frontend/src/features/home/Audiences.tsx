import Heading from './Heading';
import s from './Landing.module.css';

function Cards({ items, animate = false }: { items: string[][]; animate?: boolean }) {
  return items.map(([name, text]) => <article key={name}>{animate ? <Heading level={3} title={name} /> : <h3>{name}</h3>}<p>{text}</p></article>);
}

export function Creators() {
  return (
    <section id="creators">
      <div className={s.label}>Для блогеров</div>
      <div className={s.summary}>
        <Heading title="Ваш контент открывает" accent="новые возможности" />
        <p>находите бренды и проекты,<br />которые подходят вашему контенту</p>
      </div>
      <div className={s.creators}>
        <article className={s.feed}>
          <div className={s.label}>Лента заказов</div>
          <div className={s.sample} aria-hidden="true">
            <div>обзор продукта<small>Бартер</small></div>
            <div>видео для бренда<small>Интеграция</small></div>
          </div>
          <Heading level={3} title="Заказы от брендов" accent="в одной ленте" />
          <p>ищите задачи по городу или формату, открытые задания можно взять сразу, для остальных нужен отклик</p>
          <div className={s.actions}><a href="/creators/new">Создать профиль</a><a href="#creator-pricing">Тарифы</a></div>
        </article>
        <Cards animate items={[
          ['Безопасная сделка','оплата резервируется до старта и приходит после публикации'],
          ['Оплата за просмотры','получайте оплату, когда публикация наберет оговоренное число просмотров'],
          ['Рейтинг и отзывы','каждая завершенная коллаборация поднимает вас выше в поиске'],
          ['Все в одном чате','тз, согласования, правки и сроки без потерянных сообщений'],
        ]} />
      </div>
    </section>
  );
}

export function Brands() {
  return (
    <section id="business">
      <div className={s.brands}>
        <div className={s.label}>Для брендов</div>
        <div className={s.summary}>
          <div>
            <Heading title="Продвигайтесь через тех," accent="кому доверяют" />
            <div className={s.actions}><a href="/tasks/new">Разместить задачу</a><a href="#pricing">Тарифы</a></div>
          </div>
          <div className={s.sample} aria-hidden="true">
            <h3>Отклики на задачу</h3>
            <div><span>Анна М.<br />уход &amp; красота</span><small>Открыть</small></div>
          </div>
        </div>
        <div className={s.tiles}>
          <Cards items={[
            ['Бриф для авторов','укажите формат, сроки и бюджет, чтобы авторы могли предложить идею'],
            ['Отклики на бриф','сравнивайте идеи и бюджеты в откликах авторов'],
            ['Отчеты по кампании','охваты и результаты всех интеграций в одном кабинете'],
            ['Оплата после проверки','бренд проверяет работу и подтверждает выплату'],
          ]} />
        </div>
      </div>
    </section>
  );
}
