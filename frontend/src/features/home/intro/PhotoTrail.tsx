'use client';
import { useEffect, useRef } from 'react';
import styles from './Intro.module.css';

export default function PhotoTrail({ photos }: { photos: readonly string[] }) {
  const trail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const layer = trail.current!;
    const hero = layer.parentElement!;
    const allowed = matchMedia(
      '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)',
    );
    let lastX = -Infinity,
      lastY = 0,
      index = 0;
    const active: HTMLImageElement[] = [];
    function move(event: PointerEvent) {
      if (!allowed.matches || event.pointerType === 'touch') return;
      const rect = layer.getBoundingClientRect();
      const x = event.clientX - rect.left,
        y = event.clientY - rect.top;
      if (
        x < 0 ||
        y < 0 ||
        x > rect.width ||
        y > rect.height ||
        Math.hypot(x - lastX, y - lastY) < Math.min(188, rect.width / 4)
      )
        return;
      lastX = x;
      lastY = y;
      const card = layer.children[index++ % photos.length] as HTMLImageElement;
      card.style.left = Math.min(rect.width - card.offsetWidth, Math.max(0, x - card.offsetWidth / 2)) + 'px';
      card.style.top =
        Math.min(rect.height - card.offsetHeight, Math.max(0, y - card.offsetHeight / 2)) + 'px';
      // The design shows three cards, with each older card fading behind the next.
      active.unshift(card);
      if (active.length > 3)
        active
          .pop()!
          .getAnimations()
          .forEach((a) => a.cancel());
      active.forEach((image, age) => {
        image.style.zIndex = String(3 - age);
        const opacity = age ? Math.min(Number(getComputedStyle(image).opacity), age === 1 ? 0.56 : 0.32) : 1;
        image.getAnimations().forEach((a) => a.cancel());
        image.animate([{ opacity }, { opacity: 0 }], { duration: 850 - age * 160, easing: 'ease-in' });
      });
    }
    function clear() {
      active.length = 0;
      lastX = -Infinity;
      layer.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    }
    hero.addEventListener('pointermove', move);
    hero.addEventListener('pointerleave', clear);
    allowed.addEventListener('change', clear);
    return () => {
      hero.removeEventListener('pointermove', move);
      hero.removeEventListener('pointerleave', clear);
      allowed.removeEventListener('change', clear);
      clear();
    };
  }, [photos]);
  return (
    <div ref={trail} className={styles.trail} data-trail aria-hidden="true">
      {photos.map((photo) => (
        <img alt="" key={photo} src={'/img/' + photo + '-564.webp'} decoding="async" fetchPriority="low" />
      ))}
    </div>
  );
}
