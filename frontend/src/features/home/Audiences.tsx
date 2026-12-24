import { keepShortWords } from './typography';
import Heading from './Heading';
import s from './Landing.module.css';

function Cards({ items }: { items: string[][] }) {
  return items.map(([name, text]) => <article key={name}><h3>{keepShortWords(name)}</h3><p>{keepShortWords(text)}</p></article>);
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
          <h3>Заказы от брендов<br />в одной ленте</h3>
          <p>{keepShortWords('ищите задачи по городу или формату, открытые задания можно взять сразу, для остальных нужен отклик')}</p>
          <div className={s.actions}><a href="/register/creator">Создать профиль</a><a href="/pricing">Тарифы</a></div>
        </article>
        <Cards items={[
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
            <div className={s.actions}><a href="/register/business">Разместить задачу</a><a href="/pricing">Тарифы</a></div>
          </div>
          <div className={s.sample} aria-hidden="true">
            <h3>Отклики на задачу</h3>
            <div><span><strong>Анна М.</strong>уход &amp; красота</span><small>Открыть</small></div>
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
