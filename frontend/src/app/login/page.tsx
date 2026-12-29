import { redirect } from 'next/navigation';
import { currentUser } from '../../server/session';
import { fetchAuthConfig } from '../../lib/auth';
import Icon from '../../shared/ui/Icon';
import Mark from '../../shared/ui/Mark';
import LoginBehavior from '../../features/auth/LoginBehavior';
import '../../styles/auth.css';

export const metadata = {
  title: 'Вход — Охват',
  description: 'Вход и регистрация в Охвате: через Telegram, Google или по коду из письма.',
  robots: { index: false },
};
const ERRORS: Record<string, string> = {
  google: 'Не получилось войти через Google. Попробуйте ещё раз или выберите другой способ.',
  google_state: 'Вход через Google прервался — страница была открыта слишком долго. Нажмите кнопку ещё раз.',
  google_cancel: 'Вход через Google отменён.',
  google_off: 'Вход через Google сейчас недоступен. Выберите другой способ.',
  consent: 'Чтобы продолжить, нужно согласие на обработку данных.',
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  if (await currentUser()) redirect('/app');
  const cfg = await fetchAuthConfig();
  const code = (await searchParams).error;
  const error = typeof code === 'string' && Object.hasOwn(ERRORS, code) ? ERRORS[code] : '';
  const tg = cfg.telegram;
  const anyMethod = cfg.google || !!tg || cfg.email;
  return (
    <>
      <LoginBehavior botId={tg?.botId ?? ''} mode={tg ? (tg.bot ? 'bot' : 'widget') : ''}>
        <a className="au-mark" href="/" aria-label="Охват — на главную">
          <Mark size={44} />
        </a>

        <div className="au-card">
          <>
            <section data-pane="start" aria-labelledby="t-start">
              <h1 id="t-start">Вход в Охват</h1>
              <p className="au-sub">Без пароля. Один аккаунт — для бизнеса и для автора.</p>
              {error && (
                <p className="note err" role="alert" data-flash>
                  <Icon name="circle-alert" size={20} />
                  {error}
                </p>
              )}
              {anyMethod ? (
                <>
                  <div className="ways">
                    {tg && (
                      <button className="btn way" type="button" data-telegram disabled>
                        <svg className="brand" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
                          <circle cx="12" cy="12" r="12" fill="#2AABEE" />
                          <path
                            fill="#fff"
                            d="M5.4 11.8 16.9 7.4c.5-.2 1 .1.8.9l-2 9.3c-.1.6-.5.8-1 .5l-3-2.2-1.4 1.4c-.2.2-.3.3-.6.3l.2-3.1 5.6-5c.2-.2 0-.3-.3-.1l-6.9 4.3-3-.9c-.6-.2-.6-.6.1-.9z"
                          />
                        </svg>
                        Войти через Telegram
                      </button>
                    )}
                    {cfg.google && (
                      <a className="btn way" href="/api/auth/google/start?consent=1" data-google>
                        <svg className="brand" width="22" height="22" viewBox="0 0 48 48" aria-hidden="true">
                          <path
                            fill="#FFC107"
                            d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
                          />
                          <path
                            fill="#FF3D00"
                            d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
                          />
                          <path
                            fill="#4CAF50"
                            d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"
                          />
                          <path
                            fill="#1976D2"
                            d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
                          />
                        </svg>
                        Войти через Google
                      </a>
                    )}
                    {cfg.email && (
                      <button className="btn way" type="button" data-to-email disabled>
                        <Icon name="mail" size={22} />
                        Войти по почте
                      </button>
                    )}
                  </div>
                  <p className="ferr" data-err="form" role="alert"></p>
                  <p className="au-legal">
                    Продолжая, вы принимаете <a href="/docs/terms">условия сервиса</a> и даёте{' '}
                    <a href="/docs/consent">согласие на обработку персональных данных</a>.
                  </p>
                </>
              ) : (
                <p className="note" role="status">
                  Вход временно недоступен — мы уже разбираемся. Попробуйте через несколько минут.
                </p>
              )}
            </section>

            <section data-pane="email" hidden aria-labelledby="t-email">
              <button className="back" type="button" data-back>
                <Icon name="arrow-left" size={20} />
                Назад
              </button>
              <h2 id="t-email" className="pane-t" tabIndex={-1}>
                Вход по почте
              </h2>
              <p className="pane-s">Пришлём код из 6 цифр.</p>
              <form className="em" noValidate data-email-form>
                <div className="field">
                  <label className="lbl sr-only" htmlFor="email">
                    Почта
                  </label>
                  <input
                    className="inp"
                    id="email"
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    spellCheck={false}
                    maxLength={254}
                    placeholder="name@mail.ru"
                    aria-describedby="email-err"
                    data-input="email"
                  />
                  <p className="ferr" id="email-err" data-err="email" aria-live="polite"></p>
                </div>
                <button className="btn b-d wide" type="submit" data-submit>
                  <span>Получить код</span>
                </button>
                <p className="ferr" data-err="form" role="alert"></p>
              </form>
            </section>

            <section data-pane="code" hidden aria-labelledby="t-code">
              <button className="back" type="button" data-back-email>
                <Icon name="arrow-left" size={20} />
                Другая почта
              </button>
              <h2 id="t-code" className="pane-t" tabIndex={-1}>
                Введите код
              </h2>
              <p className="pane-s">
                Отправили на <b data-sent-to></b>. Код действует 10 минут.
              </p>
              <form noValidate data-code-form>
                <div className="otp" role="group" aria-label="Код из письма" aria-describedby="code-err">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <input
                      key={i}
                      className="inp"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      autoComplete={i === 0 ? 'one-time-code' : 'off'}
                      aria-label={`Цифра ${i + 1} из 6`}
                      data-digit
                    />
                  ))}
                </div>
                <p className="ferr" id="code-err" data-err="code" aria-live="polite"></p>
                <button className="btn b-d wide" type="submit" data-verify>
                  <span>Войти</span>
                </button>
              </form>
              <div className="resend">
                <p data-resend-wait aria-live="polite"></p>
                <button className="lnk-btn" type="button" data-resend hidden>
                  Отправить ещё раз
                </button>
              </div>
              <p className="pane-hint">Письма нет? Проверьте «Спам» или войдите другим способом.</p>
            </section>

            {tg && (
              <section data-pane="tg" hidden aria-labelledby="t-tg">
                <button className="back" type="button" data-back>
                  <Icon name="arrow-left" size={20} />
                  Другой способ
                </button>
                <h2 id="t-tg" className="pane-t" tabIndex={-1}>
                  Подтвердите вход в Telegram
                </h2>
                <p className="pane-s">
                  Откройте бота @{tg.botName} и нажмите «Подтвердить вход» — приложение откроется здесь само.
                </p>
                <a
                  className="btn way tg-open"
                  href={`https://t.me/${tg.botName}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-tg-open
                >
                  <svg className="brand" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="12" cy="12" r="12" fill="#2AABEE" />
                    <path
                      fill="#fff"
                      d="M5.4 11.8 16.9 7.4c.5-.2 1 .1.8.9l-2 9.3c-.1.6-.5.8-1 .5l-3-2.2-1.4 1.4c-.2.2-.3.3-.6.3l.2-3.1 5.6-5c.2-.2 0-.3-.3-.1l-6.9 4.3-3-.9c-.6-.2-.6-.6.1-.9z"
                    />
                  </svg>
                  Открыть Telegram
                </a>
                <p className="wait" data-tg-wait aria-live="polite">
                  <span className="dot" aria-hidden="true"></span>
                  <span data-tg-wait-text>Ждём подтверждения…</span>
                </p>
                <div className="tg-expired" data-tg-expired hidden>
                  <p className="ferr" data-err="tg" role="alert"></p>
                  <button className="btn b-d wide" type="button" data-tg-again>
                    <span>Получить новую ссылку</span>
                  </button>
                </div>
                {tg.bot && (
                  <button className="lnk-btn small" type="button" data-tg-widget>
                    Не открывается? Войти через окно Telegram
                  </button>
                )}
              </section>
            )}
          </>
        </div>
      </LoginBehavior>
    </>
  );
}
