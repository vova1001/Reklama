import Icon from '../../shared/ui/Icon';
import { COMPLAINT_REASONS } from '../../content/app';
// «Пожаловаться» на задание, анкету или профиль: свой диалог — причина (одна из списка), комментарий по желанию
// (для «Другое» — обязателен). Отправка — POST /api/complaints.

interface Props {
  subject: 'task' | 'creator_card' | 'user';
  id: number;
}
export default function Complain(props: Props & { children?: React.ReactNode }) {
  const { subject, id } = props;
  const dlgId = `cmp-${subject}-${id}`;

  return (
    <>
      <button className="btn pill-text cmp-btn" type="button" data-complain={dlgId}>
        <Icon name="flag" size={18} />
        Пожаловаться
      </button>
      <dialog
        className="dlg"
        id={dlgId}
        aria-labelledby={`${dlgId}-t`}
        data-complain-dlg
        data-subject={subject}
        data-id={id}
      >
        <form className="dlg-card" method="dialog" noValidate>
          <h2 id={`${dlgId}-t`}>Что не так?</h2>
          <div className="cmp-reasons" role="radiogroup" aria-label="Причина">
            {COMPLAINT_REASONS.map((r, i) => (
              <button
                key={i}
                type="button"
                className="cmp-r"
                role="radio"
                aria-checked="false"
                tabIndex={i === 0 ? 0 : -1}
                data-reason={r.id}
              >
                {r.title}
              </button>
            ))}
          </div>
          <p className="ferr" data-err="reason" role="alert"></p>
          <label className="lbl" htmlFor={`${dlgId}-c`}>
            Комментарий <span className="muted">по желанию</span>
          </label>
          <textarea
            className="inp cmp-c"
            id={`${dlgId}-c`}
            name="comment"
            maxLength={1000}
            rows={3}
            data-input="comment"
          ></textarea>
          <p className="ferr" data-err="comment" role="alert"></p>
          <div className="dlg-act">
            <button className="btn pill-ghost" type="button" value="cancel" data-cmp-cancel>
              Отмена
            </button>
            <button className="btn pill-dark" type="button" data-cmp-send>
              Отправить
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
