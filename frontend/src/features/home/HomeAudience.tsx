'use client';

import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import styles from './Landing.module.css';

type Audience = 'creator' | 'business';

const AudienceContext = createContext<{
  audience: Audience;
  selectAudience: (audience: Audience) => void;
}>({ audience: 'creator', selectAudience: () => {} });

function fromHash(hash: string): Audience | undefined {
  if (hash === '#creators') return 'creator';
  if (hash === '#business') return 'business';
}

export function useHomeAudience() {
  return useContext(AudienceContext);
}

export default function HomeAudience({ children }: { children: ReactNode }) {
  const [audience, setAudience] = useState<Audience>('creator');

  useLayoutEffect(() => {
    function restoreAudience() {
      const hash = window.location.hash;
      const next = fromHash(hash);
      if (!next) return;
      const target = hash.slice(1);
      const needsScroll = !document.getElementById(target)?.getClientRects().length;
      setAudience(next);
      if (needsScroll) {
        requestAnimationFrame(() => document.getElementById(target)?.scrollIntoView());
      }
    }

    restoreAudience();
    window.addEventListener('hashchange', restoreAudience);
    return () => window.removeEventListener('hashchange', restoreAudience);
  }, []);

  function selectAudience(next: Audience) {
    if (next === audience) return;
    if (fromHash(window.location.hash)) {
      history.replaceState(history.state, '', '#steps');
    }
    setAudience(next);
  }

  return (
    <AudienceContext.Provider value={{ audience, selectAudience }}>
      <div className={styles.homeSurface}>{children}</div>
    </AudienceContext.Provider>
  );
}

export function AudienceContent({ creator, business }: { creator: ReactNode; business: ReactNode }) {
  const { audience } = useHomeAudience();
  return audience === 'business' ? business : creator;
}

export function AudienceLink({ audience, href, children }: { audience: Audience; href: string; children: ReactNode }) {
  const { audience: selected } = useHomeAudience();
  return <a href={href} data-selected={audience === selected}>{children}</a>;
}
