import Icon from './Icon';
export default function Overlays() {
  return (
    <>
      <dialog className="dlg" data-confirm aria-labelledby="dlg-t" aria-describedby="dlg-s">
        <form method="dialog" className="dlg-card">
          <h2 id="dlg-t" data-confirm-title>
            Подтвердите
          </h2>
          <p id="dlg-s" data-confirm-text></p>
          <div className="dlg-act">
            <button className="btn pill-ghost" value="cancel" type="submit">
              Отмена
            </button>
            <button className="btn pill-danger" value="ok" type="submit" data-confirm-ok>
              Да
            </button>
          </div>
        </form>
      </dialog>
      <div className="toast" role="status" aria-live="polite" data-toast>
        <span data-toast-text></span>
        <button type="button" className="toast-act" hidden data-toast-act>
          <Icon name="undo-2" size={16} />
          <span>Вернуть</span>
        </button>
      </div>
    </>
  );
}
