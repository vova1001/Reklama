import { Fragment } from 'react';
import Icon from '../../shared/ui/Icon';
import TaskBody from '../../features/listings/TaskBody';
import { formatsTitle, goal, until } from '../../lib/format';
import { hasQuota, rewardTerms } from '../../lib/reward';
import { GOALS } from '../../content/app';
import type { Task } from '../../lib/auth';
import { webLink } from '../../lib/web-link';

interface Props {
  task: Task;
}
export default function TaskPage(props: Props & { children?: React.ReactNode }) {
  const { task: t } = props;
  const where = t.nationwide ? 'Вся Россия' : t.city;
  const meta = [where, (t.categoryTitles ?? []).join(', ')].filter(Boolean).join(' · ');
  const goals = t.goals?.length
    ? t.goals
    : [{ goal: t.goal, target: t.minViews, rewardKopecks: t.rewardKopecks, link: t.link }];
  const blocks = [...t.blocks];
  if (t.script) blocks.push({ kind: 'text', title: 'Сценарий', items: [t.script] });
  if (t.requirements) blocks.push({ kind: 'text', title: 'Требования к автору', items: [t.requirements] });

  return (
    <article className="page" data-task-page={t.id} data-lb-group>
      {t.cover && (
        <button
          type="button"
          className="lb-t page-cover-b"
          data-lb
          data-src={t.cover.src}
          data-large={t.cover.large}
          data-thumb={t.cover.thumb}
          aria-label="Открыть обложку"
        >
          <img
            className="page-cover"
            src={t.cover.src}
            srcSet={`${t.cover.src} 800w, ${t.cover.large} 1600w`}
            sizes="(min-width: 768px) 720px, 100vw"
            alt=""
            width="800"
            height="450"
            decoding="async"
          />
        </button>
      )}
      {(t.brand || meta) && (
        <p className="page-meta">
          {t.brand &&
            (t.brandSlug ? (
              <a className="brand-lnk" href={`/b/${t.brandSlug}`} data-brand-link>
                {t.brand}
              </a>
            ) : (
              <span>{t.brand}</span>
            ))}
          {t.brand && meta && ' · '}
          {meta}
        </p>
      )}
      <h1 className="page-t">{t.title || 'Без названия'}</h1>
      <dl className="terms">
        {goals.map((g) => {
          const title = GOALS.find((x) => x.id === g.goal)?.title ?? g.goal;
          return (
            <Fragment key={g.goal}>
              {g.goal === 'barter' ? (
                <div>
                  <dt>
                    <Icon name="gift" size={18} />
                    Бартер
                  </dt>
                  <dd>{t.barter || 'Условия в описании'}</dd>
                </div>
              ) : (
                <>
                  {g.rewardKopecks > 0 && (
                    <div>
                      <dt>
                        <Icon name="wallet" size={18} />
                        {title}: оплата
                      </dt>
                      <dd>{rewardTerms(g)}</dd>
                    </div>
                  )}
                  {hasQuota(g) && (
                    <div>
                      <dt>
                        <Icon name="wallet" size={18} />
                        {title}: частичный результат
                      </dt>
                      <dd>Дополнительная выплата предлагается автору</dd>
                    </div>
                  )}
                  {goal(g.target, g.goal) && (
                    <div>
                      <dt>
                        <Icon name="eye" size={18} />
                        {title}: условие
                      </dt>
                      <dd>{goal(g.target, g.goal)}</dd>
                    </div>
                  )}
                </>
              )}
              {g.link && (
                <div>
                  <dt>
                    <Icon name="link" size={18} />
                    {title}: ссылка или промокод
                  </dt>
                  <dd>
                    {g.link.startsWith('http') ? (
                      <a href={webLink(g.link)} rel="nofollow noopener noreferrer ugc" target="_blank">
                        {g.link.replace(/^https?:\/\//, '')}
                      </a>
                    ) : (
                      g.link
                    )}
                  </dd>
                </div>
              )}
            </Fragment>
          );
        })}
        {t.formats.length > 0 && (
          <div>
            <dt>
              <Icon name="video" size={18} />
              Форматы
            </dt>
            <dd>{formatsTitle(t.formats)}</dd>
          </div>
        )}
        {!!t.publications?.length && (
          <div>
            <dt>
              <Icon name="list-checks" size={18} />
              Публикации
            </dt>
            <dd>
              {t.publications
                .map(
                  (p) =>
                    `${formatsTitle([p.format])}: от ${p.minCount ?? p.count} до ${p.maxCount ?? p.count}`,
                )
                .join(' · ')}
            </dd>
          </div>
        )}
        {t.address && (
          <div>
            <dt>
              <Icon name="map-pin" size={18} />
              Адрес
            </dt>
            <dd>{t.address}</dd>
          </div>
        )}
        {t.delivery && (
          <div>
            <dt>
              <Icon name="map-pin" size={18} />
              Доставка
            </dt>
            <dd>{t.delivery}</dd>
          </div>
        )}
        <div>
          <dt>
            <Icon name="link" size={18} />
            Права
          </dt>
          <dd>
            {t.usageRights === 'ads'
              ? `Органика, репосты и реклама · ${t.usageDays} дней`
              : t.usageRights === 'reposts'
                ? 'Органика и репосты'
                : 'Только органика'}
          </dd>
        </div>
        {t.publishBy && (
          <div>
            <dt>
              <Icon name="calendar" size={18} />
              Срок
            </dt>
            <dd>{until(t.publishBy, t.publishTime)}</dd>
          </div>
        )}
        {t.minFollowers > 0 && (
          <div>
            <dt>
              <Icon name="users" size={18} />
              Автор
            </dt>
            <dd>
              От {t.minFollowers.toLocaleString('ru-RU')} подписчиков
              {t.responseDays ? ` · ответ за ${t.responseDays} дн.` : ''}
            </dd>
          </div>
        )}
        <div>
          <dt>
            <Icon name={t.access === 'approval' ? 'user-round-check' : 'zap'} size={18} />
            Кто берёт
          </dt>
          <dd>{t.access === 'approval' ? 'С одобрения бизнеса' : 'Первый подходящий'}</dd>
        </div>
      </dl>
      <TaskBody blocks={blocks} photos={t.photos} videos={t.videos} />
      {props.children}
    </article>
  );
}
