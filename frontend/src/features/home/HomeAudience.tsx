'use client';

import { createContext, useContext, useLayoutEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import styles from './Landing.module.css';

type Audience = 'creator' | 'business';

const AudienceContext = createContext<{
  audience: Audience;
  selectAudience: (audience: Audience) => void;
}>({ audience: 'creator', selectAudience: () => {} });

function fromHash(hash: string): Audience | undefined {
  if (hash === '#creators' || hash === '#creator-pricing') return 'creator';
  if (hash === '#business' || hash === '#pricing') return 'business';
}

export function useHomeAudience() {
  return useContext(AudienceContext);
}

export default function HomeAudience({ children }: { children: ReactNode }) {
  const [audience, setAudience] = useState<Audience>('creator');
  const [hash, setHash] = useState('');

  useLayoutEffect(() => {
    function restoreAudience() {
      const hash = window.location.hash;
      setHash(hash);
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
      setHash('#steps');
    }
    setAudience(next);
  }

  function selectFromLink(event: MouseEvent<HTMLDivElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!(event.target instanceof Element)) return;
    const href = event.target.closest('a')?.getAttribute('href');
    const next = href && fromHash(href);
    if (next && next !== audience) flushSync(() => setAudience(next));
  }

  return (
    <AudienceContext.Provider value={{ audience, selectAudience }}>
      <div className={styles.homeSurface} data-anchor={hash.slice(1)} onClickCapture={selectFromLink}>{children}</div>
    </AudienceContext.Provider>
  );
}

export function AudienceContent({ creator, business }: { creator: ReactNode; business: ReactNode }) {
  const { audience } = useHomeAudience();
  return audience === 'business' ? business : creator;
}

export function HomeNavLink({ href, children }: { href: string; children: ReactNode }) {
  const { audience } = useHomeAudience();
  const destination = href === '#pricing' && audience === 'creator' ? '#creator-pricing' : href;
  return <a href={destination}>{children}</a>;
}

export function AudienceLink({ audience, href, children }: { audience: Audience; href: string; children: ReactNode }) {
  const { audience: selected } = useHomeAudience();
  return <a href={href} data-selected={audience === selected}>{children}</a>;
}
