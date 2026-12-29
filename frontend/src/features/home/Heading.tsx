'use client';
import { useEffect, useRef, useState } from 'react';
import s from './Landing.module.css';

export default function Heading({ title, accent, level = 2 }: { title: string; accent?: string; level?: 1 | 2 | 3 }) {
  const Tag = level === 1 ? 'h1' : level === 3 ? 'h3' : 'h2';
  const ref = useRef<HTMLHeadingElement>(null);
  const [shown, show] = useState(false);
  useEffect(() => {
    if (!window.IntersectionObserver || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      show(true);
      observer.disconnect();
    });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  function letters(line: string, offset: number) {
    return line.split(' ').map((word, i, words) => (
      <span key={i}>{[...word].map((letter, j) => (
        <span key={j} style={{animationDelay: (offset + words.slice(0, i).join('').length + j) * 22 + 'ms'}}>{letter}</span>
      ))}{i < words.length - 1 ? ' ' : ''}</span>
    ));
  }
  return (
    <Tag className={s.heading} ref={ref} data-shown={shown} aria-label={accent ? title + ' ' + accent : title}>
      {letters(title, 0)}
      {accent && <><br /><em>{letters(accent, title.length)}</em></>}
    </Tag>
  );
}
