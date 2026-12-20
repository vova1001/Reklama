import App from '../../../features/workspace/App';
import Icon from '../../../shared/ui/Icon';
import { fetchNotifications, type Notice } from '../../../lib/auth';
import { when } from '../../../lib/admin';
import { requireUser, visitorRequest } from '../../../server/session';

export const metadata = { title: 'Уведомления — Охват', robots: { index: false } };
export default async function WorkspacePage() {
  await requireUser();
  const request = await visitorRequest();

  // Уведомления: решения модератора (опубликовано / отклонено с причиной / на доработку с замечаниями), смена роли
  // и ссылка, где поправить. Открытие списка помечает всё прочитанным; непрочитанные подсвечены.

  const r = await fetchNotifications(request, 50);
  const items: Notice[] = r?.items ?? [];

  const ACT: Record<string, { t: string; icon: string; cls: string }> = {
    approve: { t: 'Опубликовано', icon: 'check', cls: 'is-ok' },
    reject: { t: 'Отклонено', icon: 'circle-alert', cls: 'is-err' },
    rework: { t: 'Вернуто на доработку', icon: 'pencil', cls: 'is-warn' },
    role: { t: 'Роль изменена', icon: 'user-round', cls: 'is-ok' },
  };
  const kindOf = (k: string) =>
    k === 'role'
      ? 'Аккаунт'
      : k.startsWith('card')
        ? 'Анкета'
        : k.startsWith('page')
          ? 'Страница'
          : 'Задание';

  return (
    <>
      <App title="Уведомления" page="notifications">
        <div className="head">
          <h1>Уведомления</h1>
        </div>
        {items.length === 0 ? (
          <div className="empty">
            <Icon name="inbox" size={32} />
            <h2>Пока пусто</h2>
            <p>Решения по заданиям, анкете и странице — здесь. Обычно проверяем в течение дня.</p>
            <a className="btn pill-ghost" href="/app">
              В ленту
            </a>
          </div>
        ) : (
          <ul className="ntf" data-notifications>
            {items.map((n) => {
              const a = ACT[n.action] ?? ACT.approve;
              return (
                <li className={`ntf-it ${n.readAt ? '' : 'is-new'}`}>
                  <a className="ntf-lnk" href={n.path || '/app'}>
                    <span className={`ntf-ic ${a.cls}`}>
                      <Icon name={a.icon} size={20} />
                    </span>
                    <span className="ntf-b">
                      <span className="ntf-t">
                        <b>{a.t}</b> · {kindOf(n.kind)}
                        {n.title ? ` «${n.title}»` : ''}
                      </span>
                      {n.reason && <span className="ntf-r">{n.reason}</span>}
                      <span className="muted">{when(n.createdAt)}</span>
                    </span>
                    <Icon name="chevron-right" size={20} className="ntf-go" />
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </App>
    </>
  );
}
