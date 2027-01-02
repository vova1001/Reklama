import { HERO } from '../../content/home';
import s from './Landing.module.css';

export default function MarketingFooter() {
  return (
    <div className={s.footerArea}>
      <footer>
        <div>
          <img src="/deal-do.svg" alt="deal do" width="104" height="24" />
          <p>платформа для коллабораций<br />блогеров и брендов</p>
        </div>
        <div>
          <h2 className={s.heading}>Навигация</h2>
          {HERO.nav.map(([label, href]) => <a key={href} href={href}>{label}</a>)}
        </div>
        <div>
          <h2 className={s.heading}>Документы</h2>
          <span aria-disabled="true">пользовательское соглашение</span>
          <span aria-disabled="true">согласие на обработку данных</span>
          <span aria-disabled="true">политика конфиденциальности</span>
          <span aria-disabled="true">правила сделок</span>
        </div>
        <div>
          <h2 className={s.heading}>Контакты</h2>
          <a href="mailto:pochta.ru@mail.ru">pochta.ru@mail.ru</a>
        </div>
        <span className={s.copyright}>© 2026 deal do</span>
      </footer>
    </div>
  );
}
