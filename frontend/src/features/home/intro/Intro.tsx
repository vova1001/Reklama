import { cookies } from 'next/headers';
import { currentUser } from '../../../server/session';
import { shortName } from '../../../lib/auth';
import { HERO } from '../../../content/home';
import { AudienceLink } from '../HomeAudience';
import IntroHeader from './IntroHeader';
import styles from './Intro.module.css';

export default async function Intro() {
  const [me, jar] = await Promise.all([currentUser(), cookies()]);
  const dark = jar.get('deal-theme')?.value === 'dark';
  return (
    <IntroHeader initialDark={dark} account={me ? shortName(me.user) : null}>
      <section aria-labelledby="deal-heading" className={styles.hero}>
        <div className={styles.offer}>
          <h1 id="deal-heading" aria-label={HERO.title.join(' ')}>
            <span className={styles.line}>
              <Word index={0} />
            </span>
            <span className={styles.line}>
              <Word index={1} />
              <Word index={2} />
            </span>
          </h1>
          <p>
            {HERO.sub[0]}
            <br />
            {HERO.sub[1]}
          </p>
          <div className={styles.pair} id="join">
            <AudienceLink audience="creator" href="/register/creator">Я блогер</AudienceLink>
            <AudienceLink audience="business" href="/register/business">Я бренд</AudienceLink>
          </div>
        </div>
      </section>
    </IntroHeader>
  );
}

function Word({ index }: { index: number }) {
  const offset = HERO.title.slice(0, index).join('').length;
  return (
    <span className={styles.word}>
      {[...HERO.title[index]].map((letter, i) => (
        <span key={i} style={{ animationDelay: (offset + i) * 28 + 'ms' }}>
          {letter}
        </span>
      ))}
    </span>
  );
}
