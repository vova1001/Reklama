import App from '../../../features/workspace/App';
import Icon from '../../../shared/ui/Icon';
import { PROVIDERS } from '../../../content/app';
import { fetchAuthConfig } from '../../../lib/auth';
import { requireUser } from '../../../server/session';

export const metadata = { title: 'Настройки — Охват', robots: { index: false } };
export default async function WorkspacePage() {
  const me = await requireUser();

  // Настройки: способы входа, уведомления, тариф, сеансы. Строки одной высоты, состояние — словом справа.

  const cfg = await fetchAuthConfig();
  const has = (p: string) => me.providers.includes(p as (typeof me.providers)[number]);
  const botName = cfg.telegram?.botName ?? '';

  return (
    <>
      <App title="Настройки" page="settings">
        <div className="head">
          <h1>Настройки</h1>
          <button className="btn pill-ghost" type="button" data-logout>
            <Icon name="log-out" size={20} />
            Выйти
          </button>
        </div>

        <section className="sec" aria-labelledby="ways-t">
          <h2 id="ways-t" className="sec-h">
            Вход
          </h2>
          <ul className="rows">
            {PROVIDERS.map((p, index) => (
              <li key={index} data-provider={p.id}>
                <Icon name={p.icon} size={20} />
                <div>
                  <p className="row-t">{p.title}</p>
                  <p className="row-s">
                    {has(p.id)
                      ? p.id === 'email'
                        ? me.user.email
                        : 'Подключён'
                      : p.id !== 'telegram' && !me.user.email
                        ? 'Нужна почта в аккаунте'
                        : p.how}
                  </p>
                </div>
                <span className={`row-v ${has(p.id) ? 'on' : ''}`}>{has(p.id) ? 'Есть' : 'Нет'}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="sec" id="notify" aria-labelledby="notify-t">
          <h2 id="notify-t" className="sec-h">
            Уведомления
          </h2>
          <ul className="rows">
            <li>
              <Icon name="bell-ring" size={20} />
              <div>
                <p className="row-t">Telegram{botName && <span className="row-s"> · @{botName}</span>}</p>
                <p className="row-s">
                  {has('telegram') ? 'Выключить — /stop в боте' : 'Для тех, кто входит через Telegram'}
                </p>
              </div>
              <span className={`row-v ${has('telegram') ? 'on' : ''}`}>
                {has('telegram') ? 'Вкл.' : 'Нет'}
              </span>
            </li>
          </ul>
        </section>

        <section className="sec" id="plan" aria-labelledby="plan-t">
          <h2 id="plan-t" className="sec-h">
            Тариф
          </h2>
          <ul className="rows">
            <li>
              <Icon name="wallet-cards" size={20} />
              <div>
                <p className="row-t">Бесплатный</p>
                <p className="row-s">Больше заданий и выше в ленте — Про и Топ</p>
              </div>
              <a className="row-v lnk" href="/pricing">
                Тарифы
              </a>
            </li>
          </ul>
        </section>

        <section className="sec" aria-labelledby="sess-t">
          <h2 id="sess-t" className="sec-h">
            Сеансы
          </h2>
          <p className="muted">Потеряли телефон или входили с чужого устройства — завершите все сеансы.</p>
          <div className="form-act" style={{ marginTop: 12 }}>
            <button className="btn pill-danger-ol" type="button" data-logout-all>
              <Icon name="monitor-smartphone" size={20} />
              Выйти со всех устройств
            </button>
          </div>
          <p className="ferr" data-err="form" role="alert"></p>
        </section>

        {me.activityEnabled === true && (
          <section className="sec" aria-labelledby="activity-t">
            <h2 id="activity-t" className="sec-h">Журнал действий</h2>
            <p className="muted">
              Для разбора ошибок и защиты аккаунта мы храним в базе 30 дней ваш ID, время, названия
              разделов и результаты операций. Техлид получает зашифрованный архив через Telegram.
              Тексты форм, пароли и поисковые запросы в этот журнал не попадают.
            </p>
          </section>
        )}
      </App>
    </>
  );
}
