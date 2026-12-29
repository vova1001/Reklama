import { toast } from '../../lib/ui';
document
  .querySelector<HTMLButtonElement>('[data-soon]')
  ?.addEventListener('click', (e) => toast((e.currentTarget as HTMLElement).dataset.soon!));
