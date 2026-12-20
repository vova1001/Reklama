import Icon from '../../shared/ui/Icon';
// Тонкая панель редактора: ✕ (закрыть, черновик сохранится), «Правка / Как увидят», сохранение, «Опубликовать».
// Под кнопкой — «Осталось: …» (заполняет scripts/editor.ts; каждое слово ведёт к полю).

interface Props {
  close: string;
  state: string;
}
export default function EditorBar(props: Props & { children?: React.ReactNode }) {
  const { close, state } = props;

  return (
    <>
      <header className="ebar">
        <div className="ebar-in">
          <a className="ibtn ebar-x" href={close} aria-label="Закрыть" data-close>
            <Icon name="x" size={22} />
          </a>
          <p className="ed-state" data-state aria-live="polite">
            {state}
          </p>
          <div className="tabs ed-tabs" role="tablist" aria-label="Вид">
            <button type="button" role="tab" aria-selected="true" data-view="edit" aria-label="Правка">
              <Icon name="pencil" size={16} />
              <span>Правка</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected="false"
              tabIndex={-1}
              data-view="preview"
              aria-label="Как увидят"
            >
              <Icon name="eye" size={16} />
              <span>Как увидят</span>
            </button>
          </div>
          <p className="ebar-left" data-left hidden></p>
          <button className="btn pill-emerald ebar-go" type="button" data-submit>
            Опубликовать
          </button>
        </div>
      </header>
    </>
  );
}
