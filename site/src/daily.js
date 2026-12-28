// Короткі щоденні вправи (daily/<дата>-K.json, програма, редакція 3). Чисті функції без DOM.
// kind 'drill' перевіряє застосунок одразу; інші види (вівторок) пишуться від руки й ідуть на перевірку, як звичайні тексти.
// Файл <дата>-E.json — «Сьогодні легко»: три фрази замість завдання дня.
import { recalled } from './recall.js';

export const EASY_PER_WEEK = 2;
export const EASY_ITEMS = 3;
export const isDrill = (t) => t?.kind === 'drill';
export const easyId = (date) => `${date}-E`;

const parse = (iso) => new Date(`${iso}T12:00:00`);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function monday(day) {
  const d = parse(day);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return iso(d);
}

// Скільки легких днів уже взято цього тижня (пн–нд).
export function easyUsed(easyDays, today) {
  const from = monday(today);
  const end = parse(from);
  end.setDate(end.getDate() + 6);
  const to = iso(end);
  return new Set(easyDays.filter((d) => d >= from && d <= to)).size;
}
export const canEasy = (easyDays, today) => easyDays.includes(today) || easyUsed(easyDays, today) < EASY_PER_WEEK;

export const drillItems = (t, easy) => (easy ? (t.items || []).slice(0, EASY_ITEMS) : t.items || []);

// Підказка без відповіді: перша літера кожного слова й кількість літер.
export const hintFor = (answer) =>
  answer
    .replace(/[.,!;:·]+/g, '')
    .split(/\s+/)
    .map((w) => `${w[0]}${'·'.repeat(Math.max(0, [...w].length - 1))}`)
    .join(' ');

// Підсумок: самостійно / з підказкою / не згадано й окремо помилки наголосу, правопису, форми.
export function drillSummary(answers) {
  const n = (f) => answers.filter(f).length;
  return {
    total: answers.length,
    own: n((a) => recalled(a.outcome) && !a.hint),
    hinted: n((a) => recalled(a.outcome) && a.hint),
    lost: n((a) => !recalled(a.outcome)),
    clean: n((a) => a.outcome === 'correct' && !a.hint),
    accent: n((a) => a.outcome === 'accent'),
    spelling: n((a) => a.outcome === 'spelling'),
    grammar: n((a) => a.outcome === 'grammar'),
  };
}
