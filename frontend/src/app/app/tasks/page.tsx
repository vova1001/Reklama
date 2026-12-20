import App from '../../../features/workspace/App';
import Icon from '../../../shared/ui/Icon';
import TaskItem from '../../../features/listings/TaskItem';
import { fetchMyTasks } from '../../../lib/auth';
import { requireUser, visitorRequest } from '../../../server/session';

export const metadata = { title: 'Мои задания — Охват', robots: { index: false } };
export default async function WorkspacePage() {
  await requireUser();
  const request = await visitorRequest();

  // Мои задания (бизнес): по умолчанию показаны все; фильтры оставляют выбранный статус.
  // Для каждого статуса сохраняются свои действия; пустая секция видна с пометкой.

  const tasks = await fetchMyTasks(request);
  const by = (s: string[]) => (tasks ?? []).filter((t) => s.includes(t.status));
  const sections = [
    { id: 'active', title: 'Активные', items: by(['published', 'pending_review']) },
    { id: 'expired', title: 'Просроченные', items: by(['expired']) },
    { id: 'blocked', title: 'Заблокированные', items: by(['rejected']) },
    { id: 'archived', title: 'Архивные', items: by(['archived']) },
    { id: 'drafts', title: 'Черновики', items: by(['draft', 'changes_requested']) },
  ];

  return (
    <>
      <App title="Мои задания" page="my" only="business">
        <div className="head">
          <h1>Мои задания</h1>
        </div>
        {!tasks ? (
          <div className="empty">
            <Icon name="circle-alert" size={32} />
            <h2>Не загрузилось</h2>
            <p>Обновите страницу через минуту.</p>
          </div>
        ) : tasks.length === 0 ? (
          <div className="empty" data-empty>
            <Icon name="inbox" size={32} />
            <h2>Заданий нет</h2>
            <p>Черновик сохраняется сам, пока вы заполняете.</p>
            <a className="btn pill-emerald" href="/app/tasks/new">
              <Icon name="plus" size={20} />
              Создать задание
            </a>
          </div>
        ) : (
          <div data-my className="tasks-board">
            <div className="tasks-board-head">
              <h2>Все задания</h2>
              <a className="btn pill-emerald" href="/app/tasks/new">
                <Icon name="plus" size={18} />
                Создать задание
              </a>
            </div>
            <div className="filt my-filt" role="group" aria-label="Фильтр по статусу" data-filter>
              <button type="button" aria-pressed="true" data-f="">
                Все
              </button>
              {sections.map((s, index) => (
                <button key={index} type="button" className={`is-${s.id}`} aria-pressed="false" data-f={s.id}>
                  {s.title}
                </button>
              ))}
            </div>
            {sections.map((s, index) => (
              <section key={index} className={`mysec is-${s.id}`} data-sec-list={s.id}>
                <div className="mysec-top">
                  <h2 className="mysec-h">{s.title}</h2>
                </div>
                {s.items.length === 0 ? (
                  <p className="mysec-none">Пока пусто</p>
                ) : (
                  <div className="list">
                    {s.items.map((t, index) => (
                      <TaskItem key={index} task={t} own>
                        <div className="it-act">
                          {t.status === 'published' && (
                            <>
                              <a className="btn pill-text" href={`/app/task/${t.id}`}>
                                <Icon name="eye" size={18} />В ленте
                              </a>
                              <button className="btn pill-text" type="button" data-archive={t.id}>
                                <Icon name="archive" size={18} />В архив
                              </button>
                            </>
                          )}
                          {t.status === 'pending_review' && (
                            <button className="btn pill-text" type="button" data-withdraw={t.id}>
                              <Icon name="undo-2" size={18} />В черновик
                            </button>
                          )}
                          {t.status === 'expired' && (
                            <>
                              <button className="btn pill-text" type="button" data-republish={t.id}>
                                <Icon name="refresh-cw" size={18} />
                                Опубликовать снова
                              </button>
                              <button className="btn pill-text" type="button" data-archive={t.id}>
                                <Icon name="archive" size={18} />В архив
                              </button>
                            </>
                          )}
                          {t.status === 'rejected' && (
                            <>
                              <a className="btn pill-text" href={`/app/tasks/${t.id}`}>
                                <Icon name="pencil" size={18} />
                                Изменить
                              </a>
                              <button className="btn pill-text" type="button" data-archive={t.id}>
                                <Icon name="archive" size={18} />В архив
                              </button>
                              <button className="btn pill-text" type="button" data-delete={t.id}>
                                <Icon name="trash-2" size={18} />
                                Удалить
                              </button>
                            </>
                          )}
                          {t.status === 'archived' && (
                            <>
                              <button className="btn pill-text" type="button" data-unarchive={t.id}>
                                <Icon name="archive-restore" size={18} />
                                Вернуть из архива
                              </button>
                              <button className="btn pill-text" type="button" data-delete={t.id}>
                                <Icon name="trash-2" size={18} />
                                Удалить
                              </button>
                            </>
                          )}
                          {(t.status === 'draft' || t.status === 'changes_requested') && (
                            <>
                              <a className="btn pill-text" href={`/app/tasks/${t.id}`}>
                                <Icon name="pencil" size={18} />
                                Изменить
                              </a>
                              <button className="btn pill-text" type="button" data-delete={t.id}>
                                <Icon name="trash-2" size={18} />
                                Удалить
                              </button>
                            </>
                          )}
                        </div>
                      </TaskItem>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>
        )}
      </App>
    </>
  );
}
