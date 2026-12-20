import Icon from '../../shared/ui/Icon';
import ReviewNote from '../../features/workspace/ReviewNote';
import { BIZ_TYPES, GOALS, TASK_STEPS } from '../../content/app';
import type { CategoryItem, Task } from '../../lib/auth';
import { requireUser } from '../../server/session';

interface Props {
  task: Task | null;
  categories: { common: CategoryItem[]; own: CategoryItem[] };
  brand: string;
  revision?: Task['revision'] | null;
}
export default async function TaskForm(props: Props & { children?: React.ReactNode }) {
  const { task: t, categories, brand, revision = null } = props;
  const legacyGoals: NonNullable<Task['goals']> = t?.goals?.length
    ? t.goals
    : t
      ? [
          {
            goal: t.goal,
            target: t.minViews,
            rewardKopecks: t.rewardKopecks,
            paymentMode: 'fixed',
            link: t.link,
          },
        ]
      : [];
  const init = {
    kind: 'task',
    id: t?.id ?? null,
    status: t?.status ?? 'draft',
    blocks: [],
    templates: [],
    cover: t?.cover ? [t.cover] : [],
    photos: t?.photos ?? [],
    selected: t?.categories ?? [],
    formats: t?.formats ?? [],
    goals: legacyGoals,
    bizType: t?.bizType ?? '',
    publications: t?.publications ?? [],
    videos: (t?.videos ?? []).map((v) => ({ media: v.id, src: v.src })),
    categories,
    brand,
    uid: (await requireUser()).user.id,
    updatedAt: t?.updatedAt ?? null,
  };
  const json = JSON.stringify(init).replace(/</g, '\\u003c');
  const due = t?.publishBy ? t.publishBy.split('-').reverse().join('.') : '';
  const access = t?.access ?? 'open';
  const desc = t
    ? t.blocks
        .map((b) => b.items.join('\n'))
        .filter(Boolean)
        .join('\n\n')
    : '';
  const audience = t?.audience ?? { ageFrom: 0, ageTo: 0, gender: 'any', language: '' };
  const selected = (id: string) => legacyGoals.some((g) => g.goal === id);
  const close = revision !== null || t?.status === 'published' ? `/app/tasks/${t?.id}` : '/app/tasks';
  const saveState =
    t?.status === 'published'
      ? 'Редактирование'
      : t
        ? 'Черновик сохранён'
        : 'Черновик сохраняется автоматически';

  return (
    <>
      <form className="ed task-wizard" noValidate autoComplete="off" data-editor="task">
        <script type="application/json" data-init dangerouslySetInnerHTML={{ __html: json }} />
        <header className="tw-top">
          <a className="tw-close" href={close} aria-label="Закрыть" data-close>
            <Icon name="x" size={20} />
          </a>
          <div className="tw-heading">
            <h1>Новое задание</h1>
            <p data-state aria-live="polite">
              {saveState}
            </p>
          </div>
          <div className="tw-view" role="tablist" aria-label="Вид">
            <button type="button" role="tab" aria-selected="true" data-view="edit">
              Форма
            </button>
            <button type="button" role="tab" aria-selected="false" tabIndex={-1} data-view="preview">
              Просмотр
            </button>
          </div>
        </header>
        <p className="tw-left" data-left hidden></p>

        <div className="ed-col">
          {t?.status === 'published' && (
            <p className="banner" role="note">
              <Icon name="eye" size={20} />
              <span>Текущая версия будет видна авторам до завершения проверки.</span>
            </p>
          )}
          {revision ? (
            <ReviewNote
              status={revision.status}
              reason={revision.rejectReason}
              notes={t?.reviewNotes}
              revision
            />
          ) : (
            <ReviewNote status={t?.status} reason={t?.rejectReason} notes={t?.reviewNotes} />
          )}

          <div data-pane="edit" data-wizard>
            <nav className="wz-progress" aria-label="Шаги создания задания">
              <ol className="wz-steps">
                {TASK_STEPS.map((s, i) => (
                  <li key={i} data-wz={s.id} aria-current={i === 0 ? 'step' : undefined}>
                    <button type="button" data-step-nav={i} aria-label={`Шаг ${i + 1}: ${s.title}`}>
                      <span className="wz-n">{i + 1}</span>
                      <span className="wz-t">{s.title}</span>
                    </button>
                  </li>
                ))}
              </ol>
              <p className="wz-count" data-step-count>
                Шаг 1 из {TASK_STEPS.length}
              </p>
            </nav>

            <section className="grp wz-panel" data-step="biz" aria-labelledby="st-biz">
              <h2 className="grp-h" id="st-biz">
                Что вы продвигаете?
              </h2>
              <p className="grp-d">Выберите тип бизнеса.</p>
              <div className="wopts biz-options" role="radiogroup" aria-label="Тип бизнеса" data-biz>
                {BIZ_TYPES.map((b, index) => (
                  <button
                    key={index}
                    type="button"
                    className="wopt"
                    role="radio"
                    aria-checked={t?.bizType === b.id ? 'true' : 'false'}
                    data-v={b.id}
                  >
                    <span className="wopt-t">{b.title}</span>
                    <span className="wopt-d">{b.tip}</span>
                  </button>
                ))}
              </div>
              <div className="biz-rec" data-recommendations hidden>
                <p data-rec-text></p>
                <button className="btn pill-ghost" type="button" data-apply-rec>
                  Применить
                </button>
                <span className="rec-status" data-rec-status aria-live="polite"></span>
              </div>
              <p className="ferr" data-err="biz"></p>
            </section>

            <section className="grp wz-panel" data-step="goal" hidden aria-labelledby="st-goal">
              <h2 className="grp-h" id="st-goal">
                Результат и оплата
              </h2>
              <p className="grp-d">Выберите одну или несколько целей.</p>
              <div className="goal-list" data-goal>
                {GOALS.map((g) => {
                  const savedGoal = legacyGoals.find((x) => x.goal === g.id);
                  return (
                    <div className="goal-item" data-goal-item={g.id} data-kinds={g.kinds.join(' ')}>
                      <button
                        type="button"
                        className="goal-check"
                        value={g.id}
                        aria-pressed={selected(g.id) ? 'true' : 'false'}
                        data-goal-check
                      >
                        <span>
                          <strong>{g.title}</strong>
                          <small>{g.tip}</small>
                        </span>
                      </button>
                      <div className="goal-terms" data-goal-terms hidden={!selected(g.id)}>
                        {g.nums ? (
                          <>
                            <div className="field" data-sec={`goal.${g.id}`}>
                              <label className="lbl" htmlFor={`t-target-${g.id}`}>
                                {g.label}
                              </label>
                              <input
                                className="inp"
                                id={`t-target-${g.id}`}
                                name={`target.${g.id}`}
                                inputMode="numeric"
                                maxLength={13}
                                defaultValue={savedGoal?.target || ''}
                                placeholder="5 000"
                                data-num
                              />
                              <p className="ferr" data-err={`goal.${g.id}`}></p>
                            </div>
                            <div className="field" data-sec={`reward.${g.id}`}>
                              <label className="lbl" htmlFor={`t-reward-${g.id}`} data-reward-label>
                                Бюджет
                              </label>
                              <div className="sfx">
                                <input
                                  className="inp"
                                  id={`t-reward-${g.id}`}
                                  name={`reward.${g.id}`}
                                  inputMode="numeric"
                                  maxLength={9}
                                  defaultValue={
                                    savedGoal?.rewardKopecks ? Math.round(savedGoal.rewardKopecks / 100) : ''
                                  }
                                  placeholder="3 000"
                                  data-num
                                />
                                <span className="sfx-t">₽</span>
                              </div>
                              <p className="ferr" data-err={`reward.${g.id}`}></p>
                            </div>
                            <input
                              type="hidden"
                              name={`legacyRate.${g.id}`}
                              defaultValue={
                                savedGoal?.rateKopecks ? Math.round(savedGoal.rateKopecks / 100) : ''
                              }
                            />
                            <button
                              className="sw quota-toggle"
                              type="button"
                              role="switch"
                              aria-checked={
                                !!savedGoal?.quotaRewardKopecks || savedGoal?.paymentMode === 'proportional'
                                  ? 'true'
                                  : 'false'
                              }
                              data-quota={g.id}
                            >
                              <span className="sw-k" aria-hidden="true"></span>Выплата за частичный результат
                            </button>
                            <div
                              className="rate-fields quota-fields"
                              data-quota-fields={g.id}
                              hidden={
                                !savedGoal?.quotaRewardKopecks && savedGoal?.paymentMode !== 'proportional'
                              }
                            >
                              <div className="field">
                                <label className="lbl" htmlFor={`t-quota-result-${g.id}`}>
                                  За сколько результата, {g.short}
                                </label>
                                <input
                                  className="inp"
                                  id={`t-quota-result-${g.id}`}
                                  name={`quotaResult.${g.id}`}
                                  inputMode="numeric"
                                  maxLength={13}
                                  defaultValue={
                                    savedGoal?.quotaResult ??
                                    (savedGoal?.paymentMode === 'proportional' ? 1000 : '')
                                  }
                                  placeholder="10 000"
                                  data-num
                                />
                              </div>
                              <div className="field">
                                <label className="lbl" htmlFor={`t-quota-reward-${g.id}`}>
                                  Сколько платить, ₽
                                </label>
                                <input
                                  className="inp"
                                  id={`t-quota-reward-${g.id}`}
                                  name={`quotaReward.${g.id}`}
                                  inputMode="numeric"
                                  maxLength={9}
                                  defaultValue={
                                    savedGoal?.quotaRewardKopecks
                                      ? Math.round(savedGoal.quotaRewardKopecks / 100)
                                      : savedGoal?.rateKopecks
                                        ? Math.round(savedGoal.rateKopecks / 100)
                                        : ''
                                  }
                                  placeholder="1 000"
                                  data-num
                                />
                              </div>
                              <div className="field">
                                <label className="lbl" htmlFor={`t-min-result-${g.id}`}>
                                  Оплата от, {g.short} <span className="hint">· необязательно</span>
                                </label>
                                <input
                                  className="inp"
                                  id={`t-min-result-${g.id}`}
                                  name={`minResult.${g.id}`}
                                  inputMode="numeric"
                                  maxLength={13}
                                  defaultValue={savedGoal?.minResult || ''}
                                  placeholder="5 000"
                                  data-num
                                />
                              </div>
                            </div>
                            <p className="reward-calc" data-reward-calc={g.id} aria-live="polite"></p>
                            <p className="reward-summary" data-reward-summary={g.id} aria-live="polite"></p>
                          </>
                        ) : (
                          <div className="field" data-sec="barter" data-barter-box>
                            <label className="lbl" htmlFor="t-barter">
                              Что получит автор?
                            </label>
                            <textarea
                              className="inp compact-area"
                              id="t-barter"
                              name="barter"
                              rows={3}
                              maxLength={2000}
                              placeholder="Например, ужин на двоих и десерт в подарок"
                              defaultValue={t?.barter ?? ''}
                            />
                            <p className="field-hint">
                              При необходимости укажите стоимость и условия доставки.
                            </p>
                            <p className="ferr" data-err="barter"></p>
                          </div>
                        )}
                        {g.link && (
                          <div className="field goal-link" data-sec={`link.${g.id}`}>
                            <label className="lbl" htmlFor={`t-link-${g.id}`}>
                              {g.id === 'guests'
                                ? 'Промокод для подтверждения визита'
                                : g.id === 'clicks'
                                  ? 'Ссылка или промокод'
                                  : 'Ссылка на аккаунт'}
                            </label>
                            <input
                              className="inp"
                              id={`t-link-${g.id}`}
                              name={`link.${g.id}`}
                              maxLength={200}
                              defaultValue={savedGoal?.link ?? ''}
                              placeholder={
                                g.id === 'guests'
                                  ? 'Например: КОФЕ2026'
                                  : g.id === 'clicks'
                                    ? 'https://… или ПРОМО2026'
                                    : 'https://…'
                              }
                            />
                            <p className="ferr" data-err={`link.${g.id}`}></p>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="total-budget" data-total-budget aria-live="polite"></p>
              <p className="ferr" data-err="goals"></p>
            </section>

            <section className="grp wz-panel" data-step="where" hidden aria-labelledby="st-where">
              <h2 className="grp-h" id="st-where">
                Где и в каком формате?
              </h2>
              <p className="grp-d">Так авторы найдут подходящее задание.</p>
              <div className="sec" data-sec="categories">
                <span className="lbl">
                  Сферы <span className="hint">· до 5</span>
                </span>
                <div data-cats data-input="categories"></div>
                <p className="ferr" data-err="categories"></p>
              </div>
              <div className="sec field" data-sec="city">
                <label className="lbl" htmlFor="t-city">
                  Город
                </label>
                <div className="city">
                  <div className="city-box" data-city-box>
                    <input
                      className="inp"
                      id="t-city"
                      name="city"
                      maxLength={80}
                      defaultValue={t?.city ?? ''}
                      placeholder="Город"
                      data-ph="Город"
                      role="combobox"
                      aria-expanded="false"
                      aria-controls="t-cities"
                      data-input="city"
                    />
                    <ul className="cb-list city-list" id="t-cities" role="listbox" hidden data-city-list></ul>
                  </div>
                  <button
                    className="sw"
                    type="button"
                    role="switch"
                    aria-checked={t?.nationwide ? 'true' : 'false'}
                    data-nationwide
                  >
                    <span className="sw-k" aria-hidden="true"></span>Вся Россия
                  </button>
                </div>
                <p className="ferr" data-err="city"></p>
              </div>
              <div className="sec" data-sec="formats">
                <span className="lbl">
                  Форматы <span className="hint">· можно несколько</span>
                </span>
                <div data-formats data-input="formats"></div>
                <p className="ferr" data-err="formats"></p>
                <div className="publication-grid" data-publications></div>
              </div>
              <div className="sec field" data-offline-fields hidden={t?.bizType !== 'offline'}>
                <label className="lbl" htmlFor="t-address">
                  Адрес <span className="hint">· необязательно</span>
                </label>
                <input
                  className="inp"
                  id="t-address"
                  name="address"
                  maxLength={300}
                  defaultValue={t?.address ?? ''}
                  placeholder="Улица, дом, ориентир"
                />
              </div>
              <div className="sec field" data-online-fields hidden={t?.bizType !== 'online'}>
                <label className="lbl" htmlFor="t-delivery">
                  Доставка <span className="hint">· необязательно</span>
                </label>
                <input
                  className="inp"
                  id="t-delivery"
                  name="delivery"
                  maxLength={300}
                  defaultValue={t?.delivery ?? ''}
                  placeholder="Например, СДЭК по России за наш счёт"
                />
              </div>
            </section>

            <section className="grp wz-panel" data-step="authors" hidden aria-labelledby="st-authors">
              <h2 className="grp-h" id="st-authors">
                Автор и сроки
              </h2>
              <p className="grp-d">Ограничения необязательны.</p>
              <div className="form-grid">
                <div className="field">
                  <label className="lbl" htmlFor="t-age-from">
                    Возраст от
                  </label>
                  <input
                    className="inp"
                    id="t-age-from"
                    name="ageFrom"
                    type="number"
                    min="0"
                    max="100"
                    defaultValue={audience.ageFrom || ''}
                    placeholder="18"
                  />
                </div>
                <div className="field">
                  <label className="lbl" htmlFor="t-age-to">
                    Возраст до
                  </label>
                  <input
                    className="inp"
                    id="t-age-to"
                    name="ageTo"
                    type="number"
                    min="0"
                    max="100"
                    defaultValue={audience.ageTo || ''}
                    placeholder="35"
                  />
                </div>
                <div className="field">
                  <span className="lbl" id="gender-label">
                    Аудитория
                  </span>
                  <div className="select-box">
                    <button
                      className="select-button"
                      type="button"
                      aria-labelledby="gender-label"
                      aria-haspopup="listbox"
                      aria-expanded="false"
                      aria-controls="gender-options"
                      data-select="gender"
                      data-value={audience.gender}
                    >
                      <span className="select-value">
                        {audience.gender === 'female'
                          ? 'Преимущественно женская'
                          : audience.gender === 'male'
                            ? 'Преимущественно мужская'
                            : 'Любая'}
                      </span>
                      <span className="select-chevron" aria-hidden="true"></span>
                    </button>
                    <input type="hidden" name="gender" defaultValue={audience.gender} />
                    <ul
                      className="cb-list select-list"
                      id="gender-options"
                      role="listbox"
                      hidden
                      data-select-list
                    ></ul>
                  </div>
                </div>
                <div className="field">
                  <span className="lbl" id="language-label">
                    Язык
                  </span>
                  <div className="select-box">
                    <button
                      className="select-button"
                      type="button"
                      aria-labelledby="language-label"
                      aria-haspopup="listbox"
                      aria-expanded="false"
                      aria-controls="language-options"
                      data-select="language"
                      data-value={audience.language || 'Русский'}
                    >
                      <span className="select-value">{audience.language || 'Русский'}</span>
                      <span className="select-chevron" aria-hidden="true"></span>
                    </button>
                    <input type="hidden" name="language" defaultValue={audience.language || 'Русский'} />
                    <ul
                      className="cb-list select-list"
                      id="language-options"
                      role="listbox"
                      hidden
                      data-language-list
                    ></ul>
                  </div>
                </div>
                <div className="field">
                  <label className="lbl" htmlFor="t-followers">
                    Подписчиков от
                  </label>
                  <input
                    className="inp"
                    id="t-followers"
                    name="minFollowers"
                    inputMode="numeric"
                    maxLength={13}
                    defaultValue={t?.minFollowers || ''}
                    placeholder="1 000"
                    data-num
                  />
                </div>
                <div className="field">
                  <label className="lbl" htmlFor="t-response">
                    Ответ автору, дней
                  </label>
                  <input
                    className="inp"
                    id="t-response"
                    name="responseDays"
                    type="number"
                    min="0"
                    max="30"
                    defaultValue={t?.responseDays || ''}
                    placeholder="3"
                  />
                </div>
              </div>
              <p className="ferr" data-err="audience"></p>
              <p className="ferr" data-err="requirements"></p>
              <div className="sec field">
                <label className="lbl" htmlFor="t-requirements">
                  Требования к автору <span className="hint">· необязательно</span>
                </label>
                <textarea
                  className="inp compact-area"
                  id="t-requirements"
                  name="requirements"
                  rows={3}
                  maxLength={5000}
                  placeholder="Опыт, стиль и что прислать в отклике"
                  defaultValue={t?.requirements ?? ''}
                />
              </div>
              <div className="sec usage-grid">
                <div className="field">
                  <span className="lbl" id="rights-label">
                    Использование контента
                  </span>
                  <div className="select-box">
                    <button
                      className="select-button"
                      type="button"
                      aria-labelledby="rights-label"
                      aria-haspopup="listbox"
                      aria-expanded="false"
                      aria-controls="rights-options"
                      data-select="usageRights"
                      data-value={t?.usageRights || 'organic'}
                    >
                      <span className="select-value">
                        {t?.usageRights === 'ads'
                          ? 'Органика, репосты и реклама'
                          : t?.usageRights === 'reposts'
                            ? 'Органика и репосты'
                            : 'Только органика'}
                      </span>
                      <span className="select-chevron" aria-hidden="true"></span>
                    </button>
                    <input type="hidden" name="usageRights" defaultValue={t?.usageRights || 'organic'} />
                    <ul
                      className="cb-list select-list"
                      id="rights-options"
                      role="listbox"
                      hidden
                      data-rights-list
                    ></ul>
                  </div>
                </div>
                <div className="field" data-usage-days hidden={t?.usageRights !== 'ads'}>
                  <label className="lbl" htmlFor="t-usage-days">
                    Срок использования, дней
                  </label>
                  <input
                    className="inp"
                    id="t-usage-days"
                    name="usageDays"
                    type="number"
                    min="0"
                    max="3650"
                    defaultValue={t?.usageDays || 90}
                  />
                </div>
              </div>
              <div className="sec">
                <span className="lbl" id="acc-l">
                  Выбор автора
                </span>
                <div className="mseg" role="radiogroup" aria-labelledby="acc-l" data-access>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={access === 'open' ? 'true' : 'false'}
                    tabIndex={access === 'open' ? 0 : -1}
                    data-v="open"
                  >
                    Первый подходящий
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={access === 'approval' ? 'true' : 'false'}
                    tabIndex={access === 'approval' ? 0 : -1}
                    data-v="approval"
                  >
                    После одобрения
                  </button>
                </div>
              </div>
              <div className="sec" data-sec="publishBy" data-due>
                <span className="lbl" id="due-l">
                  Дедлайн публикации
                </span>
                <div className="chips" role="group" aria-labelledby="due-l" data-input="publishBy">
                  <button type="button" className="chip is-check" aria-pressed="false" data-days="3">
                    3 дня
                  </button>
                  <button type="button" className="chip is-check" aria-pressed="false" data-days="7">
                    Неделя
                  </button>
                  <button type="button" className="chip is-check" aria-pressed="false" data-days="14">
                    2 недели
                  </button>
                  <button type="button" className="chip is-check" aria-pressed="false" data-days="30">
                    Месяц
                  </button>
                  <button
                    type="button"
                    className="chip chip-add"
                    aria-pressed="false"
                    aria-expanded="false"
                    aria-controls="due-panel"
                    data-due-custom
                  >
                    Своя дата
                  </button>
                </div>
                <div className="due-p" id="due-panel" data-due-panel hidden>
                  <div data-cal></div>
                  <div className="due-t">
                    <label className="lbl" htmlFor="t-time">
                      Время <span className="hint">· МСК</span>
                    </label>
                    <input
                      className="inp"
                      id="t-time"
                      name="publishTime"
                      inputMode="numeric"
                      maxLength={5}
                      defaultValue={t?.publishTime ?? ''}
                      placeholder="чч:мм"
                    />
                  </div>
                  <p className="due-sum" data-due-sum aria-live="polite"></p>
                </div>
                <input type="hidden" name="publishBy" defaultValue={due} />
                <p className="ferr" data-err="publishBy"></p>
              </div>
            </section>

            <section className="grp wz-panel" data-step="look" hidden aria-labelledby="st-look">
              <h2 className="grp-h" id="st-look">
                Что нужно снять?
              </h2>
              <p className="grp-d">Коротко опишите результат для автора.</p>
              <div className="sec field ed-name" data-sec="title">
                <label className="lbl" htmlFor="t-title">
                  Название
                </label>
                <div className="cnt-w">
                  <input
                    className="inp ed-title"
                    id="t-title"
                    name="title"
                    maxLength={100}
                    defaultValue={t?.title ?? ''}
                    placeholder="Например, обзор нового меню"
                    data-input="title"
                    data-count
                  />
                  <span className="cnt" data-count-for="title"></span>
                </div>
                <p className="ferr" data-err="title"></p>
              </div>
              <div className="sec field" data-sec="blocks">
                <label className="lbl" htmlFor="t-desc">
                  Описание задания
                </label>
                <textarea
                  className="inp ed-desc"
                  id="t-desc"
                  name="description"
                  rows={6}
                  maxLength={15000}
                  placeholder="Что показать и что обязательно сказать"
                  data-input="blocks"
                  defaultValue={desc}
                />
                <p className="ferr" data-err="blocks"></p>
              </div>
              <div className="sec field">
                <label className="lbl" htmlFor="t-script">
                  Сценарий <span className="hint">· необязательно</span>
                </label>
                <textarea
                  className="inp compact-area"
                  id="t-script"
                  name="script"
                  rows={5}
                  maxLength={10000}
                  placeholder="Начало, ключевые кадры и финал"
                  defaultValue={t?.script ?? ''}
                />
              </div>
              <div className="sec ed-cover">
                <span className="lbl">
                  Обложка <span className="hint">· необязательно</span>
                </span>
                <div data-cover></div>
                <p className="ferr" data-err="cover"></p>
              </div>
              <details className="materials">
                <summary>Материалы для автора</summary>
                <p className="grp-d">До 6 фото и 2 видео.</p>
                <div className="sec">
                  <span className="lbl">Фото</span>
                  <div data-photos></div>
                  <p className="ferr" data-err="photos"></p>
                </div>
                <div className="sec">
                  <span className="lbl">Видео</span>
                  <div data-videos></div>
                  <p className="ferr" data-err="videos"></p>
                </div>
              </details>
            </section>

            <section className="grp wz-panel" data-step="review" hidden aria-labelledby="st-review">
              <h2 className="grp-h" id="st-review">
                Всё готово?
              </h2>
              <p className="grp-d">Проверьте задание перед отправкой.</p>
              <div className="review-card" data-review-summary></div>
              <div className="review-note">
                <p>После отправки задание пройдёт модерацию.</p>
              </div>
            </section>

            <div className="wz-nav">
              <button className="btn pill-ghost" type="button" data-prev hidden>
                <Icon name="arrow-left" size={18} />
                Назад
              </button>
              <button className="btn pill-text wz-save" type="button" data-save>
                Сохранить
              </button>
              <button className="btn pill-emerald" type="button" data-next>
                <span data-next-t>Далее</span>
                <Icon name="arrow-right" size={18} />
              </button>
              <button className="btn pill-emerald tw-submit" type="button" data-submit>
                Отправить на модерацию
                <Icon name="arrow-right" size={18} />
              </button>
            </div>
            <div className="sec ed-danger" hidden={!t || t.status === 'published'} data-delete-wrap>
              <button className="btn pill-text" type="button" data-delete>
                <Icon name="trash-2" size={18} />
                Удалить черновик
              </button>
            </div>
          </div>
          <div data-pane="preview" hidden>
            <div className="pv" data-preview></div>
          </div>
        </div>
      </form>
    </>
  );
}
