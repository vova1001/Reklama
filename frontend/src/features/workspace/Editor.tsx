import App from '../../features/workspace/App';
import type { Page } from '../../content/app';
import type { Mode } from '../../lib/auth';
// Редактор задания и анкеты: та же оболочка приложения (навигация слева, на телефоне — снизу), над колонкой —
// тонкая панель формы (✕, «Правка / Как увидят», сохранение, «Осталось…», «Опубликовать»), колонка шире обычной.

interface Props {
  title: string;
  page: Page;
  only: Mode;
}
export default function Editor(props: Props & { children?: React.ReactNode }) {
  const { title, page, only } = props;

  return (
    <>
      <App title={title} page={page} only={only} wide="editor">
        {props.children}
      </App>
    </>
  );
}
