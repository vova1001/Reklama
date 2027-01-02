'use client';
import { useEffect } from 'react';
import { takeGoogleMode } from '../../lib/registration';

const enhancements: [string, () => Promise<unknown>][] = [
  ['[data-app]', () => import('../../scripts/app')],
  ['[data-page-editor]', () => import('../../scripts/page-editor')],
  ['[data-editor]', () => import('../../scripts/editor')],
  ['[data-avatar]', () => import('../../scripts/avatar')],
  ['[data-filters]', () => import('../../scripts/feed')],
  ['[data-my]', () => import('../../scripts/my-tasks')],
  ['[data-complain]', () => import('../../scripts/complain')],
  ['[data-lb]', () => import('../../scripts/lightbox')],
  ['[data-page="notifications"]', () => import('./notifications')],
  ['[data-view-page]', () => import('./page')],
  ['[data-card-page]', () => import('./card')],
  ['[data-task-page]', () => import('./manage-task')],
  ['[data-soon]', () => import('./coming-soon')],
];

export default function WorkspaceBehavior() {
  useEffect(() => {
    if (location.pathname === '/app') {
      const mode = takeGoogleMode();
      if (mode) return location.replace(`/register/${mode}`);
    }
    for (const [selector, load] of enhancements) if (document.querySelector(selector)) void load();
  }, []);
  return null;
}
