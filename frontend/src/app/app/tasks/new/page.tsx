import Editor from '../../../../features/workspace/Editor';
import TaskForm from '../../../../features/editor/TaskForm';
import { fetchCategories, fetchProfiles } from '../../../../lib/auth';
import { requireUser, visitorRequest } from '../../../../server/session';
import { redirect } from 'next/navigation';
export const metadata = { title: 'Новое задание — Охват', robots: { index: false } };
export default async function WorkspacePage() {
  const me = await requireUser();
  const request = await visitorRequest();

  // Новое задание: редактор на весь экран, черновик создаётся с первой правкой.

  if (me.user.mode !== 'business') redirect('/app');
  const [categories, { business }] = await Promise.all([fetchCategories(request), fetchProfiles(request)]);

  return (
    <>
      <Editor title="Новое задание" page="my" only="business">
        <TaskForm task={null} categories={categories} brand={business?.name ?? me.user.name} />
      </Editor>
    </>
  );
}
