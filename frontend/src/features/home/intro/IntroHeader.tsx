'use client';
import { useEffect, useRef, useState } from 'react';
import { HERO } from '../../../content/home';
import { HomeNavLink } from '../HomeAudience';
import styles from './Intro.module.css';

export default function IntroHeader({
  account,
  initialDark,
  children,
}: {
  account: string | null;
  initialDark: boolean;
  children: React.ReactNode;
}) {
  const [dark, setDark] = useState(initialDark);
  const root = useRef<HTMLElement>(null);
  const burger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
    const wide = matchMedia('(min-width: 1120px)');
    const close = () => setOpen(false);
    wide.addEventListener('change', close);
    return () => wide.removeEventListener('change', close);
  }, []);

  useEffect(() => {
    if (!open) return;
    function outside(e: PointerEvent) {
      if (e.target instanceof Node && !root.current?.contains(e.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  function switchTheme() {
    const theme = dark ? 'light' : 'dark';
    setDark(!dark);
    document.cookie =
      'deal-theme=' +
      theme +
      '; Path=/; Max-Age=31536000; SameSite=Lax' +
      (location.protocol === 'https:' ? '; Secure' : '');
  }

  return (
    <div data-intro data-theme={dark ? 'dark' : 'light'} className={styles.screen}>
      <header
        ref={root}
        className={styles.header}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && open) {
            setOpen(false);
            burger.current?.focus();
          }
        }}
        onBlur={(e) => {
          if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
        }}
      >
        <a href="/" aria-label="deal do" className={styles.logo}>
          <img src="/deal-do.svg" alt="" width="104" height="24" />
        </a>
        <div className={styles.actions}>
          <div className={styles.pair}>
            {account ? (
              <a data-me href="/app" title={account}>
                Кабинет
              </a>
            ) : (
              <a data-login href="/login">
                Войти
              </a>
            )}
            <a href="#join">Присоединиться</a>
          </div>
          <button
            type="button"
            className={styles.toggle}
            data-theme-toggle
            aria-label="Тёмная тема"
            aria-pressed={dark}
            disabled={!ready}
            onClick={switchTheme}
          />
          <button
            type="button"
            ref={burger}
            data-home-burger
            disabled={!ready}
            className={styles.burger}
            aria-label={open ? 'Закрыть меню' : 'Меню'}
            aria-expanded={open}
            aria-controls="deal-navigation"
            onClick={() => setOpen(!open)}
          />
        </div>
        <nav
          id="deal-navigation"
          data-home-menu
          data-open={open}
          aria-label="Навигация"
          onClick={() => setOpen(false)}
        >
          {HERO.nav.map(([label, href]) => (
            <HomeNavLink key={href} href={href}>{label}</HomeNavLink>
          ))}
          <a className={styles.joinMobile} href="#join">
            Присоединиться
          </a>
        </nav>
      </header>
      {children}
    </div>
  );
}
