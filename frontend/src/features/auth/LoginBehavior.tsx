'use client';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { initLogin } from '../../scripts/auth';
import type { Mode } from '../../lib/auth';
import { takeGoogleMode } from '../../lib/registration';

interface Props {
  audience?: Mode;
  botId: string | number;
  mode: 'bot' | 'widget' | '';
  children: ReactNode;
}

/** Способы входа становятся доступны только после подключения обработчиков. */
export default function LoginBehavior({ audience, botId, mode, children }: Props) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const form = root.current;
    if (!form || form.dataset.ready) return;
    const pending = takeGoogleMode();
    const hasError = new URLSearchParams(location.search).has('error');
    const intent = audience ?? (hasError ? pending : undefined);
    initLogin(form, intent);
    form.dataset.ready = '1';
    form.querySelectorAll<HTMLButtonElement>('[data-to-email], [data-telegram]').forEach((button) => {
      button.disabled = false;
    });
    if (hasError) {
      history.replaceState(history.state, '', intent ? `/login?as=${intent}` : location.pathname);
    }
  }, []);
  return (
    <div ref={root} data-auth data-telegram-bot={botId} data-telegram-mode={mode}>
      {children}
    </div>
  );
}
