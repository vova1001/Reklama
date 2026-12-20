'use client';
import { useEffect } from 'react';
export default function SiteBehavior() {
  useEffect(() => {
    void import('../../scripts/site');
  }, []);
  return null;
}
