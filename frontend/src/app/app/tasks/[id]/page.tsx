import App from '../../../../features/workspace/App';
import Editor from '../../../../features/workspace/Editor';
import Icon from '../../../../shared/ui/Icon';
import TaskForm from '../../../../features/editor/TaskForm';
import TaskPage from '../../../../features/listings/TaskPage';
import ReviewNote from '../../../../features/workspace/ReviewNote';
import { STATUS } from '../../../../content/app';
import { fetchCategories, fetchProfiles, fetchTask } from '../../../../lib/auth';
import { requireUser, visitorRequest } from '../../../../server/session';
import { notFound } from 'next/navigation';
import { toSearchParams, type Query } from '../../../../server/query';
export const metadata = { title: 'Задание — Охват', robots: { index: false } };
export default async function WorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Query>;
}) {
  const me = await requireUser();
  const request = await visitorRequest();
  const query = toSearchParams(await searchParams);
  // Своё задание: черновик, отклонённое и «на доработке» — редактор на весь экран; на проверке и опубликованное —
  // как увидят авторы и статус. Опубликованное меняется без снятия: «Изменить» (?edit=1) — правка, пока её не
  // проверят, авторы видят прежнюю версию; «Снять с публикации» — в черновик.

  const id = Number((await params).id);
  const task = Number.isSafeInteger(id) && id > 0 ? await fetchTask(request, id) : null;
  if (!task) notFound();
  const rev = task?.revision ?? null;
  const revEditable = !rev || rev.status !== 'pending_review';
  const editRevision = !!task && task.status === 'published' && query.get('edit') === '1' && revEditable;
  const editable =
    !!task &&
    (task.status === 'draft' ||
      task.status === 'rejected' ||
      task.status === 'changes_requested' ||
      editRevision);
  const [categories, { business }] = editable
    ? await Promise.all([fetchCategories(request), fetchProfiles(request)])
    : [{ common: [], own: [] }, await fetchProfiles(request)];
  const brand = business?.name ?? me.user.name;
  const t = task!;
  // в редакторе правки — новая версия (если начата), иначе опубликованная
  const formTask =
    editRevision && rev
      ? { ...rev.task, id: t.id, status: t.status, reviewNotes: t.reviewNotes, updatedAt: t.updatedAt }
      : t;
  const sent = query.get('sent') === '1';

  return (
    <>
      {editable ? (
        <Editor title={t.title || 'Задание'} page="my" only="business">
          <TaskForm
            task={formTask}
            categories={categories}
            brand={brand}
            revision={editRevision ? rev : null}
          />
        </Editor>
      ) : (
        <App title={task?.title || 'Задание'} page="my" only="business">
          {!task ? (
            <div className="empty">
              <Icon name="inbox" size={32} />
              <h2>Задание не найдено</h2>
              <p>Возможно, его удалили.</p>
              <a className="btn pill-ghost" href="/app/tasks">
                Мои задания
              </a>
            </div>
          ) : (
            <div data-view-task>
              <div className="head">
                <a className="btn pill-text back-lnk" href="/app/tasks">
                  <Icon name="arrow-left" size={18} />
                  Мои задания
                </a>
                <span className="st" data-s={t.status} data-status-label>
                  {STATUS[t.status]}
                </span>
              </div>
              {t.status === 'pending_review' && (
                <p className="banner" role="status">
                  {sent ? 'Отправлено. ' : ''}Проверим и опубликуем — обычно в течение дня.
                </p>
              )}
              {t.status === 'expired' && (
                <p className="banner" role="status">
                  <Icon name="clock" size={20} />
                  Срок публикации прошёл — задания нет в ленте. Верните в черновик, чтобы продлить.
                </p>
              )}
              {t.status === 'published' && sent && !rev && (
                <p className="banner is-ok" role="status">
                  <Icon name="check" size={20} />
                  Опубликовано — авторы уже видят задание в ленте.
                </p>
              )}
              {rev?.status === 'pending_review' && (
                <p className="banner" role="status" data-revision="pending">
                  <Icon name="clock" size={20} />
                  {sent ? 'Изменения отправлены. ' : ''}Изменения на проверке — пока авторы видят прежнюю
                  версию.
                </p>
              )}
              {rev?.status === 'draft' && (
                <p className="banner" role="status" data-revision="draft">
                  <Icon name="pencil" size={20} />
                  Есть неотправленные изменения.
                </p>
              )}
              {rev && (
                <ReviewNote status={rev.status} reason={rev.rejectReason} notes={t.reviewNotes} revision />
              )}
              <TaskPage task={{ ...t, brand }} />
              <div className="ed-bar is-plain">
                {t.status === 'published' ? (
                  <>
                    {revEditable && (
                      <a className="btn pill-dark" href={`/app/tasks/${t.id}?edit=1`} data-edit>
                        <Icon name="pencil" size={18} />
                        {rev ? 'Продолжить правку' : 'Изменить'}
                      </a>
                    )}
                    {rev && (
                      <button className="btn pill-ghost" type="button" data-discard={t.id}>
                        <Icon name="undo-2" size={18} />
                        Отменить изменения
                      </button>
                    )}
                    <button className="btn pill-text" type="button" data-withdraw={t.id} data-published="1">
                      Снять с публикации
                    </button>
                  </>
                ) : (
                  <>
                    <p className="ed-state">Нужно поправить?</p>
                    <button className="btn pill-ghost" type="button" data-withdraw={t.id}>
                      <Icon name="undo-2" size={18} />В черновик
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </App>
      )}
    </>
  );
}
