import { stripAccents } from './greek.js';
import { independent } from './levels.js';

// Чисті розрахунки для екрана «Прогрес» (макети Progress, ProgressScrolled, ProgressDesktop, ProgressMedal).
// texts: [{ id, at (ISO подання), kind, step, words, fb, teacher }], reading: [{ at, correct, total, rtype, looked }].

const DAY = 86400000;
const pad = (n) => String(n).padStart(2, '0');
export const isoD = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => new Date(`${s.slice(0, 10)}T12:00:00`);
const localDay = (at) => isoD(new Date(at));

// Неділя тижня (тиждень пн–нд), у якому лежить дата.
export function weekEnd(day) {
  const d = parse(day);
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  return isoD(d);
}
const addDays = (day, n) => { const d = parse(day); d.setDate(d.getDate() + n); return isoD(d); };

// Серія тижнів, у яких надіслано хоч один текст. Поточний тиждень серію не обриває, поки він триває.
export function weekStreak(texts, today) {
  const weeks = new Set(texts.filter((t) => t.at).map((t) => weekEnd(localDay(t.at))));
  let w = weekEnd(today);
  if (!weeks.has(w)) w = addDays(w, -7);
  let n = 0;
  while (weeks.has(w)) { n++; w = addDays(w, -7); }
  return n;
}

// Бал тексту в одному масштабі: частка від максимуму (0..1) і, де можна, бал /25.
export function textScore(t) {
  const s = t.fb?.score;
  if (!s) return null;
  if (s.percent != null) return { ratio: s.percent / 100, of25: null };
  if (s.points != null && s.max) {
    const teacher = t.teacher?.score != null && t.teacher?.max ? t.teacher.score / t.teacher.max : null;
    const ratio = s.points / s.max;
    return { ratio, of25: s.max === 25 ? s.points : null, teacher, scaled: (teacher ?? ratio) * 25 };
  }
  return null;
}

// Прогноз письма (редакція 3): лише самостійні рукописні роботи — рівень С5 (сама умова), прямо вказано «без допомоги»,
// не додаткові завдання викладача. Менше 3 таких робіт — прогнозу немає. Середнє останніх 3,
// оцінка викладача важить удвічі; діапазон ±3, поки текстів менше 5, далі ±1.
export const FORECAST_MIN = 3;
export const countsForForecast = (t) => t.input !== 'keyboard' && !t.optional && independent(t.level, t.help) && textScore(t)?.scaled != null;
export function writingForecast(texts) {
  const list = texts.filter(countsForForecast).sort((a, b) => (a.at || '').localeCompare(b.at || ''));
  if (list.length < FORECAST_MIN) return null;
  const last = list.slice(-3);
  let sum = 0, w = 0;
  for (const t of last) {
    const sc = textScore(t);
    const ww = sc.teacher != null ? 2 : 1;
    sum += sc.scaled * ww; w += ww;
  }
  return band(sum / w, list.length);
}

// Прогноз читання: частка правильних у вправах, переведена в /25.
export function readingForecast(reading) {
  const list = reading.filter((r) => r.total).sort((a, b) => (a.at || '').localeCompare(b.at || ''));
  if (!list.length) return null;
  const last = list.slice(-3);
  const v = last.reduce((s, r) => s + (r.correct / r.total) * 25, 0) / last.length;
  return band(v, list.length);
}

function band(v, n) {
  const d = n < 5 ? 3 : 1;
  const lo = Math.max(0, Math.round(v - d));
  const hi = Math.min(25, Math.round(v + d));
  return { lo, hi, n, mid: Math.round(v), verdict: lo >= 15 ? 'above' : hi < 15 ? 'below' : 'edge' };
}

// Тижневий графік: останні `weeks` тижнів до поточного. Кроки 1–4 — % від максимуму, крок 5+ — бал /25.
export function weeklyWriting(texts, today, weeks = 6) {
  const out = [];
  let w = weekEnd(today);
  for (let i = 0; i < weeks; i++) { out.unshift({ week: w, pct: [], of25: [] }); w = addDays(w, -7); }
  const byWeek = Object.fromEntries(out.map((x) => [x.week, x]));
  for (const t of texts) {
    if (!t.at) continue;
    const row = byWeek[weekEnd(localDay(t.at))];
    const sc = textScore(t);
    if (!row || !sc) continue;
    if ((t.step ?? 1) >= 5 && sc.scaled != null) row.of25.push(sc.scaled);
    else row.pct.push(sc.ratio * 100);
  }
  return out.map((x) => ({
    week: x.week,
    pct: x.pct.length ? Math.round(x.pct.reduce((a, b) => a + b, 0) / x.pct.length) : null,
    of25: x.of25.length ? Math.round(x.of25.reduce((a, b) => a + b, 0) / x.of25.length) : null,
  }));
}

export function weeklyReading(reading, today, weeks = 6) {
  const out = [];
  let w = weekEnd(today);
  for (let i = 0; i < weeks; i++) { out.unshift({ week: w, v: [] }); w = addDays(w, -7); }
  const byWeek = Object.fromEntries(out.map((x) => [x.week, x]));
  for (const r of reading) {
    const row = r.at && byWeek[weekEnd(localDay(r.at))];
    if (row && r.total) row.v.push((r.correct / r.total) * 25);
  }
  return out.map((x) => ({ week: x.week, of25: x.v.length ? Math.round(x.v.reduce((a, b) => a + b, 0) / x.v.length) : null }));
}

// Групи помилок (одна шкала з відгуків).
export const GROUPS = [
  { key: 'наголос', title: 'Наголос', color: '#8A5A00', soft: '#FCEBC7' },
  { key: 'граматика', title: 'Граматика', color: '#B3261E', soft: '#F8D7D4' },
  { key: 'правопис', title: 'Правопис', color: '#1F5FB8', soft: '#D9E5F7' },
  { key: 'лексика', title: 'Лексика й порядок слів', color: '#6B3FA0', soft: '#E6DCF3' },
  { key: 'пунктуація', title: 'Пунктуація', color: '#4F5A5E', soft: '#E1E6E7' },
  { key: 'регістр', title: 'Регістр', color: '#0B7A70', soft: '#D3F0EC' },
];
export const groupOf = (g = '') => {
  const s = g.toLowerCase();
  return GROUPS.find((x) => s.startsWith(x.key.slice(0, 5)))?.key || (s.includes('поряд') ? 'лексика' : s.includes('регістр') ? 'регістр' : 'граматика');
};

// Найчастіші помилки за останні `weeks` тижнів: помилок на текст по тижнях і тренд.
export function topErrors(texts, today, weeks = 6, top = 3) {
  const from = addDays(weekEnd(today), -7 * weeks + 1);
  const list = texts.filter((t) => t.fb && t.at && localDay(t.at) >= from);
  if (!list.length) return [];
  const weekList = [];
  let w = weekEnd(today);
  for (let i = 0; i < weeks; i++) { weekList.unshift(w); w = addDays(w, -7); }
  const rows = GROUPS.map((g) => ({ ...g, total: 0, perWeek: weekList.map(() => ({ errs: 0, texts: 0 })) }));
  for (const t of list) {
    const wi = weekList.indexOf(weekEnd(localDay(t.at)));
    for (const r of rows) r.perWeek[wi].texts++;
    for (const c of t.fb.corrections || []) {
      const r = rows.find((x) => x.key === groupOf(c.group));
      r.total++; r.perWeek[wi].errs++;
    }
  }
  return rows
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, top)
    .map((r) => {
      const bars = r.perWeek.map((x) => (x.texts ? x.errs / x.texts : null));
      const vals = bars.filter((x) => x != null);
      const first = vals[0], last = vals[vals.length - 1];
      const trend = vals.length < 2 ? 'new' : last < first - 0.4 ? 'better' : last > first + 0.4 ? 'worse' : 'same';
      return { key: r.key, title: r.title, color: r.color, soft: r.soft, total: r.total, bars, first: round1(first), last: round1(last), trend };
    });
}
const round1 = (x) => (x == null ? null : Math.round(x * 10) / 10);

// Медалі (6, як у макеті). Кожна: earned (дата або null) і прогрес для картки.
export function medals({ texts, reading, cardAnswers, streak, writing }) {
  const own = texts.filter((t) => t.fb);
  const long = own.filter((t) => (t.fb.score?.total_words ?? t.words ?? 0) >= 80 && ['letter', 'message', 'minitext', 'sim'].includes(t.kind)).sort(byAt)[0];
  const sims = own.filter((t) => t.kind === 'sim' || t.fb.score?.max === 25).sort(byAt);
  const pass = sims.find((t) => (t.teacher?.score ?? t.fb.score?.points ?? 0) >= 15);
  const types = new Set(reading.map((r) => r.rtype).filter(Boolean));
  const card100 = cardAnswers.length >= 100 ? [...cardAnswers].sort(byAt)[99] : null;
  const bestLen = Math.max(0, ...own.map((t) => t.fb.score?.total_words ?? t.words ?? 0));
  return [
    { id: 'long', icon: 'pen', title: 'Перший лист 80+ слів', earned: long ? localDay(long.at) : null, how: 'Напиши лист або текст від 80 слів. Тексти 80–100 слів починаються в кроці 6, з 8 березня.', now: `${bestLen} з 80 слів`, ratio: Math.min(1, bestLen / 80) },
    { id: 'streak4', icon: 'flame', title: '4 тижні поспіль', earned: streak >= 4 ? 'так' : null, how: 'Надсилай хоч один текст щотижня чотири тижні поспіль.', now: `${streak} з 4 тижнів`, ratio: Math.min(1, streak / 4) },
    { id: 'cards100', icon: 'cards', title: '100 карток', earned: card100 ? localDay(card100.at) : null, how: 'Дай 100 відповідей у картках.', now: `${Math.min(cardAnswers.length, 100)} з 100`, ratio: Math.min(1, cardAnswers.length / 100) },
    { id: 'pass15', icon: 'medal', title: 'Поріг 15 у письмі', earned: pass ? localDay(pass.at) : null, how: 'Набери 15 з 25 у симуляції письма. Перша контрольна робота — 14 березня.', now: writing ? `${writing.lo}–${writing.hi} з 25` : 'прогнозу ще немає', ratio: writing ? Math.min(1, writing.mid / 15) : 0 },
    { id: 'sim1', icon: 'timer', title: 'Перша симуляція', earned: sims[0] ? localDay(sims[0].at) : null, how: 'Пройди повну симуляцію письма: 45 хвилин, завдання А і Б від руки.', now: sims.length ? 'є' : 'ще не було', ratio: sims.length ? 1 : 0 },
    { id: 'read4', icon: 'book', title: 'Усі 4 типи читання', earned: types.size >= 4 ? localDay([...reading].sort(byAt).find((r, i, a) => new Set(a.slice(0, i + 1).map((x) => x.rtype)).size >= 4)?.at || reading[0].at) : null, how: 'Зроби вправи всіх 4 типів читання: правда чи ні, закінчення речень, вибір відповіді, пропуски.', now: `${types.size} з 4 типів`, ratio: types.size / 4 },
  ];
}
const byAt = (a, b) => (a.at || '').localeCompare(b.at || '');

// Прогрес поточного кроку: скільки завдань кроку перевірено з усіх завдань кроку.
export function stepProgress(stepTasks, done) {
  const total = stepTasks.length;
  const n = stepTasks.filter((t) => done(t.id)).length;
  return { n, total, ratio: total ? n / total : 0 };
}
// Челендж тижня: файл challenges/<неділя>.json від перевірки (на основі вже запланованих завдань, без нового навантаження).
// kind: 'texts_with' — слова у текстах цього тижня (рахує застосунок), 'cards_days' — днів з картками, інакше — done з файлу.
export function challengeProgress(ch, { texts = [], cardDays = [], week }) {
  if (!ch) return null;
  const from = addDays(week, -6);
  const inWeek = (at) => { const d = localDay(at); return d >= from && d <= week; };
  let done = ch.done ?? 0;
  if (ch.kind === 'texts_with' && ch.words?.length) {
    const norm = (x) => stripAccents(x).toLowerCase();
    const has = (body, w) => norm(body).split(/[^\p{L}]+/u).includes(norm(w));
    done = texts.filter((t) => t.at && inWeek(t.at) && t.body && ch.words.every((w) => has(t.body, w))).length;
  } else if (ch.kind === 'cards_days') {
    done = new Set(cardDays.filter((d) => d >= from && d <= week)).size;
  }
  const target = ch.target || 1;
  return { title: ch.title_uk, medal: ch.medal_uk || null, done: Math.min(done, target), target, ratio: Math.min(1, done / target) };
}
export const _addDays = addDays;
export const DAY_MS = DAY;
