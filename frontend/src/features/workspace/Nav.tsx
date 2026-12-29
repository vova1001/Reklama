import Icon from '../../shared/ui/Icon';
import { NAV, type Page } from '../../content/app';
import { requireUser } from '../../server/session';
// Пункты навигации: в левой колонке (иконка + подпись; в узкой — только иконка с подсказкой) и внизу на телефоне.
// Пункты одного режима скрываются по data-mode корня (data-for-mode). Пункты с rail (Уведомления) — только в левой
// колонке: на телефоне уведомления — колокольчик в шапке. Бейдж непрочитанных заполняется после загрузки (scripts/app.ts).

interface Props {
  page: Page;
  variant: 'rail' | 'bottom';
}
export default async function Nav(props: Props & { children?: React.ReactNode }) {
  const { page, variant } = props;
  const cls = variant === 'rail' ? 'nv' : 'bn-it';
  const items = NAV.filter((n) => variant === 'rail' || !n.rail);
  const business = (await requireUser()).user.mode === 'business';

  return (
    <>
      {items.map((n) => {
        const title =
          business && variant === 'bottom' && n.id === 'create'
            ? 'Создать'
            : business && variant === 'bottom' && n.id === 'profile'
              ? 'Компания'
              : business
                ? (n.businessTitle ?? n.title)
                : n.title;
        return (
          <a
            key={n.id}
            className={cls}
            href={n.href}
            data-for-mode={n.mode}
            aria-current={page === n.id ? 'page' : undefined}
            data-tip={variant === 'rail' ? title : undefined}
            data-nav={n.id}
          >
            <Icon name={n.icon} size={24} />
            <span>{title}</span>
            {n.id === 'notifications' && <span className="bell-n" data-bell-count hidden></span>}
          </a>
        );
      })}
    </>
  );
}
