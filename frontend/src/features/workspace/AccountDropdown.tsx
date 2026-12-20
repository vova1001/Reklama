'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { api } from '../../lib/client';
import { toast } from '../../lib/ui';

interface Props {
  id: string;
  up: boolean;
  trigger: ReactNode;
  children: ReactNode;
  logoutIcon: ReactNode;
}

export default function AccountDropdown({ id, up, trigger, children, logoutIcon }: Props) {
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  function items() {
    return Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
  }

  useEffect(() => {
    if (!open) return;
    items()
      .at(up ? -1 : 0)
      ?.focus();
    function outside(event: PointerEvent) {
      const target = event.target as Node;
      if (!button.current?.contains(target) && !menu.current?.contains(target)) setOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open, up]);

  function navigate(event: KeyboardEvent) {
    if (event.key === 'Tab') {
      setOpen(false);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      button.current?.focus();
      return;
    }
    const list = items();
    const current = list.indexOf(document.activeElement as HTMLElement);
    const next = { ArrowDown: current + 1, ArrowUp: current - 1, Home: 0, End: list.length - 1 }[event.key];
    if (next === undefined || !list.length) return;
    event.preventDefault();
    list[(next + list.length) % list.length].focus();
  }

  async function logout() {
    setBusy(true);
    const result = await api<void>('POST', '/api/auth/logout');
    if (result.ok) return location.assign('/');
    setBusy(false);
    toast(result.error.message);
  }

  return (
    <div className={up ? 'acc is-up' : 'acc'}>
      <button
        ref={button}
        disabled={!ready}
        className="acc-btn"
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        aria-label="Аккаунт"
        data-menu-btn
        data-tip="Аккаунт"
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {trigger}
      </button>
      <div
        ref={menu}
        className="mm"
        id={id}
        role="menu"
        aria-label="Аккаунт"
        hidden={!open}
        data-menu
        onKeyDown={navigate}
      >
        {children}
        <button
          className="mm-it mm-out"
          type="button"
          role="menuitem"
          tabIndex={-1}
          disabled={busy}
          onClick={logout}
        >
          {logoutIcon}Выйти
        </button>
      </div>
    </div>
  );
}
