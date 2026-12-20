import Icon from '../../shared/ui/Icon';
import { FIELD_TITLE } from '../../content/app';
// Что сказал модератор: отказ (причина) или «на доработку» (замечания по полям — слова ведут к полю в редакторе).
// revision — это про правку опубликованного (опубликованная версия видна всем).

interface Props {
  status?: string | null;
  reason?: string;
  notes?: Record<string, string> | null;
  revision?: boolean;
}
export default function ReviewNote(props: Props & { children?: React.ReactNode }) {
  const { status, reason = '', notes, revision = false } = props;
  const list = Object.entries(notes ?? {});
  const what = revision ? 'Изменения' : '';

  return (
    <>
      {status === 'rejected' && (
        <p className="banner is-err" role="note">
          <Icon name="circle-alert" size={20} />
          <span>
            <b>{revision ? 'Изменения отклонены.' : 'Отклонено.'}</b> {reason}
          </span>
        </p>
      )}
      {status === 'changes_requested' && list.length > 0 && (
        <div className="banner is-err" role="note" data-review-notes>
          <Icon name="circle-alert" size={20} />
          <div>
            <p>
              <b>{what ? 'Изменения нужно поправить' : 'Нужно поправить'}</b>
            </p>
            <ul className="notes-l">
              {list.map(([f, n], index) => (
                <li key={index}>
                  <b>{FIELD_TITLE[f] ?? f}</b>: {n}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
