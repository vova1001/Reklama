import type { User, CreatorProfile, CategoryItem } from '../../lib/auth';
import ProfileTopics from './ProfileTopics';

type Props = { creator: CreatorProfile | null; user: User; categories: CategoryItem[] };
export default function CreatorProfileForm({ creator, user, categories }: Props) {
  const channels = creator?.channels.length ? creator.channels : [''];
  return (
    <section className="sec" aria-label="Данные автора">
      <form className="form" noValidate data-form="creator">
        <div className="row2">
          <div className="field">
            <label className="lbl" htmlFor="author-name">
              Имя
            </label>
            <input
              id="author-name"
              className="inp"
              name="name"
              data-input="name"
              defaultValue={creator?.name ?? user.name}
              maxLength={80}
            />
            <p className="ferr" data-err="name" />
          </div>
          <div className="field">
            <label className="lbl" htmlFor="author-city">
              Город
            </label>
            <input
              id="author-city"
              className="inp"
              name="city"
              data-input="city"
              defaultValue={creator?.city ?? user.city}
              maxLength={80}
            />
            <p className="ferr" data-err="city" />
          </div>
        </div>
        <div className="field">
          <span className="lbl">Каналы</span>
          <div data-channels>
            {channels.map((channel, i) => (
              <div className="chan" key={i}>
                <input
                  className="inp"
                  aria-label={'Канал ' + (i + 1)}
                  defaultValue={channel}
                  data-input="channels"
                />
                {i > 0 && (
                  <button className="rm" type="button" aria-label="Убрать канал" data-rm>
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>
          <button className="btn pill-text" type="button" data-add-channel>
            Добавить ещё
          </button>
          <p className="ferr" data-err="channels" />
        </div>
        <ProfileTopics categories={categories} spheres={creator?.spheres ?? []} />
      </form>
    </section>
  );
}
