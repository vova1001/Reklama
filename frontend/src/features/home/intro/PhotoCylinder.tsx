'use client';

import { type CSSProperties, useRef, useState } from 'react';
import { HERO } from '../../../content/home';
import styles from './PhotoCylinder.module.css';

const photos = HERO.photos;
const count = photos.length;
const wrap = (index: number) => ((index % count) + count) % count;

export default function PhotoCylinder() {
  // Keep the accumulated turn so wrapping from the last photo never spins backwards.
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
      className={styles.gallery}
      aria-label="Фотографии"
      aria-roledescription="карусель"
      data-cylinder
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
        {photos.map(({ file, label }, i) => {
          const angle = ((i - turn) * 360) / count;
          const side = Math.sin((angle * Math.PI) / 180);
          const active = selected === i;
          return (
            <button
              type="button"
              key={file}
              data-photo
              className={styles.photo}
              style={{
                '--deal-turn': angle + 'deg',
                '--deal-face': -angle - side * 24 + 'deg',
              } as CSSProperties}
              aria-pressed={active}
              aria-label={label}
              tabIndex={active ? 0 : -1}
              onClick={(event) => {
                if (event.detail && swiped.current) return;
                choose(i);
              }}
            >
              <img src={'/img/' + file + '-564.webp'} alt="" draggable={false} width="564" height="800" />
            </button>
          );
        })}
      </div>
      <div className={styles.controls}>
        <button type="button" aria-label="Предыдущее фото" onClick={() => setTurn((t) => t - 1)}>
          ←
        </button>
        <span aria-live="polite" aria-atomic="true">
          {String(selected + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
        </span>
        <button type="button" aria-label="Следующее фото" onClick={() => setTurn((t) => t + 1)}>
          →
        </button>
      </div>
    </section>
  );
}
