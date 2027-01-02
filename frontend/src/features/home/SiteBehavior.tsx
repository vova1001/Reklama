'use client';
import { useEffect } from 'react';
import { browserSignal } from '../../lib/browser-signal';
export default function SiteBehavior() {
  useEffect(() => {
    let reported = false;
    const report = (event: ErrorEvent | PromiseRejectionEvent) => {
      if (reported) return;
      reported = true;
      const signal = event instanceof ErrorEvent
        ? browserSignal(event.error, false, event.filename, event.lineno, event.colno, window.location.origin)
        : browserSignal(event.reason, true, '', 0, 0, window.location.origin);
      void fetch('/api/telemetry/js-error', {
        headers: { 'X-DealDo-Error': signal }, redirect: 'error',
        method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true,
      }).catch(() => {});
    };
    window.addEventListener('error', report);
    window.addEventListener('unhandledrejection', report);
    void import('../../scripts/site');
    return () => {
      window.removeEventListener('error', report);
      window.removeEventListener('unhandledrejection', report);
    };
  }, []);
  return null;
}
