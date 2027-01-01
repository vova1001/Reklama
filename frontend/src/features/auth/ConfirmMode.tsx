'use client';

import { useState } from 'react';
import type { Mode } from '../../lib/auth';
import { api } from '../../lib/client';
import { destination } from '../../lib/registration';

export default function ConfirmMode({ mode }: { mode: Mode }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const creator = mode === 'creator';

  async function changeMode() {
    if (pending) return;
    setPending(true);
    setError('');
    const result = await api('PATCH', '/api/me/mode', { mode });
    if (result.ok) return location.replace(destination[mode]);
    if (result.status === 401) return location.replace(`/login?as=${mode}`);
    setError(result.error.message);
    setPending(false);
  }

  return (
    <>
      <h1>{creator ? 'Открыть анкету блогера?' : 'Создать задание?'}</h1>
      <p className="au-sub">
        Сейчас вы в режиме {creator ? 'бренда' : 'блогера'}. Вернуться к нему можно в кабинете.
      </p>
      <div className="ways">
        <button className="btn b-d wide" type="button" disabled={pending} onClick={changeMode}>
          {pending ? 'Переключаем…' : creator ? 'Перейти в режим блогера' : 'Перейти в режим бренда'}
        </button>
        {error && <p className="ferr" role="alert">{error}</p>}
        <a className="btn way" href="/app">В ленту</a>
      </div>
    </>
  );
}
