import ProfileTopics from '../../../features/workspace/ProfileTopics';
import CreatorProfileForm from '../../../features/workspace/CreatorProfileForm';
import App from '../../../features/workspace/App';
import Icon from '../../../shared/ui/Icon';
import Avatar from '../../../shared/ui/Avatar';
import PageForm from '../../../features/editor/PageForm';
import { fetchCategories, fetchMyPage, fetchProfiles } from '../../../lib/auth';
import { requireUser, visitorRequest } from '../../../server/session';

import { toSearchParams, type Query } from '../../../server/query';
export const metadata = { title: 'Профиль — Охват', robots: { index: false } };
export default async function WorkspacePage({ searchParams }: { searchParams: Promise<Query> }) {
  const me = await requireUser();
  const request = await visitorRequest();
  const query = toSearchParams(await searchParams);
  // Обе анкеты редактируются здесь. Публичная страница соответствует текущему режиму.

  const u = me.user;
  const businessMode = u.mode === 'business';
  const [profiles, pageResult, categories] = await Promise.all([
    fetchProfiles(request),
    fetchMyPage(request, u.mode),
    fetchCategories(request),
  ]);
  const business = profiles.business;
  const page = pageResult?.page ?? null;
  const creator = profiles.creator;

  return (
    <>
      <App title="Профиль" page="profile">
        <div className={businessMode ? 'biz-profile' : undefined}>
          <div className="head">
            <h1>{businessMode ? 'Профиль компании' : 'Профиль'}</h1>
            <button className="btn pill-ghost" type="button" data-logout>
              <Icon name="log-out" size={18} />
              Выйти
            </button>
          </div>

          <section className="sec" aria-labelledby="basics-t">
            <div className="who">
              <div
                className="ava-up"
                data-avatar
                data-photo={u.avatarUrl.startsWith('/media/') ? u.avatarUrl : ''}
              >
                <Avatar user={u} size={64} />
              </div>
              <div>
                <h2 id="basics-t" className="grp-h">
                  Контактное лицо
                </h2>
                <p className="grp-d">Имя и город видны в профиле.</p>
                <p className="muted">{u.email ?? 'Почта не указана'}</p>
              </div>
            </div>
            <form className="form" noValidate data-form="basics">
              <div className="row2">
                <div className="field">
                  <label className="lbl" htmlFor="b-name">
                    Ваше имя
                  </label>
                  <input
                    className="inp"
                    id="b-name"
                    name="name"
                    autoComplete="name"
                    maxLength={80}
                    defaultValue={u.name}
                    aria-describedby="b-name-err"
                    data-input="name"
                  />
                  <p className="ferr" id="b-name-err" data-err="name" aria-live="polite"></p>
                </div>
                <div className="field">
                  <label className="lbl" htmlFor="b-city">
                    Город
                  </label>
                  <div className="city-box">
                    <input
                      className="inp"
                      id="b-city"
                      name="city"
                      autoComplete="address-level2"
                      maxLength={80}
                      defaultValue={u.city}
                      placeholder="Например, Казань"
                      aria-describedby="b-city-err"
                      role="combobox"
                      aria-expanded="false"
                      aria-controls="b-cities"
                      data-input="city"
                    />
                    <ul className="cb-list city-list" id="b-cities" role="listbox" hidden data-city-list></ul>
                  </div>
                  <p className="ferr" id="b-city-err" data-err="city" aria-live="polite"></p>
                </div>
              </div>
              <p className="ferr" data-err="form" role="alert"></p>
              <div className="form-act">
                <button className="btn pill-dark" type="submit" data-submit>
                  <span>Сохранить</span>
                </button>
                <p className="saved" role="status" data-saved></p>
              </div>
            </form>
          </section>

          <div className="tabs" role="tablist" aria-label="Данные профиля" data-tabs>
            {(['business', 'creator'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                role="tab"
                data-tab={kind}
                id={'tab-' + kind}
                aria-selected={kind === u.mode}
                aria-controls={'profile-' + kind}
                tabIndex={kind === u.mode ? 0 : -1}
              >
                {kind === 'business' ? 'Бизнес' : 'Автор'}
              </button>
            ))}
          </div>
          <div id="profile-business" role="tabpanel" aria-labelledby="tab-business" hidden={!businessMode}>
            <section className="sec" aria-labelledby="company-t">
              <h2 id="company-t" className="grp-h">
                Компания
              </h2>
              <p className="grp-d">Основные данные и сферы работы.</p>
              <form className="form" noValidate data-form="business">
                <div className="row2">
                  <div className="field">
                    <label className="lbl" htmlFor="bz-name">
                      Название компании
                    </label>
                    <input
                      className="inp"
                      id="bz-name"
                      name="name"
                      autoComplete="organization"
                      maxLength={80}
                      defaultValue={business?.name ?? ''}
                      placeholder="Кофейня «Зерно»"
                      data-input="name"
                    />
                    <p className="ferr" data-err="name"></p>
                  </div>
                  <div className="field">
                    <label className="lbl" htmlFor="bz-city">
                      Город
                    </label>
                    <div className="city-box">
                      <input
                        className="inp"
                        id="bz-city"
                        name="city"
                        maxLength={80}
                        defaultValue={business?.city ?? u.city}
                        placeholder="Казань"
                        role="combobox"
                        aria-expanded="false"
                        aria-controls="bz-cities"
                        data-input="city"
                      />
                      <ul
                        className="cb-list city-list"
                        id="bz-cities"
                        role="listbox"
                        hidden
                        data-city-list
                      ></ul>
                    </div>
                    <p className="ferr" data-err="city"></p>
                  </div>
                </div>
                <div className="field">
                  <label className="lbl" htmlFor="bz-inn">
                    ИНН <span className="hint">· 10 или 12 цифр, необязательно</span>
                  </label>
                  <input
                    className="inp"
                    id="bz-inn"
                    name="inn"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={12}
                    defaultValue={business?.inn ?? ''}
                    placeholder="1234567890"
                    data-input="inn"
                  />
                  <p className="ferr" data-err="inn"></p>
                </div>
                <ProfileTopics categories={categories.common} spheres={business?.spheres ?? []} />{' '}
              </form>
            </section>
          </div>
          <div id="profile-creator" role="tabpanel" aria-labelledby="tab-creator" hidden={businessMode}>
            <CreatorProfileForm creator={creator} user={u} categories={categories.common} />
          </div>
          <section className="sec profile-page-section">
            <div className="head" data-my-page={u.mode}>
              <span>{page ? page.title : 'Ещё не оформлена'}</span>
              <a className="btn pill-ghost" href={'/app/page?kind=' + u.mode}>
                {page ? 'Открыть страницу' : 'Оформить'}
              </a>
            </div>
            {query.get('sent') === '1' && (
              <p className="banner is-ok" role="status">
                <Icon name="check" size={18} />
                Страница отправлена на проверку.
              </p>
            )}
            <PageForm
              kind={u.mode}
              page={page}
              suggestedSlug={pageResult?.suggestedSlug ?? ''}
              profile={businessMode ? business : profiles.creator}
              user={u}
              categories={categories}
              embedded
            />
          </section>
        </div>
      </App>
    </>
  );
}
