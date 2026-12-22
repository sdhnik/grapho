// Чисті розрахунки симуляції: таймер, що не зупиняється, і бали /25.
import { setScore } from './program.js';

export const WRITE_SEC = 45 * 60;
export const READ_SEC = 30 * 60;

// Скільки секунд лишилось: відлік іде від старту, навіть коли застосунок закрито (на іспиті паузи немає).
export const remaining = (startedAt, total, now = Date.now()) => Math.max(0, total - Math.floor((now - new Date(startedAt).getTime()) / 1000));
export const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

// Читання: усі пункти 4 частин разом, двозначні виключено, нормалізовано до 25.
export function readingTotal(parts) {
  const answers = {};
  const excluded = [];
  parts.forEach((p, pi) => (p.per?.length ? p.per : Array.from({ length: p.total || 0 }, (_, i) => ({ i, ok: i < (p.correct || 0) }))).forEach((x) => {
    const k = `${pi}.${x.i}`;
    answers[k] = x.missed ? null : x.ok;
    if (x.excluded) excluded.push(k);
  }));
  return setScore(answers, excluded, 25);
}

// Письмо: А /12 + Б /13 = /25. Оцінка викладача, якщо є, головна.
export function writingTotal(fbA, fbB, tA, tB) {
  const pts = (fb, t) => (t?.score != null ? t.score : fb?.score?.points ?? null);
  const a = pts(fbA, tA), b = pts(fbB, tB);
  if (a == null || b == null) return null;
  return { a, b, total: Math.round((a + b) * 10) / 10 };
}

export const verdict15 = (x) => (x == null ? null : x >= 15 ? 'above' : 'below');
