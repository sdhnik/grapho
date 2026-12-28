// Картки: колоди «З моїх листів» і «Формули», інтервали 1-3-7-14-30-60, журнали відповідей.
// Чисті функції без DOM, щоб їх можна було перевіряти тестами.
import { normalize } from './greek.js';
import { groupKind } from './marks.js';
import { FORMULAS } from './formulas.js';
import { assess } from './recall.js';

export const STEPS = [1, 3, 7, 14, 30, 60];
const DAY = 86400000;
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (isoDay, n) => {
  const [y, m, d] = isoDay.split('-').map(Number);
  return iso(new Date(y, m - 1, d + n));
};

// Картки з відгуків: state/cards-new.json (пише перевірка) + cards з відгуків, яких там ще немає.
// Пробні тексти (S-…) не беруться, архівні картки (state/cards-archive.json) теж: їхні відповіді лишаються в журналах.
export function mineCards(cardsNew = [], feedbacks = [], isSample = () => false, archive = []) {
  const out = new Map();
  const archived = new Set(archive.map((a) => a.c));
  const add = (c, source, added) => {
    if (!c?.correct || c.certain === false || /^S-/.test(source || '') || isSample(source)) return;
    const id = `m:${source || ''}:${normalize(c.correct)}`;
    if (!archived.has(id) && !out.has(id)) out.set(id, { id, deck: 'mine', group: c.group || 'граматика', kind: groupKind(c.group), wrote: c.wrote || '', correct: c.correct, rule_uk: c.rule_uk || '', source: source || '', added: added || '' });
  };
  for (const c of cardsNew) add(c, c.source, c.added);
  for (const fb of feedbacks) for (const c of fb.cards || []) add(c, fb.id, (fb.checked_at || '').slice(0, 10));
  return [...out.values()];
}

export const formulaCards = () => FORMULAS.map((f) => ({ ...f, deck: 'formulas', kind: 'formula' }));

// Речення з розшифровки, де стоїть помилкове слово: для картки «встав правильну форму».
export function contextFor(card, transcript = '') {
  if (!card.wrote || !transcript) return null;
  const sentences = normalize(transcript).match(/[^.;!?]+[.;!?]*/g) || [];
  const want = normalize(card.wrote).toLowerCase();
  for (const s of sentences) {
    const words = s.trim().split(/\s+/);
    const i = words.findIndex((w) => w.toLowerCase().replace(/[^\p{L}']/gu, '') === want.replace(/[^\p{L}']/gu, ''));
    if (i >= 0) {
      const w = words[i];
      const m = w.match(/^([^\p{L}]*)([\p{L}'’]+)([^\p{L}]*)$/u);
      return { before: words.slice(0, i).join(' '), after: words.slice(i + 1).join(' '), lead: m ? m[1] : '', trail: m ? m[3] : '' };
    }
  }
  return null;
}

// Перевірка відповіді. Помилка: точний збіг (регістр першої літери не важить).
// Формула: наголоси й апостроф важать; регістр, кінцеві розділові знаки й зайві пробіли ні; також варіанти з `also`.
const loose = (s) => normalize(s).toLowerCase().replace(/[.,!;:·]+$/u, '').replace(/\s*([,.!;:])\s*/g, '$1 ').replace(/\s+/g, ' ').trim();
export function checkAnswer(card, typed) {
  if (card.kind === 'formula') return [card.el, ...(card.also || [])].some((v) => loose(v) === loose(typed));
  return normalize(typed).toLowerCase() === normalize(card.correct).toLowerCase();
}

// Вид помилки у набраній відповіді (recall.js). near — фразу згадано, але з помилкою в наголосі чи правописі:
// картка повернеться завтра, проте рівень не скидається. Для карток на саму помилку (наголос, правопис) поблажки немає.
export function judge(card, typed) {
  const ok = checkAnswer(card, typed);
  const answers = card.kind === 'formula' ? [card.el, ...(card.also || [])] : [card.correct];
  const outcome = ok ? 'correct' : assess(answers, typed).outcome;
  // різниця лише в апострофі чи розділових знаках — правопис
  const o = !ok && outcome === 'correct' ? 'spelling' : outcome;
  return { ok, outcome: o, near: !ok && card.kind === 'formula' && ['accent', 'spelling'].includes(o) };
}

// Скільки секунд насправді йде на картку: паузи між відповідями одного дня за останні 3 дні з картками.
export function cardSeconds(answers, fallback = 24) {
  const byDay = {};
  for (const a of answers) (byDay[iso(new Date(a.at))] ||= []).push(new Date(a.at).getTime());
  const gaps = Object.keys(byDay).sort().slice(-3).flatMap((d) => {
    const t = byDay[d].sort((a, b) => a - b);
    return t.slice(1).map((x, i) => (x - t[i]) / 1000).filter((g) => g <= 180); // довша пауза — перерва, не картка
  });
  return gaps.length < 5 ? fallback : Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length);
}
// Карток на день, щоб вкластися в погоджені 4 хвилини (рішення учня 28.12): скорочуємо кількість, а не додаємо час.
export const CARD_BUDGET = 240;
export const dayLimit = (answers) => Math.max(3, Math.min(DAY_MAX, Math.floor(CARD_BUDGET / Math.max(1, cardSeconds(answers)))));
export const NEW_FORMULAS = 2;

// Стан колоди з журналів: [{ c, ok, at, hint }] з усіх пристроїв, у порядку часу.
// Правильно — на рівень вище (1, 3, 7, 14, 30, 60 днів); з підказкою — рівень не росте, завтра;
// помилка — на початок, завтра. Одна картка рахується раз на день (перша відповідь дня).
export function replay(answers) {
  const st = {};
  const sorted = [...answers].sort((a, b) => (a.at || '').localeCompare(b.at || ''));
  for (const a of sorted) {
    const day = iso(new Date(a.at));
    const s = st[a.c] || { level: 0, due: null, seen: 0, last: null };
    if (s.last === day) continue;
    s.seen++;
    s.last = day;
    if (a.ok && !a.hint) {
      s.due = addDays(day, STEPS[Math.min(s.level, STEPS.length - 1)]);
      s.level = Math.min(s.level + 1, STEPS.length);
    } else {
      if (!a.ok && !a.near) s.level = 0;
      s.due = addDays(day, 1);
    }
    st[a.c] = s;
  }
  return st;
}

// Статус картки для смужки колоди: нова / повторюється / вивчена (інтервал від 14 днів).
export const cardStatus = (s) => (!s ? 'new' : s.level >= 4 ? 'learned' : 'learning');

// Найбільше показів на день, разом із простроченими й обома колодами (близько 3 хвилин).
export const DAY_MAX = 8;

// Сесія на сьогодні: спершу ті, що на сьогодні чи прострочені (найдавніші першими), далі нові (свої помилки першими).
// Разом з уже зробленими сьогодні не більше perDay; решта прострочених чекає завтра й не губиться.
export function sessionFor(cards, st, today, perDay = DAY_MAX, deck = null, newFormulas = Infinity) {
  const pool = deck ? cards.filter((c) => c.deck === deck) : cards;
  const answeredToday = Object.values(st).filter((s) => s.last === today).length;
  const formulasToday = pool.filter((c) => c.deck === 'formulas' && st[c.id]?.seen === 1 && st[c.id].last === today).length;
  const room = Math.max(0, Math.min(perDay, DAY_MAX) - answeredToday);
  const waiting = pool.filter((c) => st[c.id] && st[c.id].last !== today && st[c.id].due <= today).sort((a, b) => st[a.id].due.localeCompare(st[b.id].due));
  const due = waiting.slice(0, room);
  const fresh = pool.filter((c) => !st[c.id]).sort((a, b) => (a.deck === b.deck ? 0 : a.deck === 'mine' ? -1 : 1))
    .filter(((left) => (c) => c.deck !== 'formulas' || left-- > 0)(newFormulas - formulasToday))
    .slice(0, room - due.length);
  return { due, fresh, all: [...due, ...fresh], later: waiting.length - due.length };
}

// Скільки карток на кожен з наступних днів (за станом після сьогоднішніх відповідей).
export function upcoming(cards, st, today, days = 5) {
  return Array.from({ length: days }, (_, i) => {
    const d = addDays(today, i);
    const n = cards.filter((c) => st[c.id] && (i === 0 ? st[c.id].due <= d && st[c.id].last !== today : st[c.id].due === d)).length;
    return { day: d, n };
  });
}

// Скільки карток покаже завтрашня сесія: ті, що на завтра, і ті, що сьогодні не вмістилися, але не більше денної межі.
export const tomorrowCount = (up, later, perDay = DAY_MAX) => Math.min(perDay, DAY_MAX, (up[1]?.n || 0) + later);

// Серія: днів поспіль з картками, до сьогодні (або до вчора, якщо сьогодні ще не було).
export function streak(answers, today) {
  const days = new Set(answers.map((a) => iso(new Date(a.at))));
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / DAY);
