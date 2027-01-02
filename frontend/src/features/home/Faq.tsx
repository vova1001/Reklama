'use client';
import { useState } from 'react';
import type { Question } from '../../lib/api';
interface Props {
  faq: Question[];
}
export default function Faq(props: Props) {
  const { faq } = props;
  const [open, setOpen] = useState(() => new Set(faq.slice(0, 1).map((q) => q.id)));
  return (
    <>
      <div className="blk faq g12" id="faq">
        <div className="side" data-reveal>
          <h2>Частые вопросы</h2>
          <p className="lead">Не нашли ответ — напишите нам.</p>
          <a className="btn b-od" href="/faq">
            Все вопросы
          </a>
        </div>
        <div className="qa" data-faq>
          {faq.map((q, i) => (
            <div
              key={q.id}
              className={open.has(q.id) ? 'q q-on' : 'q'}
              data-reveal
              style={{ '--i': i } as React.CSSProperties}
            >
              <h3>
                <button
                  className="h"
                  type="button"
                  onClick={() =>
                    setOpen((previous) => {
                      const next = new Set(previous);
                      if (next.has(q.id)) next.delete(q.id);
                      else next.add(q.id);
                      return next;
                    })
                  }
                  aria-expanded={open.has(q.id) ? 'true' : 'false'}
                  aria-controls={`qa-${q.id}`}
                  id={`qh-${q.id}`}
                >
                  <span>{q.question}</span>
                  <span className="pm ring" aria-hidden="true">
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      className="ic"
                    >
                      <path d="M5 12h14" />
                      <path className="v" d="M12 5v14" />
                    </svg>
                  </span>
                </button>
              </h3>
              <div className="a" id={`qa-${q.id}`} role="region" aria-labelledby={`qh-${q.id}`}>
                <div>
                  <p>{q.answer}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
