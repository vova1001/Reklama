import type { Mode } from './auth';

export function registrationMode(value: unknown): Mode | undefined {
  if (value === 'creator' || value === 'business') return value;
}

export const destination: Record<Mode, string> = {
  creator: '/app/card',
  business: '/app/tasks/new',
};

// Google возвращает на /app. Храним только выбранный режим в текущей вкладке
// на время OAuth. Он даёт право показать предложение, но не меняет профиль.
const key = 'dealdo.google-registration';
const ttl = 10 * 60 * 1000;

export function rememberGoogleMode(mode: Mode | undefined) {
  try {
    if (mode) sessionStorage.setItem(key, JSON.stringify({ mode, at: Date.now() }));
    else sessionStorage.removeItem(key);
  } catch { /* Без хранилища доступен обычный вход в ленту. */ }
}

export function takeGoogleMode(): Mode | undefined {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return;
    sessionStorage.removeItem(key);
    const { mode, at } = JSON.parse(raw);
    const age = Date.now() - at;
    if (Number.isFinite(at) && age >= 0 && age < ttl) return registrationMode(mode);
  } catch { /* Повреждённые или недоступные данные не прерывают вход. */ }
}
