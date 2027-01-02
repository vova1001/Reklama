import { api } from '../../lib/client';
// Списком ознакомились — всё прочитанным; бейдж у колокольчика сбросится при следующей загрузке страницы.
api('POST', '/api/me/notifications/read').then(() => {
  document.querySelectorAll('[data-bell-count]').forEach((el) => el.setAttribute('hidden', ''));
});
