import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import design from '../home/Design.module.css';
import '../../styles/auth.css';

export default async function AuthFrame({ children }: { children: ReactNode }) {
  const dark = (await cookies()).get('deal-theme')?.value === 'dark';
  return (
    <main className={`au ${design.theme}`} data-theme={dark ? 'dark' : 'light'}>
      <a className="au-mark" href="/" aria-label="DealDo — на главную">
        <img src="/deal-do.svg" alt="" width="130" height="30" />
      </a>
      <div className="au-card">{children}</div>
    </main>
  );
}
