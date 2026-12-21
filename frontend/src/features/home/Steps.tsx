'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Heading from './Heading';
import s from './Landing.module.css';

const flows = [
  [
    ['Регистрация блогера','заполните анкету, подтвердите соцсети и отправьте анкету на модерацию','Создайте анкету автора',['имя или псевдоним','тематика контента','соцсети'],'Создать анкету'],
    ['Подбор проектов','платформа подбирает предложения по вашим интересам. выберите подходящий проект','Подходящие партнёры',['Mellow Lab|Открыть','Forma Studio|Открыть'],'Каталог партнёров'],
    ['Сделка','согласуйте тз и сроки сотрудничества. оплата резервируется на платформе','Условия сотрудничества',['обзор продукта|Согласовано','сроки публикации|Согласовано','вознаграждение|В резерве'],''],
    ['Публикация','создайте контент, бренд подтверждает выполнение, а вы получаете вознаграждение','Коллаборация завершена',['✓ Контент опубликован','вознаграждение|Получено'],'К новым проектам'],
  ],
  [
    ['Регистрация бренда','создайте профиль компании, укажите название, сферу и соцсети','Создайте анкету бренда',['название компании','сфера деятельности','соцсети'],'Создать профиль'],
    ['Задача и отклики','опишите задачу, формат и бюджет. блогеры откликнутся на ваше предложение','Отклики на задачу',['Анна М.|Открыть','Виктория К.|Открыть'],'Все отклики'],
    ['Согласование','выберите автора, согласуйте тз и сроки. платформа зарезервирует оплату до проверки','Подтвердите условия',['обзор продукта|Согласовано','сроки публикации|Согласовано','вознаграждение|В резерве'],''],
    ['Проверка задания','сверьте публикацию с тз. после подтверждения платформа переводит оплату блогеру','Задание проверено',['✓ Контент опубликован','вознаграждение|Выплачено'],'К списку задач'],
  ],
] as const;

export default function Steps() {
  const root = useRef<HTMLElement>(null);
  const [role, setRole] = useState(0);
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
  const last = flows[role].length - 1;

  function stickyTop(panel: HTMLElement) {
    const controls = panel.querySelector<HTMLElement>('[aria-pressed]')!;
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
      if (distance <= 0) return;
      const progress = Math.max(0, Math.min(1, -offset / distance));
      setIndex(Math.round(progress * last));
    }
    function measure() {
      panel.style.top = stickyTop(panel) + 'px';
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

  function go(next: number) {
    const { distance, offset } = range();
    if (distance > 0) {
      window.scrollTo({ top: window.scrollY + offset + distance * next / last, behavior: 'instant' });
    }
    setIndex(next);
  }
  return (
    <section ref={root} id="steps" className={s.track}>
      <div ref={pin} className={s.pin}>
        <div className={s.steps}>
          <Heading title="У каждой коллаборации" accent="есть точка старта" />
          <div className={s.switch}>
            {['Блогерам','Брендам'].map((label,i) => (
              <button key={label} aria-pressed={i === role} onClick={() => setRole(i)}>{label}</button>
            ))}
          </div>
          <div className={s.stepText}>
            <button disabled={!index} aria-label="Предыдущий шаг" onClick={() => go(index - 1)}>←</button>
            <button disabled={index === last} aria-label="Следующий шаг" onClick={() => go(index + 1)}>→</button>
            <div aria-live="polite">
              <strong>0{index + 1}</strong><h3>{name}</h3><p>{description}</p>
            </div>
          </div>
          <div ref={card} className={s.demo} aria-hidden="true">
            <img src="/deal-do.svg" width="70" height="16" alt="" />
            <h3>{title}</h3>
            {rows.map(row => {
              const [text, badge] = row.split('|');
              return <div key={text}>{text}{badge && <small>{badge}</small>}</div>;
            })}
            {action && <span>{action}</span>}
          </div>
        </div>
      </div>
    </section>
  );
}
