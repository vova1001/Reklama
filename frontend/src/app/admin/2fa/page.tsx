import Admin from '../../../features/admin/Admin';
import Icon from '../../../shared/ui/Icon';
import { requireStaff } from '../../../server/session';
export const metadata = { title: 'Двухфакторная защита — админка Охвата', robots: { index: false } };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { adm } = await requireStaff(null);
  const tf = adm.twoFactor;
  const mode = !tf.enabled ? 'setup' : tf.verified ? 'done' : 'verify';
  const next = (await searchParams).next;
  const safeNext = typeof next === 'string' && /^\/admin(?:\/[a-zA-Z0-9_-]+)*$/.test(next) ? next : '/admin';
  return (
    <Admin page="2fa">
      <div className="tfa" data-tfa={mode} data-next={safeNext}>
        <h1>{mode === 'setup' ? 'Настройте вход по коду' : 'Подтвердите вход'}</h1>
        {mode === 'setup' && (
          <>
            <p className="sub">
              Админка открывается только с кодом из приложения: Google Authenticator, Яндекс Ключ, 1Password и
              т. п.
            </p>
            <div data-step="start">
              <button className="btn pill-emerald" type="button" style={{ marginTop: 20 }} data-tfa-start>
                <Icon name="shield-check" size={18} />
                Начать настройку
              </button>
            </div>
            <div data-step="scan" hidden>
              <p className="muted" style={{ marginTop: 16 }}>
                1. Отсканируйте QR-код в приложении или введите ключ вручную.
              </p>
              <img className="tfa-qr" alt="QR-код для приложения" data-tfa-qr width="216" height="216" />
              <p className="tfa-key" data-tfa-key></p>
              <form className="form" data-tfa-confirm noValidate>
                <div className="field">
                  <label className="lbl" htmlFor="tfa-code">
                    2. Код из приложения
                  </label>
                  <input
                    className="inp otp-one"
                    id="tfa-code"
                    name="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    data-input="code"
                    required
                  />
                  <p className="ferr" data-err="code" role="alert"></p>
                </div>
                <button className="btn pill-emerald" type="submit">
                  Включить
                </button>
              </form>
            </div>
            <div data-step="codes" hidden>
              <p className="banner is-ok" role="status">
                <Icon name="check" size={20} />
                Защита включена.
              </p>
              <p className="muted" style={{ marginTop: 16 }}>
                Резервные коды — на случай, если телефона не будет под рукой. Каждый работает один раз.
                Сохраните их сейчас — больше их не покажем.
              </p>
              <div className="codes" data-tfa-codes></div>
              <a className="btn pill-emerald" style={{ marginTop: 20 }} href={safeNext}>
                Я сохранил коды — в админку
              </a>
            </div>
          </>
        )}
        {mode === 'verify' && (
          <>
            <p className="sub">Введите код из приложения. Подтверждение действует 12 часов.</p>
            <form className="form" data-tfa-verify noValidate>
              <div className="field">
                <label className="lbl" htmlFor="tfa-code">
                  Код из приложения или резервный код
                </label>
                <input
                  className="inp otp-one"
                  id="tfa-code"
                  name="code"
                  autoComplete="one-time-code"
                  maxLength={11}
                  data-input="code"
                  autoFocus
                  required
                />
                <p className="ferr" data-err="code" role="alert"></p>
              </div>
              <button className="btn pill-emerald" type="submit">
                Подтвердить
              </button>
            </form>
          </>
        )}
        {mode === 'done' && (
          <>
            <p className="sub">Вход подтверждён. Резервных кодов осталось: {tf.backupLeft}.</p>
            <a className="btn pill-emerald" style={{ marginTop: 20 }} href={safeNext}>
              В админку
            </a>
          </>
        )}
      </div>
    </Admin>
  );
}
