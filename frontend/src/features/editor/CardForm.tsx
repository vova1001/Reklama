import Icon from '../../shared/ui/Icon';
import EditorBar from '../../features/editor/EditorBar';
import ReviewNote from '../../features/workspace/ReviewNote';
import { CARD_BLOCKS, CARD_TEMPLATES, FORM_GROUPS } from '../../content/app';
import type { Card, CategoryItem, CreatorProfile, User } from '../../lib/auth';
// Анкета автора на весь экран, разделами с заголовком и подсказкой в одну строку: «Основное» (фото, имя, город,
// темы), «Соцсети» (подтверждение площадкой — scripts/editor/social.ts; цифры не вводятся), «О себе» (блоки, по
// желанию), «Работы». Начальные значения — из профиля автора. Логика — scripts/editor.ts.

// revision — правка опубликованной анкеты (бизнес видит прежнюю, пока правку не одобрят).
interface Props {
  card: Card | null;
  profile: CreatorProfile | null;
  user: User;
  categories: { common: CategoryItem[]; own: CategoryItem[] };
  revision?: Card['revision'] | null;
}
export default function CardForm(props: Props & { children?: React.ReactNode }) {
  const { card: c, profile, user, categories, revision = null } = props;
  const known = new Set([...categories.common, ...categories.own].map((x) => x.slug));
  const init = {
    kind: 'card',
    id: null,
    status: c?.status ?? 'draft',
    blocks: c ? c.blocks : CARD_BLOCKS,
    templates: CARD_TEMPLATES,
    cover: c?.avatar ? [c.avatar] : [],
    photos: c?.works ?? [],
    // из профиля — только темы, которые есть в списке (иначе их не снять и анкета не сохранится)
    selected: (c ? c.topics : (profile?.spheres ?? [])).filter((s) => known.has(s)),
    categories,
    brand: '',
    uid: user.id,
    updatedAt: c?.updatedAt ?? null,
  };
  const json = JSON.stringify(init).replace(/</g, '\\u003c');
  const name = c?.name || profile?.name || user.name;
  const city = c?.city || profile?.city || user.city;
  const G = FORM_GROUPS.card;

  return (
    <>
      <form className="ed" noValidate autoComplete="off" data-editor="card">
        <script type="application/json" data-init dangerouslySetInnerHTML={{ __html: json }} />
        <EditorBar
          close={c?.status === 'published' ? '/app/card' : '/app'}
          state={c?.status === 'published' ? 'Правка' : c ? 'Черновик' : 'Сохранится само'}
        />

        <div className="ed-col">
          {c?.status === 'published' && (
            <p className="banner" role="note">
              <Icon name="eye" size={20} />
              <span>Правка анкеты: пока её не проверят, бизнес видит прежнюю версию.</span>
            </p>
          )}
          {revision ? (
            <ReviewNote
              status={revision.status}
              reason={revision.rejectReason}
              notes={c?.reviewNotes}
              revision
            />
          ) : (
            <ReviewNote status={c?.status} reason={c?.rejectReason} notes={c?.reviewNotes} />
          )}

          <div data-pane="edit">
            <section className="grp" aria-labelledby="g-main" aria-describedby="g-main-d">
              <h2 className="grp-h" id="g-main">
                {G.main.title}
              </h2>
              <p className="grp-d" id="g-main-d">
                {G.main.hint}
              </p>
              <div className="sec who-ed">
                <div data-cover></div>
                <div className="grow">
                  <div className="field" data-sec="name">
                    <label className="lbl" htmlFor="c-name">
                      Имя
                    </label>
                    <input
                      className="inp"
                      id="c-name"
                      name="name"
                      maxLength={80}
                      defaultValue={name}
                      placeholder="Ваше имя"
                      autoComplete="nickname"
                      data-input="name"
                    />
                    <p className="ferr" data-err="name"></p>
                  </div>
                  <div className="field" data-sec="city">
                    <label className="lbl" htmlFor="c-city">
                      Город
                    </label>
                    <input
                      className="inp"
                      id="c-city"
                      name="city"
                      maxLength={80}
                      defaultValue={city}
                      placeholder="Казань"
                      autoComplete="address-level2"
                      data-input="city"
                    />
                    <p className="ferr" data-err="city"></p>
                  </div>
                </div>
              </div>
              <p className="ferr" data-err="avatar"></p>

              <div className="sec" data-sec="topics">
                <span className="lbl">
                  Темы <span className="hint">· можно несколько, до 5</span>
                </span>
                <div data-cats data-input="topics"></div>
                <p className="ferr" data-err="topics"></p>
              </div>
            </section>

            <section className="grp" id="social" aria-labelledby="g-plat" aria-describedby="g-plat-d">
              <h2 className="grp-h" id="g-plat">
                {G.platforms.title}
              </h2>
              <p className="grp-d" id="g-plat-d">
                {G.platforms.hint}
              </p>
              <div className="sec" data-sec="platforms">
                <ul className="soc" data-social data-input="platforms" aria-live="polite">
                  <li className="soc-s">Загружаю…</li>
                </ul>
                <p className="ferr" data-err="platforms"></p>
              </div>
            </section>

            <section className="grp" aria-labelledby="g-desc" aria-describedby="g-desc-d">
              <h2 className="grp-h" id="g-desc">
                {G.desc.title}
              </h2>
              <p className="grp-d" id="g-desc-d">
                {G.desc.hint}
              </p>
              <div className="sec" data-sec="blocks">
                <div data-blocks data-input="blocks"></div>
                <p className="ferr" data-err="blocks"></p>
              </div>
            </section>

            <section className="grp" aria-labelledby="g-photo" aria-describedby="g-photo-d">
              <h2 className="grp-h" id="g-photo">
                {G.photo.title}
              </h2>
              <p className="grp-d" id="g-photo-d">
                {G.photo.hint}
              </p>
              <div className="sec">
                <div data-photos></div>
                <p className="ferr" data-err="works"></p>
              </div>
            </section>
          </div>

          <div data-pane="preview" hidden>
            <div className="pv" data-preview></div>
          </div>
        </div>
      </form>
    </>
  );
}
