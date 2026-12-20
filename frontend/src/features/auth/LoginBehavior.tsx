'use client';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { initLogin } from '../../scripts/auth';

interface Props {
  botId: string | number;
  mode: 'bot' | 'widget' | '';
  children: ReactNode;
}

/** Способы входа становятся доступны только после подключения обработчиков. */
export default function LoginBehavior({ botId, mode, children }: Props) {
  const root = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const form = root.current;
    if (!form || form.dataset.ready) return;
    initLogin(form);
    form.dataset.ready = '1';
    form.querySelectorAll<HTMLButtonElement>('[data-to-email], [data-telegram]').forEach((button) => {
      button.disabled = false;
    });
    if (new URLSearchParams(location.search).has('error')) {
      history.replaceState(history.state, '', location.pathname);
    }
  }, []);
  return (
    <main className="au" ref={root} data-auth data-telegram-bot={botId} data-telegram-mode={mode}>
      {children}
    </main>
  );
}
