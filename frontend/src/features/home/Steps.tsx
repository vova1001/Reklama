'use client';
import { useEffect, useRef, useState } from 'react';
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
  const [name, description, title, rows, action] = flows[role][index];
  useEffect(() => {
    const el = root.current!;
    function sync() {
      const travel = el.offsetHeight - window.innerHeight;
      if (travel <= 0) return;
      const progress = -el.getBoundingClientRect().top / travel;
      setIndex(Math.max(0, Math.min(3, Math.round(progress * 3))));
    }
    sync();
    window.addEventListener('scroll', sync, {passive:true});
    window.addEventListener('resize', sync);
    return () => {
      window.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, []);
  function go(next: number) {
    const el = root.current!;
    const travel = el.offsetHeight - window.innerHeight;
    if (travel > 0) window.scrollTo({top: window.scrollY + el.getBoundingClientRect().top + travel * next / 3, behavior:'instant'});
    setIndex(next);
  }
  return (
    <section ref={root} id="steps" className={s.track}>
      <div className={s.pin}>
        <div className={s.steps}>
          <Heading title="У каждой коллаборации" accent="есть точка старта" />
          <div className={s.switch}>
            {['Блогерам','Брендам'].map((label,i) => (
              <button key={label} aria-pressed={i === role} onClick={() => setRole(i)}>{label}</button>
            ))}
          </div>
          <div className={s.stepText}>
            <button disabled={!index} aria-label="Предыдущий шаг" onClick={() => go(index - 1)}>←</button>
            <button disabled={index === 3} aria-label="Следующий шаг" onClick={() => go(index + 1)}>→</button>
            <div aria-live="polite">
              <strong>0{index + 1}</strong><h3>{name}</h3><p>{description}</p>
            </div>
          </div>
          <div key={role + '-' + index} className={s.demo} aria-hidden="true">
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
