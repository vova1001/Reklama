import Admin from '../../../features/admin/Admin';
import Icon from '../../../shared/ui/Icon';
import { adminGet, type AdminSettings } from '../../../lib/admin';
import { requireStaff } from '../../../server/session';

export const metadata = { title: 'Настройки — админка Охвата', robots: { index: false } };
export default async function Page() {
  const { adm, request } = await requireStaff('settings');

  // Настройки (только администратор): режим проверки — «автоматически» (сразу публикуется) или «вручную» (ждёт
  // модератора). Хранится в базе; MODERATION_MODE — значение по умолчанию. Свои резервные коды 2FA — новые.

  const r = adm.permissions.includes('settings')
    ? await adminGet<AdminSettings>(request, '/api/admin/settings')
    : null;
  const s = r && r.ok ? r.data : null;
  const MODE = { auto: 'Автоматически — сразу публикуется', manual: 'Вручную — ждёт модератора' };

  return (
    <Admin page="settings">
      <div className="head">
        <h1>Настройки</h1>
      </div>
      {s && (
        <section className="sec">
          <h2 className="sec-h">Проверка заданий и анкет</h2>
          <p className="muted">По умолчанию (MODERATION_MODE): {MODE[s.moderationDefault]}.</p>
          <form className="acts" data-act="PUT /api/admin/settings" data-ask-mode noValidate>
            {(['manual', 'auto'] as const).map((m, index) => (
              <button
                key={index}
                className={`btn ${s.moderationMode === m ? 'pill-dark' : 'pill-ghost'}`}
                type="submit"
                name="moderationMode"
                value={m}
                aria-pressed={s.moderationMode === m ? 'true' : 'false'}
                data-ask={s.moderationMode === m ? undefined : `Переключить режим?|${MODE[m]}.|Переключить`}
              >
                {s.moderationMode === m && <Icon name="check" size={18} />}
                {MODE[m]}
              </button>
            ))}
          </form>
        </section>
      )}
      <section className="sec">
        <h2 className="sec-h">Двухфакторная защита</h2>
        <p className="muted">
          Резервных кодов осталось: {adm.twoFactor.backupLeft}. Новые коды заменят прежние.
        </p>
        <form
          className="acts"
          data-act="POST /api/admin/2fa/backup-codes"
          data-codes
          data-ask="Выдать новые коды?|Прежние перестанут действовать.|Выдать"
          noValidate
        >
          <button className="btn pill-ghost" type="submit">
            <Icon name="key-round" size={18} />
            Новые резервные коды
          </button>
        </form>
        <div className="codes" data-codes-out hidden></div>
      </section>
    </Admin>
  );
}
