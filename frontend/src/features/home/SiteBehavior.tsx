'use client';
import { useEffect } from 'react';
export default function SiteBehavior() {
  useEffect(() => {
    let reported = false;
    const report = () => {
      if (reported) return;
      reported = true;
      void fetch('/api/telemetry/js-error', {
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
