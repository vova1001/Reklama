'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { observePage } from '../lib/activity';
import { api } from '../lib/client';

export default function PageActivity() {
  const pathname = usePathname();
  const last = useRef<string | null>(null);
  useEffect(() => observePage(pathname, last, (view) => {
    void api<void>('POST', '/api/me/activity/page', view);
  }), [pathname]);
  return null;
}
