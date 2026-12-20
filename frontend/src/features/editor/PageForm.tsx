import Icon from '../../shared/ui/Icon';
import EditorBar from '../../features/editor/EditorBar';
import ReviewNote from '../../features/workspace/ReviewNote';
import { PAGE_GROUPS, PAGE_START, PAGE_PATH, PAGE_TITLE } from '../../content/app';
import type {
  BusinessProfile,
  CategoryItem,
  CreatorProfile,
  PageKind,
  ProfilePage,
  User,
} from '../../lib/auth';
// Редактор страницы бизнеса и профиля автора на весь экран (оболочка приложения, тонкая панель сверху): «Адрес»
// (ссылка целиком, латиница), «Шапка» (обложка 3:1, логотип / фото, название, сферы, город), «Блоки» (конструктор —
// scripts/editor/page-blocks.ts). Новая страница заполняется из профиля режима и блоками по умолчанию.
// Логика — scripts/page-editor.ts.

interface Props {
  kind: PageKind;
  page: ProfilePage | null;
  suggestedSlug: string;
  profile: BusinessProfile | CreatorProfile | null;
  user: User;
  categories: { common: CategoryItem[]; own: CategoryItem[] };
  revision?: ProfilePage['revision'] | null;
  embedded?: boolean;
}
export default function PageForm(props: Props & { children?: React.ReactNode }) {
  const {
    kind,
    page: p,
    suggestedSlug,
    profile,
    user,
    categories,
    revision = null,
    embedded = false,
  } = props;
  const creator = kind === 'creator';
  const origin = (process.env.PUBLIC_URL ?? 'http://localhost:8000').replace(/\/+$/, '');
  const empty = (type: string) => ({
    type,
    title: '',
    text: '',
    items: [],
    photos: [],
    videos: [],
    links: [],
    contacts:
      type === 'contacts'
        ? { city: profile?.city ?? '', address: '', hours: '', site: '', phone: '', socials: [] }
        : null,
  });
  const blocks = p
    ? p.blocks.map((b) => ({
        type: b.type,
        title: b.title,
        text: b.text,
        items: b.items,
        photos: b.photos,
        links: b.links,
        contacts: b.contacts ?? null,
        videos: b.videos.map((v) =>
          v.source === 'file'
            ? { media: v.media, src: v.src, poster: v.poster ?? null }
            : { url: v.url ?? '' },
        ),
      }))
    : PAGE_START[kind].map(empty);
  const known = new Set([...categories.common, ...categories.own].map((c) => c.slug));
  const init = {
    kind,
    exists: !!p,
    status: p?.status ?? 'draft',
    slug: p?.slug ?? suggestedSlug,
    title: p?.title ?? profile?.name ?? user.name,
    city: p?.city ?? profile?.city ?? user.city,
    spheres: (p?.spheres ?? profile?.spheres ?? []).filter((s) => known.has(s)),
    logo: p?.logo ? [p.logo] : [],
    cover: p?.cover ? [p.cover] : [],
    blocks,
    categories,
    uid: user.id,
    origin,
  };
  const json = JSON.stringify(init).replace(/</g, '\\u003c');
  const G = PAGE_GROUPS;
  const published = p?.status === 'published';

  return (
    <>
      <form
        className={`ed${creator ? '' : ' biz-page'}${embedded ? ' is-embedded' : ''}`}
        noValidate
        autoComplete="off"
        data-page-editor={kind}
        data-embedded={embedded ? 'true' : 'false'}
      >
        <script type="application/json" data-init dangerouslySetInnerHTML={{ __html: json }} />
        {embedded ? (
          <>
            <div className="profile-editor-head">
              <div>
                <h2>{PAGE_TITLE[kind]}</h2>
                <p data-state aria-live="polite">
                  {published ? 'Редактирование' : p ? 'Черновик сохранён' : 'Сохраняется автоматически'}
                </p>
              </div>
              <div className="tw-view" role="tablist" aria-label="Вид страницы">
                <button type="button" role="tab" aria-selected="true" data-view="edit">
                  Редактирование
                </button>
                <button type="button" role="tab" aria-selected="false" tabIndex={-1} data-view="preview">
                  Просмотр
                </button>
              </div>
            </div>
            <p className="tw-left" data-left hidden></p>
          </>
        ) : (
          <EditorBar
            close={p ? `/app/page?kind=${kind}` : '/app/profile'}
            state={published ? 'Правка' : p ? 'Черновик' : 'Сохранится само'}
          />
        )}

        <div className="ed-col">
          {published && (
            <p className="banner" role="note">
              <Icon name="eye" size={20} />
              <span>Правка страницы: пока её не проверят, все видят прежнюю версию.</span>
            </p>
          )}
          {revision ? (
            <ReviewNote
              status={revision.status}
              reason={revision.rejectReason}
              notes={p?.reviewNotes}
              revision
            />
          ) : (
            <ReviewNote status={p?.status} reason={p?.rejectReason} notes={p?.reviewNotes} />
          )}

          <div data-pane="edit">
            <section className="grp" aria-labelledby="g-addr" aria-describedby="g-addr-d">
              <h2 className="grp-h" id="g-addr">
                {creator ? G.address.title : 'Ссылка'}
              </h2>
              <p className="grp-d" id="g-addr-d">
                {creator ? G.address.hint : 'Короткий адрес: латиница, цифры и дефис.'}
              </p>
              <div className="field" data-sec="slug">
                <label className="lbl" htmlFor="p-slug">
                  Адрес страницы
                </label>
                <div className="slug-in">
                  <span className="slug-pre" aria-hidden="true">
                    {PAGE_PATH[kind]}
                  </span>
                  <input
                    className="inp"
                    id="p-slug"
                    name="slug"
                    maxLength={40}
                    spellCheck="false"
                    autoCapitalize="off"
                    inputMode="url"
                    aria-describedby="p-slug-url"
                    data-input="slug"
                  />
                </div>
                <p className="muted slug-url" id="p-slug-url" data-slug-url></p>
                <p className="ferr" data-err="slug"></p>
              </div>
            </section>

            <section className="grp" aria-labelledby="g-head" aria-describedby="g-head-d">
              <h2 className="grp-h" id="g-head">
                {creator ? G.head.title : 'Компания'}
              </h2>
              <p className="grp-d" id="g-head-d">
                {creator ? G.head.hint : 'Фото и основная информация.'}
              </p>
              <div className="sec pg-cover-up" data-sec="cover">
                <div data-cover></div>
                <p className="ferr" data-err="cover"></p>
              </div>
              <div className="sec who-ed">
                <div data-sec="logo">
                  <div data-logo></div>
                  <p className="ferr" data-err="logo"></p>
                </div>
                <div className="grow">
                  <div className="field" data-sec="title">
                    <label className="lbl" htmlFor="p-title">
                      {creator ? 'Имя' : 'Название компании'}
                    </label>
                    <input
                      className="inp"
                      id="p-title"
                      name="title"
                      maxLength={80}
                      placeholder={creator ? 'Как вас зовут' : 'Кофейня «Зерно»'}
                      data-input="title"
                    />
                    <p className="ferr" data-err="title"></p>
                  </div>
                  <div className="field" data-sec="city">
                    <label className="lbl" htmlFor="p-city">
                      Город
                    </label>
                    <div className="city-box">
                      <input
                        className="inp"
                        id="p-city"
                        name="city"
                        maxLength={80}
                        placeholder="Казань"
                        autoComplete="address-level2"
                        role="combobox"
                        aria-expanded="false"
                        aria-controls="p-cities"
                        data-input="city"
                      />
                      {!creator && (
                        <ul
                          className="cb-list city-list"
                          id="p-cities"
                          role="listbox"
                          hidden
                          data-city-list
                        ></ul>
                      )}
                    </div>
                    <p className="ferr" data-err="city"></p>
                  </div>
                </div>
              </div>
              <div className="sec" data-sec="spheres">
                <span className="lbl">
                  {creator ? 'Темы' : 'Сферы'} <span className="hint">· до 5</span>
                </span>
                <div data-cats data-input="spheres"></div>
                <p className="ferr" data-err="spheres"></p>
              </div>
            </section>

            <section className="grp" aria-labelledby="g-blocks" aria-describedby="g-blocks-d">
              <h2 className="grp-h" id="g-blocks">
                {creator ? G.blocks.title : 'Содержание'}
              </h2>
              <p className="grp-d" id="g-blocks-d">
                {creator ? G.blocks.hint : 'Описание, фото и контакты.'}
              </p>
              <div className="sec" data-sec="blocks">
                <div data-pblocks data-input="blocks"></div>
                <p className="ferr" data-err="blocks"></p>
              </div>
            </section>
          </div>

          <div data-pane="preview" hidden>
            <div className="pv" data-preview></div>
          </div>
        </div>
        {embedded && (
          <div className="profile-editor-actions">
            <p>Проверьте страницу перед публикацией.</p>
            <button className="btn pill-emerald" type="button" data-submit>
              Опубликовать
            </button>
          </div>
        )}
      </form>
    </>
  );
}
