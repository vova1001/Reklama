import Heading from './Heading';
import styles from './MarketingPage.module.css';

export default function RegistrationBanner() {
  return (
    <section>
      <div className={styles.banner}>
        <Heading title="Первая коллаборация" accent="ближе, чем кажется" />
        <p>присоединяйтесь к платформе<br />и находите партнёров для коллабораций</p>
        <div className={styles.actions}>
          <a href="/register/creator">Я блогер</a>
          <a href="/register/business">Я бренд</a>
        </div>
      </div>
    </section>
  );
}
