'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useHomeAudience } from './HomeAudience';
import { keepShortWords } from './typography';
import Heading from './Heading';
import s from './Landing.module.css';

type Row = {
  label: string;
  detail?: string;
  badge?: string;
  featured?: boolean;
  checked?: boolean;
};

type Step = [name: string, description: string, title: string, rows: Row[], action: string];

const terms: Row[] = [
  { label: 'обзор продукта', detail: 'техническое задание', badge: 'Согласовано' },
  { label: 'сроки публикации', detail: 'договоренность с брендом', badge: 'Согласовано' },
  { label: 'вознаграждение', detail: 'безопасная сделка', badge: 'В резерве' },
];

function completed(badge: string): Row[] {
  return [
    { label: 'Контент опубликован', detail: 'бренд подтвердил выполнение', checked: true },
    { label: 'вознаграждение', detail: 'безопасная сделка', badge },
  ];
}

const flows: Step[][] = [
  [
    [
      'Регистрация блогера',
      'заполните анкету, подтвердите соцсети и отправьте анкету на модерацию',
      'Создайте анкету автора',
      ['имя или псевдоним', 'тематика контента', 'соцсети'].map(label => ({ label })),
      'Создать анкету',
    ],
    [
      'Подбор проектов',
      'платформа подбирает предложения по вашим интересам. выберите подходящий проект',
      'Подходящие партнёры',
      [
        { label: 'Mellow Lab', detail: 'уход & красота', badge: 'Смотреть', featured: true },
        { label: 'Forma Studio', detail: 'одежда & лайфстайл', badge: 'Смотреть', featured: true },
      ],
      'Каталог партнёров',
    ],
    [
      'Сделка',
      'согласуйте тз и сроки сотрудничества. оплата резервируется на платформе',
      'Условия сотрудничества',
      terms,
      '',
    ],
    [
      'Публикация',
      'создайте контент, бренд подтверждает выполнение, а вы получаете вознаграждение',
      'Коллаборация завершена',
      completed('Получено'),
      'К новым проектам',
    ],
  ],
  [
    [
      'Регистрация бренда',
      'создайте профиль компании, укажите название, сферу и соцсети',
      'Создайте анкету бренда',
      ['название компании', 'сфера деятельности', 'соцсети'].map(label => ({ label })),
      'Создать профиль',
    ],
    [
      'Задача и отклики',
      'опишите задачу, формат и бюджет. блогеры откликнутся на ваше предложение',
      'Отклики на задачу',
      [
        { label: 'Анна М.', detail: 'уход & красота', badge: 'Открыть', featured: true },
        { label: 'Виктория К.', detail: 'одежда & лайфстайл', badge: 'Открыть', featured: true },
      ],
      'Все отклики',
    ],
    [
      'Согласование',
      'выберите автора, согласуйте тз и сроки. платформа зарезервирует оплату до проверки',
      'Подтвердите условия',
      terms,
      '',
    ],
    [
      'Проверка задания',
      'сверьте публикацию с тз. после подтверждения платформа переводит оплату блогеру',
      'Задание проверено',
      completed('Выплачено'),
      'К списку задач',
    ],
  ],
];

export default function Steps() {
  const root = useRef<HTMLElement>(null);
  const { audience, selectAudience } = useHomeAudience();
  const role = audience === 'business' ? 1 : 0;
  const [index, setIndex] = useState(0);
  const step = flows[role][index];
  const [name, description] = step;
  const [displayed, setDisplayed] = useState(step);
  const [, , title, rows, action] = displayed;
  const card = useRef<HTMLDivElement>(null);
  const target = useRef(step);
  const leaving = step !== displayed;

  useLayoutEffect(() => {
    target.current = step;
  }, [step]);

  useLayoutEffect(() => {
    const node = card.current!;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !node.animate) {
      if (leaving) setDisplayed(target.current);
      return;
    }
    if (!leaving) return;
    const exit = node.animate([
      { transform: 'translateY(0)', opacity: 1 },
      { transform: 'translateY(-13px)', opacity: 1, offset: 0.65 },
      { transform: 'translateY(-16px)', opacity: 0 },
    ], { duration: 280, easing: 'ease-in-out', fill: 'forwards' });
    exit.onfinish = () => setDisplayed(target.current);
    return () => {
      exit.onfinish = null;
      exit.cancel();
    };
  }, [leaving]);

  const previous = useRef(displayed);
  useLayoutEffect(() => {
    if (previous.current === displayed) return;
    previous.current = displayed;
    const node = card.current!;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !node.animate) return;
    const enter = node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 170, easing: 'ease-out' });
    return () => enter.cancel();
  }, [displayed]);
  const pin = useRef<HTMLDivElement>(null);
  const audienceIndicator = useRef<HTMLDivElement>(null);
  const last = flows[role].length - 1;

  function stickyTop(panel: HTMLElement) {
    const controls = audienceIndicator.current!;
    const limit = panel.getBoundingClientRect().top - controls.getBoundingClientRect().top + 4;
    return Math.max(limit, Math.min(0, window.innerHeight - panel.offsetHeight));
  }

  function range() {
    const track = root.current!;
    const panel = pin.current!;
    const distance = track.offsetHeight - panel.offsetHeight;
    const inset = parseFloat(panel.style.top) || 0;
    return { distance, offset: track.getBoundingClientRect().top - inset };
  }

  useEffect(() => {
    const panel = pin.current!;
    function sync() {
      const { distance, offset } = range();
      if (distance <= 0 || !usesScrollSteps()) return;
      const progress = Math.max(0, Math.min(1, -offset / distance));
      setIndex(Math.round(progress * last));
    }
    function measure() {
      panel.style.top = usesScrollSteps() ? stickyTop(panel) + 'px' : '';
      sync();
    }
    const observer = new ResizeObserver(measure);
    observer.observe(root.current!);
    observer.observe(panel);
    measure();
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', sync);
      window.removeEventListener('resize', measure);
    };
  }, [last]);

  function usesScrollSteps() {
    return matchMedia('(min-width: 961px) and (prefers-reduced-motion: no-preference)').matches;
  }

  useLayoutEffect(() => {
    if (!usesScrollSteps()) setIndex(0);
  }, [role]);

  function go(next: number) {
    const { distance, offset } = range();
    if (distance > 0 && usesScrollSteps()) {
      window.scrollTo({ top: window.scrollY + offset + distance * next / last, behavior: 'instant' });
    }
    setIndex(next);
  }
  return (
    <section ref={root} id="steps" className={s.track}>
      <div ref={pin} className={s.pin}>
        <div className={s.steps}>
          <Heading title="У каждой коллаборации" accent="есть точка старта" />
          <div ref={audienceIndicator} className={s.switch} role="group" aria-label="Аудитория примера">
            {['Блогерам','Брендам'].map((label,i) => (
              <button key={label} type="button" aria-pressed={i === role} onClick={() => selectAudience(i === 0 ? 'creator' : 'business')}>{label}</button>
            ))}
          </div>
          <div className={s.stepText}>
            <button disabled={!index} aria-label="Предыдущий шаг" onClick={() => go(index - 1)}>←</button>
            <button disabled={index === last} aria-label="Следующий шаг" onClick={() => go(index + 1)}>→</button>
            <div aria-live="polite">
              <strong>0{index + 1}</strong><h3>{name}</h3><p>{keepShortWords(description)}</p>
            </div>
          </div>
          <div ref={card} className={s.demo} aria-hidden="true">
            <img src="/deal-do.svg" width="70" height="16" alt="" />
            <h3>{title}</h3>
            {rows.map(({ label, detail, badge, checked, featured }) => (
              <div key={label} className={s.cardRow} data-featured={featured} data-checked={checked}>
                {checked && (
                  <span className={s.check}>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                      <path d="M4 12l5 5L20 6" stroke="currentColor" strokeWidth="3" />
                    </svg>
                  </span>
                )}
                <div>
                  <span>{label}</span>
                  {detail && <span className={s.detail}>{detail}</span>}
                </div>
                {badge && <small>{badge}</small>}
              </div>
            ))}
            {action && <span>{action}</span>}
          </div>
        </div>
      </div>
    </section>
  );
}
