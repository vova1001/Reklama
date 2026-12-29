import Icon from '../../shared/ui/Icon';
// Колокольчик уведомлений в шапке телефона (в левой колонке уведомления — пункт навигации, Nav.astro).
// Бейдж непрочитанных заполняется после загрузки (scripts/app.ts), чтобы страницы не ждали лишний запрос при рендере.

export default function Bell() {
  return (
    <>
      <a className="bell" href="/app/notifications" aria-label="Уведомления" data-tip="Уведомления">
        <Icon name="bell-ring" size={22} />
        <span className="bell-n" data-bell-count hidden></span>
      </a>
    </>
  );
}
