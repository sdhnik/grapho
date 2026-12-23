// Стан завдань і Головної: чисті функції над знімком даних, черги й локальних позначок.
import { isoDate, nextCheck } from './schedule.js';

// Завдання з датою відкривається лише в свій день (рішення користувача 2026-12-21).
// Погодження з викладачем (рішення учня 2026-12-23): нове завдання відкривається лише після «Εγκρίνω».
// Джерело даних підключає data.js, щоб тут лишалися чисті функції без імпорту знімка.
let src = { review: () => null, program: () => null };
export const setReviewSource = (s) => { src = s; };
export function needsReview(t) {
  const tr = src.program()?.teacher_review;
  if (!tr?.from || !t) return false;
  if (t.sample || t.pilot || t.clean_of || t.sim || t.kind === 'diagnostic' || t.source === 'teacher') return false;
  return (t.date || '9999-12-31') >= tr.from;
}
export const reviewOf = (t) => (t ? src.review(t.id) : null);
export function reviewPending(t, now = new Date()) {
  if (!needsReview(t)) return false;
  if (reviewOf(t)?.status === 'approved') return false;
  const tr = src.program()?.teacher_review || {};
  if (tr.fallback === 'open' && t.date && t.date <= isoDate(now)) return false;
  return true;
}
export const isLocked = (t, now = new Date()) => (!!t?.date && t.date > isoDate(now)) || reviewPending(t, now);
// Чи можна друкувати бланк заздалегідь: лише погоджене завдання.
export const canPrint = (t) => !reviewPending(t);
const DAY_ACC = ['неділю', 'понеділок', 'вівторок', 'середу', 'четвер', 'пʼятницю', 'суботу'];
export function opensText(t) {
  if (reviewPending(t)) return reviewOf(t)?.status === 'changes' ? 'Викладач попросив змінити завдання' : 'Чекає погодження викладача';
  const d = new Date(`${t.date}T12:00:00`);
  return `Відкриється в ${DAY_ACC[d.getDay()]}, ${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// Стан одного завдання.
//   open — ще не надіслано; queued — чекає інтернету; sent — у репозиторії, відгуку ще немає;
//   feedback — відгук готовий.
export function taskState(id, { textFor, feedbackFor, queuedIds, sentLocal }) {
  if (feedbackFor(id)) return 'feedback';
  if (queuedIds.includes(id)) return 'queued';
  if (textFor(id) || sentLocal[id]) return 'sent';
  return 'open';
}

// Час надсилання: з text.json або локальної позначки.
export const sentAt = (id, { textFor, sentLocal }) => textFor(id)?.submitted_at || sentLocal[id] || null;

// Чи затримується перевірка: минула година після очікуваної перевірки, а відгуку немає.
export function isDelayed(submitted, now = new Date()) {
  if (!submitted) return false;
  const due = nextCheck(new Date(submitted));
  return now - due > 60 * 60 * 1000;
}

// Що показати в головній картці.
export function homeCard(ctx, now = new Date()) {
  const { tasks, seenFeedback } = ctx;
  const diag = tasks.find((t) => t.kind === 'diagnostic');
  const lessons = tasks.filter((t) => t.kind !== 'diagnostic' && !t.optional);
  const st = (t) => taskState(t.id, ctx);

  // свіжий непереглянутий відгук важливіший за все
  const fresh = tasks.find((t) => !t.sample && st(t) === 'feedback' && !seenFeedback[t.id]);
  if (fresh) return { kind: 'feedback', task: fresh };

  if (diag && st(diag) === 'open') return { kind: 'diagnostic', task: diag };

  const waiting = tasks.find((t) => st(t) === 'sent' || st(t) === 'queued');
  const next = lessons.find((t) => st(t) === 'open');
  if (next) return { kind: 'task', task: next, waiting, locked: isLocked(next, now) };
  if (waiting) {
    const at = sentAt(waiting.id, ctx);
    return { kind: isDelayed(at, now) ? 'delayed' : 'waiting', task: waiting, at };
  }
  return { kind: 'empty' };
}

// Посилання на бланк завдання (з текстом для кроку 1 і діагностики).
export const blankHref = (t) => (t?.source_text || t?.items || t?.prompt_el ? `#/blank?code=${encodeURIComponent(t.code || t.id)}` : '#/blank');
