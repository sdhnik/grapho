// Оцінювання відповіді з пам’яті: окремо пам’ять, наголос, правопис і граматика.
// Неправильний наголос не означає, що слово забуто.
import { normalize, stripAccents } from './greek.js';

export const OUTCOMES = {
  correct: { title: 'правильно', recalled: true },
  accent: { title: 'слово згадано, помилка в наголосі', recalled: true },
  spelling: { title: 'слово згадано, помилка в правописі', recalled: true },
  grammar: { title: 'слово згадано, помилка у формі або артиклі', recalled: true },
  not_recalled: { title: 'не згадано', recalled: false },
};
export const recalled = (o) => !!OUTCOMES[o]?.recalled;

const clean = (s) => normalize(s).toLowerCase().replace(/[.,!;:·«»"()…–—-]+/gu, ' ').replace(/\s+/g, ' ').trim();
const plain = (s) => stripAccents(s).replace(/ς/g, 'σ');
// Однакове звучання: η/ι/υ/ει/οι, ο/ω, ε/αι. Така різниця — правопис.
const sound = (s) => plain(s).replace(/ει|οι|υι|η|υ/g, 'ι').replace(/αι/g, 'ε').replace(/ω/g, 'ο').replace(/(.)\1/g, '$1');

const FUNCTION = new Set(['ο', 'η', 'το', 'οι', 'τα', 'τον', 'την', 'τη', 'του', 'τησ', 'των', 'τουσ', 'τισ', 'ενασ', 'μια', 'ενα', 'εναν', 'ενοσ', 'μιασ', 'στο', 'στη', 'στην', 'στον', 'στα', 'στουσ', 'στισ', 'σε']);
const BE = new Set(['ειμαι', 'εισαι', 'ειναι', 'ειμαστε', 'ειστε']);

export function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

// Пара «написано — треба» → рівень помилки: 0 немає, 1 наголос, 2 правопис, 3 граматика, 9 інше слово.
function pair(w, t) {
  if (w === t) return 0;
  const a = plain(w), b = plain(t);
  if (a === b) return 1;
  if (sound(w) === sound(t)) return 2;
  if (FUNCTION.has(a) && FUNCTION.has(b)) return 3;
  if (BE.has(a) && BE.has(b)) return 3;
  let same = 0;
  while (same < a.length && same < b.length && a[same] === b[same]) same++;
  // та сама основа, інше закінчення
  if (same >= 3 && same >= Math.max(a.length, b.length) - 3 && a.slice(same) !== b.slice(same) && (same < b.length || same < a.length) && Math.max(a.length, b.length) - same <= 3 && same >= Math.min(a.length, b.length) - 2) return 3;
  const max = b.length <= 4 ? 1 : 2;
  return b.length > 2 && distance(a, b) <= max ? 2 : 9;
}

// Вирівнювання слів: пропущене чи зайве службове слово — граматика, пропущене змістове — не згадано.
function compare(typed, target) {
  const a = typed.split(' '), b = target.split(' ');
  const gap = (w) => (FUNCTION.has(plain(w)) ? 3 : 9);
  const cost = Array.from({ length: a.length + 1 }, () => []);
  cost[0][0] = [0, 0]; // [сума, найгірше]
  const add = (c, x) => [c[0] + x, Math.max(c[1], x)];
  const better = (...list) => list.sort((x, y) => x[1] - y[1] || x[0] - y[0])[0];
  for (let i = 0; i <= a.length; i++)
    for (let j = 0; j <= b.length; j++) {
      if (!i && !j) continue;
      const opts = [];
      if (i) opts.push(add(cost[i - 1][j], gap(a[i - 1])));
      if (j) opts.push(add(cost[i][j - 1], gap(b[j - 1])));
      if (i && j) opts.push(add(cost[i - 1][j - 1], pair(a[i - 1], b[j - 1])));
      cost[i][j] = better(...opts);
    }
  const worst = cost[a.length][b.length][1];
  if (worst < 9) return worst;
  // ті самі слова в іншому порядку — теж граматика
  return [...a].sort().join(' ') === [...b].sort().join(' ') ? 3 : 9;
}

const KIND = { 0: 'correct', 1: 'accent', 2: 'spelling', 3: 'grammar', 9: 'not_recalled' };

// answers — усі прийнятні відповіді; береться найближча.
export function assess(answers, typed) {
  const t = clean(typed || '');
  if (!t) return { outcome: 'not_recalled', target: answers[0] };
  const best = answers.map((x) => ({ x, d: compare(t, clean(x)) })).sort((p, q) => p.d - q.d)[0];
  return { outcome: KIND[best.d], target: best.x };
}
