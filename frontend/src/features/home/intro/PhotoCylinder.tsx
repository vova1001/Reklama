'use client';

import { type CSSProperties, useRef, useState } from 'react';
import { HERO } from '../../../content/home';
import styles from './PhotoCylinder.module.css';

const [florist, fitness, cafe, barber] = HERO.photos;
const groups = [
  [barber, fitness, cafe],
  [cafe, florist],
  [fitness, cafe, barber, florist],
];

export default function PhotoCylinder() {
  return (
    <div className={styles.gallery} data-cylinder>
      {groups.map((photos, index) => (
        <PhotoGroup key={index} photos={photos} number={index + 1} />
      ))}
    </div>
  );
}

function PhotoGroup({ photos, number }: { photos: readonly (typeof HERO.photos)[number][]; number: number }) {
  const count = photos.length;
  const wrap = (index: number) => ((index % count) + count) % count;
  const [turn, setTurn] = useState(0);
  const selected = wrap(turn);
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);

  function choose(index: number) {
    setTurn((current) => {
      const delta = wrap(index - current);
      return current + (delta > count / 2 ? delta - count : delta);
    });
  }

  return (
    <section
      className={styles.group}
      aria-label={'Группа карточек ' + number}
      aria-roledescription="карусель"
      data-group={number}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        setTurn((t) => t + (event.key === 'ArrowRight' ? 1 : -1));
      }}
    >
      <div
        className={styles.stage}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          start.current = { x: event.clientX, y: event.clientY };
          swiped.current = false;
          (event.target as Element).setPointerCapture(event.pointerId);
        }}
        onPointerCancel={() => {
          start.current = null;
        }}
        onPointerUp={(event) => {
          if (!start.current || !event.isPrimary) return;
          const dx = event.clientX - start.current.x;
          const dy = event.clientY - start.current.y;
          start.current = null;
          if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
            swiped.current = true;
            setTurn((t) => t + (dx < 0 ? 1 : -1));
          }
        }}
      >

        {photos.map(({ label, file }, i) => {
          const angle = ((i - turn) * 360) / count;
          const active = selected === i;
          return (
            <button
              type="button"
              key={label}
              data-photo
              className={styles.photo}
              style={{
                '--deal-turn': angle + 'deg',
              } as CSSProperties}
              aria-pressed={active}
              aria-label={label}
              tabIndex={active ? 0 : -1}
              onClick={(event) => {
                if (event.detail && swiped.current) return;
                if (active) setTurn((t) => t + 1);
                else choose(i);
              }}
            >
              <img src={'/img/' + file + '-564.webp'} alt="" draggable={false} width="564" height="800" />
            </button>
          );
        })}
      </div>

    </section>
  );
}
