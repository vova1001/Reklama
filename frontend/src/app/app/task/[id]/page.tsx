import App from '../../../../features/workspace/App';
import Icon from '../../../../shared/ui/Icon';
import TaskPage from '../../../../features/listings/TaskPage';
import Complain from '../../../../features/workspace/Complain';
import { fetchPublicTask } from '../../../../lib/auth';
import { requireUser, visitorRequest } from '../../../../server/session';
import { notFound } from 'next/navigation';
export const metadata = { title: 'Задание — Охват', robots: { index: false } };
export default async function WorkspacePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const request = await visitorRequest();

  // Страница задания из ленты: полностью расписанный кейс и «Откликнуться» (пока без сделок — сообщение).

  const id = Number((await params).id);
  const task = Number.isSafeInteger(id) && id > 0 ? await fetchPublicTask(request, id) : null;
  if (!task) notFound();

  return (
    <>
      <App title={task?.title || 'Задание'} page="feed">
        <a className="btn pill-text back-lnk" href="/app">
          <Icon name="arrow-left" size={18} />
          Лента
        </a>
        {!task ? (
          <div className="empty">
            <Icon name="inbox" size={32} />
            <h2>Задание не найдено</h2>
            <p>Возможно, его сняли с публикации.</p>
            <a className="btn pill-ghost" href="/app">
              В ленту
            </a>
          </div>
        ) : (
          <TaskPage task={task}>
            <div className="cta">
              <button
                className="btn pill-emerald"
                type="button"
                data-soon="Отклики появятся в ближайшем обновлении"
              >
                <Icon name="send" size={18} />
                Откликнуться
              </button>
            </div>
            <Complain subject="task" id={task.id} />
          </TaskPage>
        )}
      </App>
    </>
  );
}
