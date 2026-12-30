// Стан завдань і Головної: чисті функції над знімком даних, черги й локальних позначок.
import { isoDate, nextCheck } from './schedule.js';

// Завдання з датою відкривається лише в свій день (рішення користувача 2026-12-21).
// Погодження з викладачем: лише симуляції й листи без підказок (рішення учня 2026-12-30, раніше — кожне завдання).
// Джерело даних підключає data.js, щоб тут лишалися чисті функції без імпорту знімка.
let src = { review: () => null, program: () => null };
export const setReviewSource = (s) => { src = s; };
// Лист без підказок: учень має лише тему (С5). Без поля level дивимося, чи є в завданні план, фрази або поради.
const HINTS = ['points_el', 'phrases', 'labels', 'tips_uk'];
const bareLetter = (t) => ['letter', 'letter_b'].includes(t.kind) && (t.level != null ? t.level === 5 : !HINTS.some((k) => t[k]?.length));
export function needsReview(t) {
  const tr = src.program()?.teacher_review;
  if (!tr?.from || !t) return false;
  if (t.sample || t.pilot || t.clean_of || t.kind === 'diagnostic' || t.daily) return false; // короткі вправи викладачці не йдуть (28.12)
  if (!t.sim && t.kind !== 'sim' && !bareLetter(t)) return false;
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
// Четвер тижня (пн–нд), до якого належить дата.
export function thursdayOf(iso) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 3);
  return isoDate(d);
}
// Чи можна друкувати бланк заздалегідь (рішення учня 23.12): погоджене — будь-коли;
// непогоджене — з четверга свого тижня, щоб у четвер надрукувати всі бланки тижня разом.
export const canPrint = (t, now = new Date()) => !reviewPending(t, now) || (!!t?.date && isoDate(now) >= thursdayOf(t.date));
export const unapproved = (t) => needsReview(t) && reviewOf(t)?.status !== 'approved';
// Бланки тижня для друку однією дією: завдання від руки з датою в цьому тижні (пн–нд), які ще можна друкувати.
export function weekBlanks(list, now = new Date()) {
  const thu = thursdayOf(isoDate(now));
  return list.filter((t) => t.date && thursdayOf(t.date) === thu && !t.reading && !isMissed(t, now) && !t.daily && canPrint(t, now) && (t.source_text || t.items || t.prompt_el) && (t.mode || 'hand') !== 'keyboard');
}
const DAY_ACC = ['неділю', 'понеділок', 'вівторок', 'середу', 'четвер', 'пʼятницю', 'суботу'];
export function opensText(t) {
  if (reviewPending(t)) return reviewOf(t)?.status === 'changes' ? 'Викладач попросив змінити завдання' : 'Чекає погодження викладача';
  const d = new Date(`${t.date}T12:00:00`);
  return `Відкриється ${d.getDay() === 2 ? 'у' : 'в'} ${DAY_ACC[d.getDay()]}, ${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}`;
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

// Пропущене не накопичується (рішення учня 28.12): день завдання минув, тож воно в архіві й борг не росте.
export const isMissed = (t, now = new Date()) => !!t?.date && t.date < isoDate(now);

// Що показати в головній картці. ctx.drill — коротка вправа на сьогодні, яку ще не зроблено.
// ctx.easy — сьогодні обрано легкий день: замість завдання дня лише коротка вправа.
export function homeCard(ctx, now = new Date()) {
  const { tasks, seenFeedback } = ctx;
  const diag = tasks.find((t) => t.kind === 'diagnostic');
  const today = isoDate(now);
  const lessons = tasks.filter((t) => t.kind !== 'diagnostic' && !t.optional && !isMissed(t, now) && !(ctx.easy && t.date === today)).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const st = (t) => taskState(t.id, ctx);

  // свіжий непереглянутий відгук важливіший за все
  const fresh = tasks.find((t) => !t.sample && st(t) === 'feedback' && !seenFeedback[t.id]);
  if (fresh) return { kind: 'feedback', task: fresh };

  if (diag && st(diag) === 'open') return { kind: 'diagnostic', task: diag };

  const waiting = tasks.find((t) => st(t) === 'sent' || st(t) === 'queued');
  const next = lessons.find((t) => st(t) === 'open');
  if (ctx.drill && !(next && next.date === today)) return { kind: 'drill', task: ctx.drill, waiting };
  if (next) return { kind: 'task', task: next, waiting, locked: isLocked(next, now) };
  if (waiting) {
    const at = sentAt(waiting.id, ctx);
    return { kind: isDelayed(at, now) ? 'delayed' : 'waiting', task: waiting, at };
  }
  return { kind: 'empty' };
}

// Посилання на бланк завдання (з текстом для кроку 1 і діагностики).
export const blankHref = (t) => (t?.source_text || t?.items || t?.prompt_el ? `#/blank?code=${encodeURIComponent(t.code || t.id)}` : '#/blank');
