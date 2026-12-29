'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import type { components } from '../lib/api.gen';
import { observePage } from '../lib/activity';
import { api } from '../lib/client';

export default function PageActivity({ userId }: { userId: number }) {
  const pathname = usePathname();
  const last = useRef<string | null>(null);
  useEffect(() => observePage(pathname, last, async (view, delayed) => {
    if (delayed) {
      // Пока вкладка была скрыта, в другом окне могли сменить аккаунт.
      const current = await api<components['schemas']['Me']>('GET', '/api/me');
      if (!current.ok || !current.data?.activityEnabled || current.data.user.id !== userId ||
          document.visibilityState !== 'visible' || window.location.pathname !== pathname) return;
    }
    await api<void>('POST', '/api/me/activity/page', view);
  }), [pathname, userId]);
  return null;
}
