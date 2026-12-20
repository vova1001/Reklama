'use client';
import { useEffect } from 'react';
export default function AdminBehavior() {
  useEffect(() => {
    void import('../../scripts/admin/common');
    if (document.querySelector('[data-review]')) void import('../../scripts/admin/review');
    if (document.querySelector('[data-lb]')) void import('../../scripts/lightbox');
  }, []);
  return null;
}
