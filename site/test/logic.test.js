import { describe, expect, it } from 'vitest';
import { bare, countWords, normalize, sameAnswer, stripAccents } from '../src/greek.js';
import { marks } from '../src/marks.js';
import { homeCard, isDelayed, taskState } from '../src/status.js';
import { nextCheck, weekOf, greeting } from '../src/schedule.js';
import { fitSize } from '../src/photo.js';
import { setScore, stepFor, stepPart } from '../src/program.js';

describe('greek', () => {
  it('нормалізує два коди наголосу, апострофи й грецький знак питання', () => {
    expect(normalize('ά')).toBe('ά'); // oxia → tonos
    expect(normalize('α\u0301')).toBe('ά');
    expect(sameAnswer('σ’ αγαπώ', "σ' αγαπώ")).toBe(true);
    expect(normalize('Τι κάνεις\u037E')).toBe('Τι κάνεις;');
    expect(sameAnswer('τον Μάιο', 'το Μάιο')).toBe(false);
  });
  it('рахує слова', () => {
    expect(countWords('Αγαπητή Ελένη,\nΤι κάνεις; — Καλά!')).toBe(5);
    expect(countWords('')).toBe(0);
  });
  it('знімає наголоси, лишає діерезис', () => {
    expect(stripAccents('Καλημέρα, τι κάνεις; Ταΐζω')).toBe('Καλημερα, τι κανεις; Ταϊζω');
  });
  it('bare знімає розділові знаки по краях', () => {
    expect(bare('«Ελένη,»')).toBe('Ελένη');
    expect(bare('[?]')).toBe('[?]');
  });
});

describe('marks', () => {
  it('позначає правки за групами і нерозбірливе', () => {
    const p = marks('Η Μαρια μένει στι Λεμεσό. Καθε [?]', [
      { wrote: 'Μαρια', correct: 'Μαρία', group: 'наголос' },
      { wrote: 'στι', correct: 'στη', group: 'правопис' },
      { wrote: 'Λεμεσό', correct: 'Λεμεσό', group: 'лексика' },
    ]);
    const kinds = p.filter((x) => x.kind).map((x) => [x.text, x.kind]);
    expect(kinds).toEqual([['Μαρια', 'accent'], ['στι', 'spelling'], ['Λεμεσό.', 'vocab'], ['[?]', 'unsure']]);
    expect(p.map((x) => x.text).join('')).toBe('Η Μαρια μένει στι Λεμεσό. Καθε [?]');
  });
});

describe('schedule', () => {
  it('наступна перевірка: у день письма щогодини о :05, в інші дні 8:05 і 20:05', () => {
    const t = (d) => [d.getDate(), d.getHours(), d.getMinutes()];
    expect(t(nextCheck(new Date(2026, 11, 24, 15, 32)))).toEqual([24, 16, 5]); // чт
    expect(t(nextCheck(new Date(2026, 11, 24, 16, 2)))).toEqual([24, 16, 5]);
    expect(t(nextCheck(new Date(2026, 11, 24, 6, 10)))).toEqual([24, 8, 5]);
    expect(t(nextCheck(new Date(2026, 11, 24, 21, 40)))).toEqual([25, 8, 5]); // пт: 8:05
    expect(t(nextCheck(new Date(2026, 11, 25, 9, 0)))).toEqual([25, 20, 5]);
    expect(t(nextCheck(new Date(2026, 11, 25, 20, 30)))).toEqual([26, 8, 5]); // сб
  });
  it('тиждень з понеділка', () => {
    const w = weekOf(new Date(2026, 11, 24));
    expect(w[0].getDay()).toBe(1);
    expect(w[0].getDate()).toBe(21);
    expect(w[6].getDate()).toBe(27);
  });
  it('привітання за часом', () => {
    expect(greeting(new Date(2026, 0, 1, 9))).toBe('Καλημέρα');
    expect(greeting(new Date(2026, 0, 1, 13))).toBe('Γεια σου');
    expect(greeting(new Date(2026, 0, 1, 19))).toBe('Καλησπέρα');
  });
});

describe('status', () => {
  const mk = (over = {}) => ({
    tasks: [
      { id: 'D-01', kind: 'diagnostic', step: 0 },
      { id: '2026-12-24-1', kind: 'copy', step: 1 },
      { id: '2026-12-26-1', kind: 'accents', step: 1 },
    ],
    textFor: () => null,
    feedbackFor: () => null,
    queuedIds: [],
    sentLocal: {},
    seenFeedback: {},
    ...over,
  });
  it('додаткове завдання не займає головну картку', () => {
    const tasks = [{ id: 'X-1', kind: 'letter', optional: true }, ...mk().tasks];
    const c = homeCard(mk({ tasks, sentLocal: { 'D-01': '2026-12-22T10:00:00Z' } }));
    expect(c.task.id).toBe('2026-12-24-1');
  });
  it('спершу діагностика', () => {
    expect(homeCard(mk()).kind).toBe('diagnostic');
  });
  it('після діагностики — перше незроблене завдання, діагностика на перевірці', () => {
    const c = homeCard(mk({ sentLocal: { 'D-01': '2026-12-22T10:00:00Z' } }));
    expect(c.kind).toBe('task');
    expect(c.task.id).toBe('2026-12-24-1');
    expect(c.waiting.id).toBe('D-01');
  });
  it('свіжий відгук зверху, переглянутий — ні', () => {
    const fb = { 'D-01': { score: {} } };
    expect(homeCard(mk({ feedbackFor: (id) => fb[id] })).kind).toBe('feedback');
    expect(homeCard(mk({ feedbackFor: (id) => fb[id], seenFeedback: { 'D-01': 'x' } })).task.id).toBe('2026-12-24-1');
  });
  it('усе надіслано → чекаємо або затримка', () => {
    const at = '2026-12-24T13:32:00';
    const sent = { 'D-01': at, '2026-12-24-1': at, '2026-12-26-1': at };
    expect(homeCard(mk({ sentLocal: sent }), new Date('2026-12-24T14:10:00')).kind).toBe('waiting');
    expect(homeCard(mk({ sentLocal: sent }), new Date('2026-12-24T15:40:00')).kind).toBe('delayed');
  });
  it('нічого нема → empty', () => {
    expect(homeCard(mk({ tasks: [] })).kind).toBe('empty');
  });
  it('черга має пріоритет над локальною позначкою', () => {
    expect(taskState('x', mk({ queuedIds: ['x'], sentLocal: { x: 1 } }))).toBe('queued');
  });
  it('затримка рахується від очікуваної перевірки', () => {
    expect(isDelayed('2026-12-24T15:32:00', new Date('2026-12-24T16:50:00'))).toBe(false);
    expect(isDelayed('2026-12-24T15:32:00', new Date('2026-12-24T17:10:00'))).toBe(true);
  });
});

describe('photo', () => {
  it('довга сторона до 2000', () => {
    expect(fitSize(2252, 4000)).toEqual([1126, 2000]);
    expect(fitSize(800, 600)).toEqual([800, 600]);
  });
});

describe('isLocked', () => {
  it('майбутнє завдання закрите до свого дня', async () => {
    const { isLocked } = await import('../src/status.js');
    expect(isLocked({ date: '2026-12-24' }, new Date('2026-12-21T12:00:00'))).toBe(true);
    expect(isLocked({ date: '2026-12-24' }, new Date('2026-12-24T08:00:00'))).toBe(false);
    expect(isLocked({ id: 'D-01' }, new Date('2026-12-21T12:00:00'))).toBe(false);
  });
});

describe('program.json, редакція 2', () => {
  const steps = [
    { n: 1, until: '2027-01-10' },
    { n: 2, until: '2027-01-31', parts: [{ from: '2027-01-11', until: '2027-01-24', work: 'речення' }, { from: '2027-01-25', until: '2027-01-31', work: 'мінітекст' }] },
    { n: 3, until: '2027-02-28', parts: [{ from: '2027-02-01', until: '2027-02-14', words: [30, 50] }, { from: '2027-02-15', until: '2027-02-28', words: [50, 70] }] },
  ];
  it('крок за крайнім терміном', () => {
    expect(stepFor(steps, '2026-12-21').n).toBe(1);
    expect(stepFor(steps, '2027-01-10').n).toBe(1);
    expect(stepFor(steps, '2027-01-11').n).toBe(2);
    expect(stepFor(steps, '2027-03-01')).toBe(null);
    expect(stepFor(undefined, '2027-01-01')).toBe(null);
  });
  it('підетапи кроків 2 і 3', () => {
    expect(stepPart(steps[1], '2027-01-25').work).toBe('мінітекст');
    expect(stepPart(steps[2], '2027-02-14').words).toEqual([30, 50]);
    expect(stepPart(steps[2], '2027-02-15').words).toEqual([50, 70]);
    expect(stepPart(steps[0], '2027-01-01')).toBe(null);
  });
  it('двозначні пункти виключено, нормалізація до 25', () => {
    const a = {};
    for (let i = 1; i <= 25; i++) a[i] = i <= 18;
    a[24] = null; a[25] = null; // не встиг
    const r = setScore(a, ['1', '5']);
    expect(r.counted).toBe(23);
    expect(r.excluded).toBe(2);
    expect(r.correct).toBe(16);
    expect(r.missed).toBe(2);
    expect(r.wrong).toBe(5);
    expect(r.score).toBe(17.4);
    const all = {}; for (let i = 1; i <= 25; i++) all[i] = true;
    expect(setScore(all, ['1']).score).toBe(25);
  });
});

import { accentVariants, fixItems, stepCounts } from '../src/fixcheck.js';
describe('повний відгук', () => {
  it('варіанти наголосу з трьох останніх складів, дифтонг — друга літера', () => {
    expect(accentVariants('απόγευμα')).toEqual(['απόγευμα', 'απογεύμα', 'απογευμά']);
    expect(accentVariants('γονείς')).toEqual(['γόνεις', 'γονείς']);
    expect(accentVariants('οικογένειά')).toBe(null);
    expect(accentVariants('και')).toBe(null);
  });
  it('лічильники наголосів і правопису', () => {
    const c = stepCounts({ model_text: 'Το απόγευμα πίνω καφέ.', corrections: [{ wrote: 'απογευμα', correct: 'απόγευμα', group: 'наголос' }] });
    expect(c.accent).toEqual({ ok: 2, of: 3 });
    expect(c.spelling).toEqual({ ok: 4, of: 4 });
  });
  it('пункти: спершу картки, для наголосу є варіанти', () => {
    const it = fixItems({ cards: [{ wrote: 'απογευμα', correct: 'απόγευμα', group: 'наголос' }], corrections: [{}, {}] });
    expect(it).toHaveLength(1);
    expect(it[0].variants).toHaveLength(3);
  });
});

import { dueNotices, nicosia } from '../../worker/src/notices.js';
describe('сервер: сповіщення', () => {
  const tasks = { '2026-12-24-2': { id: '2026-12-24-2', date: '2026-12-24', title_uk: 'Перепиши: мій день', minutes: 15 } };
  const paths = ['feedback/D-01.json', 'feedback/X.json', 'tasks/2026-12-24-2.json'];
  it('час Кіпру', () => {
    expect(nicosia(new Date('2026-12-24T09:05:00Z'))).toEqual({ date: '2026-12-24', dow: 4, minutes: 665 });
  });
  it('новий відгук і «час писати» у вікні 15 хв', () => {
    const n = dueNotices({ paths, tasks, seenFeedback: ['D-01'], now: new Date('2026-12-24T09:05:00Z') });
    expect(n.map((x) => x.kind)).toEqual(['feedback', 'write']);
    expect(n[1].data.url).toBe('#/write/2026-12-24-2');
  });
  it('на першому запуску й поза вікном — нічого; надіслане завдання не нагадує', () => {
    expect(dueNotices({ paths, tasks, seenFeedback: null, now: new Date('2026-12-24T09:20:00Z') })).toEqual([]);
    expect(dueNotices({ paths: [...paths, 'texts/2026-12-24-2/text.json'], tasks, seenFeedback: null, now: new Date('2026-12-24T09:05:00Z') })).toEqual([]);
  });
});

import { scoreReading, tokenize, usedAnswers, wordKey } from '../src/reading.js';
describe('читання', () => {
  const task = { items: [{ example: true, a: 'Σ' }, { a: 'Σ' }, { a: 'Λ' }, { a: 'Λ' }] };
  it('бал: правильні, помилки й «не встиг» окремо, приклад не рахується', () => {
    const r = scoreReading(task, { 0: 'Σ', 1: 'Σ' });
    expect([r.total, r.correct, r.wrong, r.missed]).toEqual([3, 1, 1, 1]);
  });
  it('ключ словника без наголосів, регістру й ς', () => {
    expect(wordKey('Πρωτοχρονιάς!')).toBe('πρωτοχρονιασ');
    expect(wordKey('Ιανουαρίου')).toBe(wordKey('ιανουαριου'));
  });
  it('вираз знаходиться в тексті без урахування наголосів', () => {
    const toks = tokenize('Καλή χρονιά! Τα λέμε.', [{ el: 'καλη χρονια', uk: 'щасливого Нового року' }]);
    expect(toks.filter((t) => t.phrase).map((t) => t.w)).toEqual(['Καλή', 'χρονιά']);
  });
  it('пропуски {{n}} у тексті', () => {
    expect(tokenize('μένω {{1}} εδώ').filter((t) => t.gap !== undefined)).toEqual([{ gap: 1 }]);
  });
  it('використані закінчення: приклад і інші пункти', () => {
    const t = { items: [{ example: true, a: 'Α' }, { a: 'Β' }, { a: 'Γ' }] };
    expect([...usedAnswers(t, { 0: 'Δ', 1: 'Ε' }, 1)].sort()).toEqual(['Α', 'Δ']);
  });
});

import { findBlankCrop } from '../src/photo.js';
describe('обрізання по мітках бланка', () => {
  // синтетичний бланк 300×420: білий папір, чотири L-мітки, текст посередині
  const W = 300, H = 420, g = new Uint8Array(W * H).fill(230);
  const box = (x, y, w, h) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) g[j * W + i] = 20; };
  const L = (x, y, sx, sy) => { const s = 16, t = 4; box(sx > 0 ? x : x - s, sy > 0 ? y : y - t, s, t); box(sx > 0 ? x : x - t, sy > 0 ? y : y - s, t, s); };
  L(30, 40, 1, 1); L(270, 40, -1, 1); L(30, 390, 1, -1); L(270, 390, -1, -1);
  for (let r = 0; r < 8; r++) box(60, 120 + r * 20, 180, 2);
  it('знаходить мітки й дає рамку трохи ширшу за них', () => {
    const c = findBlankCrop(g, W, H);
    expect(c).not.toBeNull();
    expect(c.x * W).toBeLessThanOrEqual(30);
    expect((c.x + c.w) * W).toBeGreaterThanOrEqual(270);
    expect(c.y * H).toBeLessThanOrEqual(40);
    expect((c.y + c.h) * H).toBeGreaterThanOrEqual(390);
  });
  it('без однієї мітки не обрізає', () => {
    const g2 = g.slice();
    for (let j = 370; j < 395; j++) for (let i = 245; i < 275; i++) g2[j * W + i] = 230;
    expect(findBlankCrop(g2, W, H)).toBeNull();
  });
});

import { nWords, nDays } from '../src/plural.js';
describe('відмінювання числівників', () => {
  it('слово / слова / слів', () => {
    expect([1, 2, 5, 11, 21, 22, 31, 112].map(nWords)).toEqual(['1 слово', '2 слова', '5 слів', '11 слів', '21 слово', '22 слова', '31 слово', '112 слів']);
    expect([1, 3, 140].map(nDays)).toEqual(['1 день', '3 дні', '140 днів']);
  });
});

import { checkAnswer, contextFor, mineCards, replay, sessionFor, streak } from '../src/cards.js';
import { formulaCards } from '../src/cards.js';
describe('картки', () => {
  const at = (d, h = 10) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00`).toISOString();
  it('інтервали 1-3-7, помилка й підказка', () => {
    const st = replay([{ c: 'a', ok: true, at: at('2027-01-01') }, { c: 'a', ok: true, at: at('2027-01-02') }, { c: 'a', ok: true, at: at('2027-01-05') }]);
    expect(st.a).toMatchObject({ level: 3, due: '2027-01-12' });
    const st2 = replay([{ c: 'a', ok: true, at: at('2027-01-01') }, { c: 'a', ok: false, at: at('2027-01-02') }]);
    expect(st2.a).toMatchObject({ level: 0, due: '2027-01-03' });
    const st3 = replay([{ c: 'a', ok: true, at: at('2027-01-01') }, { c: 'a', ok: true, hint: true, at: at('2027-01-02') }]);
    expect(st3.a).toMatchObject({ level: 1, due: '2027-01-03' });
    // друга відповідь того ж дня не рахується
    expect(replay([{ c: 'a', ok: true, at: at('2027-01-01', 9) }, { c: 'a', ok: true, at: at('2027-01-01', 11) }]).a.level).toBe(1);
  });
  it('сесія: прострочені + нові до ліміту, свої помилки перед формулами', () => {
    const cards = [...mineCards([{ group: 'наголос', wrote: 'Καθε', correct: 'Κάθε', source: 'T1' }], [{ id: 'S-01', cards: [{ correct: 'x' }] }]), ...formulaCards()];
    expect(cards.filter((c) => c.deck === 'mine').length).toBe(1); // пробний текст не береться
    const s = sessionFor(cards, {}, '2027-01-01', 5);
    expect(s.all.length).toBe(5);
    expect(s.all[0].deck).toBe('mine');
  });
  it('не більше 8 показів на день разом із простроченими й обома колодами', () => {
    const cards = Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, deck: i % 2 ? 'mine' : 'formulas' }));
    const st = Object.fromEntries(cards.slice(0, 13).map((c, i) => [c.id, { level: 1, last: '2026-12-20', due: `2026-12-${20 + (i % 5)}` }]));
    const s = sessionFor(cards, st, '2026-12-28', 30);
    expect([s.due.length, s.fresh.length, s.later]).toEqual([8, 0, 5]);
    expect(s.due.map((c) => st[c.id].due)).toEqual([...s.due.map((c) => st[c.id].due)].sort());
    // після 8 відповідей нічого не додається, навіть якщо відкрити одну колоду
    for (const c of s.due) st[c.id] = { level: 1, last: '2026-12-28', due: '2026-12-29' };
    expect(sessionFor(cards, st, '2026-12-28').all.length).toBe(0);
    expect(sessionFor(cards, st, '2026-12-28', 8, 'mine').all.length).toBe(0);
    expect(sessionFor(cards, st, '2026-12-29').all.length).toBe(8);
  });
  it('архівна картка зникає з колоди, решта лишається', () => {
    const src = [{ wrote: 'Καθε', correct: 'Κάθε', source: 'P' }, { wrote: 'γιά', correct: 'για', source: 'P' }];
    expect(mineCards(src, [], undefined, [{ c: 'm:P:για' }]).map((c) => c.correct)).toEqual(['Κάθε']);
    expect(mineCards(src).length).toBe(2);
  });
  it('перевірка відповіді', () => {
    const f = formulaCards().find((c) => c.id === 'f-letter-thanks-host');
    expect(checkAnswer(f, "σ’ ευχαριστώ για τη φιλοξενία")).toBe(true);
    expect(checkAnswer(f, 'Σ\' ευχαριστω για τη φιλοξενία!')).toBe(false);
    expect(checkAnswer(f, 'Ευχαριστώ για τη φιλοξενία!')).toBe(true);
    expect(checkAnswer({ kind: 'grammar', correct: 'άρεσαν' }, ' άρεσαν ')).toBe(true);
  });
  it('речення для картки й серія', () => {
    const c = contextFor({ wrote: 'άρεσε' }, 'Ήταν ωραία. Μου άρεσε πολύ τα ψάρια. Φιλιά');
    expect(c).toMatchObject({ before: 'Μου', after: 'πολύ τα ψάρια.' });
    expect(streak([{ at: at('2027-01-01') }, { at: at('2027-01-02') }, { at: at('2027-01-03') }], '2027-01-04')).toBe(3);
  });
});

describe('нагадування про картки', () => {
  it('о 19:00 за Нікосією, якщо сьогодні журналу немає', async () => {
    const { dueNotices } = await import('../../worker/src/notices.js');
    const now = new Date('2026-12-23T17:05:00Z'); // 19:05 у Нікосії
    expect(dueNotices({ paths: [], tasks: {}, now }).map((n) => n.kind)).toContain('cards');
    expect(dueNotices({ paths: ['state/cards-log/phone-a/2026-12-23.json'], tasks: {}, now }).map((n) => n.kind)).not.toContain('cards');
  });
});

import { isTyped, sentenceCount } from '../src/typed.js';
describe('typed', () => {
  it('крок 2 і 3 — клавіатура, якщо не вибрано від руки', () => {
    expect(isTyped({ kind: 'sentences' })).toBe(true);
    expect(isTyped({ kind: 'message', mode: 'hand' })).toBe(false);
    expect(isTyped({ kind: 'message' }, new URLSearchParams('hand=1'))).toBe(false);
    expect(isTyped({ kind: 'copy' })).toBe(false);
    expect(isTyped({ kind: 'letter', mode: 'keyboard' })).toBe(true);
  });
  it('рахує речення', () => {
    expect(sentenceCount('Γεια σου! Τι κάνεις; Είμαι καλά')).toBe(3);
    expect(sentenceCount('')).toBe(0);
    expect(sentenceCount('Ευχαριστώ.')).toBe(1);
  });
});

import { weekEnd, weekStreak, writingForecast, readingForecast, topErrors, weeklyWriting, medals } from '../src/progress.js';
describe('progress', () => {
  const T = (id, at, extra = {}) => ({ id, at, kind: 'copy', step: 1, ...extra });
  it('тиждень закінчується в неділю', () => {
    expect(weekEnd('2026-12-22')).toBe('2026-12-27');
    expect(weekEnd('2026-12-27')).toBe('2026-12-27');
  });
  it('серія тижнів не обривається поточним тижнем', () => {
    const texts = [T('a', '2026-12-10T10:00:00'), T('b', '2026-12-17T10:00:00')];
    expect(weekStreak(texts, '2026-12-22')).toBe(2);
    expect(weekStreak([...texts, T('c', '2026-12-22T10:00:00')], '2026-12-22')).toBe(3);
    expect(weekStreak([T('a', '2026-12-03T10:00:00')], '2026-12-22')).toBe(0);
  });
  const own = { level: 5, help: 'none', step: 6 };
  it('прогноз письма: лише самостійні роботи, від трьох, викладач важить удвічі', () => {
    const list = [
      T('a', '2027-03-05', { ...own, fb: { score: { points: 6, max: 12 } } }),
      T('b', '2027-03-07', { ...own, fb: { score: { points: 8, max: 12 } }, teacher: { score: 9, max: 12 } }),
      T('c', '2027-03-09', { ...own, fb: { score: { points: 6, max: 12 } } }),
    ];
    expect(writingForecast(list.slice(0, 2))).toBe(null);
    expect(writingForecast(list)).toMatchObject({ n: 3, mid: Math.round((12.5 + 18.75 * 2 + 12.5) / 4) });
  });
  it('лист з допомогою, з підказками, без відповіді про допомогу або від викладача в прогноз не йде', () => {
    const fb = { score: { points: 11, max: 12 } };
    const bad = [{ help: 'translator' }, { help: 'dict' }, { help: null }, { level: 4 }, { optional: true }, { input: 'keyboard' }];
    for (const x of bad) expect(writingForecast([1, 2, 3].map((n) => T(`t${n}`, `2027-03-0${n}`, { ...own, fb, ...x })))).toBe(null);
  });
  it('прогноз читання і вердикт', () => {
    const f = readingForecast(Array.from({ length: 5 }, (_, i) => ({ at: `2027-01-0${i + 1}`, correct: 7, total: 7 })));
    expect(f).toMatchObject({ lo: 24, hi: 25, verdict: 'above' });
  });
  it('найчастіші помилки й тренд', () => {
    const fb = (n) => ({ corrections: Array.from({ length: n }, () => ({ group: 'наголос' })) });
    const top = topErrors([T('a', '2026-12-10T10:00:00', { fb: fb(6) }), T('b', '2026-12-21T10:00:00', { fb: fb(1) })], '2026-12-22');
    expect(top[0]).toMatchObject({ key: 'наголос', first: 6, last: 1, trend: 'better' });
  });
  it('тижневий графік і медалі', () => {
    const w = weeklyWriting([T('a', '2026-12-21T10:00:00', { fb: { score: { percent: 97 } } })], '2026-12-22');
    expect(w[w.length - 1].pct).toBe(97);
    const m = medals({ texts: [], reading: [{ rtype: 'tf', at: '2026-12-31' }], cardAnswers: [], streak: 1, writing: null });
    expect(m.find((x) => x.id === 'read4')).toMatchObject({ earned: null, now: '1 з 4 типів' });
  });
});

import { challengeProgress } from '../src/progress.js';
describe('challenge', () => {
  it('рахує тексти з потрібними словами за тиждень, без наголосів', () => {
    const ch = { kind: 'texts_with', words: ['αλλά', 'όμως'], target: 2, title_uk: 'x' };
    const texts = [
      { at: '2026-12-22T10:00:00', body: 'Θέλω, αλλα δεν μπορώ. Όμως θα έρθω.' },
      { at: '2026-12-23T10:00:00', body: 'Μόνο αλλά.' },
      { at: '2026-12-15T10:00:00', body: 'αλλά όμως' },
    ];
    expect(challengeProgress(ch, { texts, week: '2026-12-27' })).toMatchObject({ done: 1, target: 2, ratio: 0.5 });
  });
  it('дні з картками', () => {
    const r = challengeProgress({ kind: 'cards_days', target: 4 }, { cardDays: ['2026-12-21', '2026-12-21', '2026-12-22', '2026-12-28'], week: '2026-12-27' });
    expect(r.done).toBe(2);
  });
});

import { remaining, mmss, readingTotal, writingTotal } from '../src/sim.js';
describe('sim', () => {
  it('відлік не зупиняється', () => {
    const start = '2027-04-17T10:00:00Z';
    expect(remaining(start, 2700, new Date('2027-04-17T10:12:00Z').getTime())).toBe(2700 - 720);
    expect(remaining(start, 2700, new Date('2027-04-17T11:00:00Z').getTime())).toBe(0);
    expect(mmss(1872)).toBe('31:12');
  });
  it('читання нормалізується до 25 без двозначних', () => {
    const parts = [{ per: [{ i: 0, ok: true }, { i: 1, ok: false }, { i: 2, ok: true, excluded: true }] }, { per: [{ i: 0, ok: true }, { i: 1, missed: true }] }];
    const r = readingTotal(parts);
    expect(r).toMatchObject({ counted: 4, correct: 2, excluded: 1, missed: 1, score: 12.5 });
  });
  it('письмо А+Б, викладач головний', () => {
    expect(writingTotal({ score: { points: 8 } }, { score: { points: 7 } }, null, { score: 9 })).toEqual({ a: 8, b: 9, total: 17 });
    expect(writingTotal({ score: { points: 8 } }, null)).toBe(null);
  });
});

describe('чистовик', () => {
  it('correctedText підставляє правки й зберігає розділові знаки', async () => {
    const { correctedText } = await import('../src/marks.js');
    const fb = { transcript: 'Σ\' ευχαριστω πολύ! Το Σαββατο, [?] ελα.', corrections: [{ wrote: 'ευχαριστω', correct: 'ευχαριστώ', group: 'наголос' }, { wrote: 'Σαββατο,', correct: 'Σάββατο', group: 'наголос' }] };
    expect(correctedText(fb)).toBe('Σ\' ευχαριστώ πολύ! Το Σάββατο, ελα.');
  });
  it('kbd=1 відкриває клавіатуру навіть для листа', async () => {
    const { isTyped } = await import('../src/typed.js');
    expect(isTyped({ kind: 'letter' }, new URLSearchParams('kbd=1'))).toBe(true);
    expect(isTyped({ kind: 'letter' }, new URLSearchParams(''))).toBe(false);
    expect(isTyped({ kind: 'message' }, new URLSearchParams('hand=1'))).toBe(false);
  });
});

describe('погодження з викладачем', () => {
  it('лист без підказок закритий до «Εγκρίνω», решта відкривається за датою', async () => {
    const st = await import('../src/status.js');
    const reviews = {};
    const prog = { teacher_review: { from: '2026-12-24' } };
    st.setReviewSource({ review: (id) => reviews[id] || null, program: () => prog });
    const now = new Date('2026-12-26T12:00:00');
    const t = { id: 'a', date: '2026-12-26', kind: 'letter', level: 5 };
    expect(st.isLocked(t, now)).toBe(true);
    expect(st.canPrint(t, new Date('2026-12-23T12:00:00'))).toBe(false);
    expect(st.opensText(t)).toBe('Чекає погодження викладача');
    reviews.a = { status: 'changes', comment: 'x' };
    expect(st.opensText(t)).toBe('Викладач попросив змінити завдання');
    reviews.a = { status: 'approved' };
    expect(st.isLocked(t, now)).toBe(false);
    expect(st.isLocked({ id: 'b', date: '2026-12-26', kind: 'diagnostic' }, now)).toBe(false);
    expect(st.isLocked({ id: 'c', date: '2026-12-26', kind: 'letter', source: 'teacher' }, now)).toBe(true);
    expect(st.isLocked({ id: 'd', date: '2026-12-23', kind: 'letter', level: 5 }, now)).toBe(false);
    prog.teacher_review.fallback = 'open';
    expect(st.isLocked({ id: 'e', date: '2026-12-26', kind: 'letter', level: 5 }, now)).toBe(false);
    st.setReviewSource({ review: () => null, program: () => null });
  });
  it('на погодження йдуть лише симуляції й листи, де є сама тема; застосунок і сервер вирішують однаково', async () => {
    const st = await import('../src/status.js');
    const W = await import('../../worker/src/review.js');
    const tr = { from: '2026-12-24' };
    st.setReviewSource({ review: () => null, program: () => ({ teacher_review: tr }) });
    const d = { id: 'x', date: '2027-03-06' };
    const yes = [{ kind: 'letter', level: 5 }, { kind: 'letter_b', level: 5 }, { kind: 'letter', source: 'teacher', prompt_el: 'Γ' }, { kind: 'sim', sim: 's1', part: 'A' }, { sim: 's1', rtype: 'tf', reading: true }];
    const no = [{ kind: 'copy' }, { kind: 'accents' }, { kind: 'sentences', level: 2 }, { kind: 'message', level: 4 }, { kind: 'minitext', level: 5 }, { kind: 'letter', level: 4 }, { kind: 'letter_b', level: 4 }, { kind: 'letter', tips_uk: ['x'] }, { kind: 'letter', points_el: ['x'] }, { rtype: 'tf', reading: true }];
    for (const [list, want] of [[yes, true], [no, false]])
      for (const x of list) { const t = { ...d, ...x }; expect([x, st.needsReview(t), W.needsReview(t, tr)]).toEqual([x, want, want]); }
    st.setReviewSource({ review: () => null, program: () => null });
  });
  it('пт 15:00: про друк нагадуємо, лише якщо лист без підказок не погоджено або викладачка відповіла пізно', async () => {
    const { printNotice } = await import('../../worker/src/index.js');
    const now = new Date('2027-03-05T13:05:00Z');
    const run = async (t, review) => {
      const store = new Map();
      const KV = { get: async (k) => store.get(k) ?? null, put: async (k, v) => { store.set(k, v); }, delete: async () => {}, list: async () => ({ keys: [], list_complete: true }) };
      const paths = review ? [`review/${t.id}.json`] : [];
      return printNotice({ KV }, { paths, read: async () => review, tasks: { [t.id]: t }, program: { teacher_review: { from: '2026-12-24' } }, now });
    };
    const copy = { id: 'c', date: '2027-03-06', kind: 'copy' };
    const letter = { id: 'l', date: '2027-03-06', kind: 'letter', level: 5 };
    expect(await run(copy)).toBe(0);
    expect(await run(letter)).toBe(1);
    expect(await run(letter, { status: 'approved', saved_at: '2027-03-01T08:00:00Z' })).toBe(0);
    expect(await run(copy, { status: 'approved', saved_at: '2027-03-05T08:00:00Z' })).toBe(1);
  });
});

describe('бот викладача', () => {
  it('приймає лише /start з дійсного запрошення, решті каже, що бот приватний', async () => {
    const { handleUpdate } = await import('../../worker/src/tg.js');
    const kv = new Map([['tginvite:ABCDEFGH12', '1']]);
    const KV = { get: async (k, t) => (kv.has(k) ? (t === 'json' ? JSON.parse(kv.get(k)) : kv.get(k)) : null), put: async (k, v) => kv.set(k, v), delete: async (k) => kv.delete(k) };
    const sent = [];
    globalThis.fetch = async (url, o) => { sent.push(JSON.parse(o.body)); return { json: async () => ({ ok: true, result: {} }) }; };
    const env = { KV, TELEGRAM_BOT_TOKEN: 'x' };
    const msg = (id, text) => ({ message: { chat: { id, type: 'private' }, from: { first_name: 'Ελένη' }, text } });
    await handleUpdate(env, msg(5, '/start WRONGCODE1'));
    expect(kv.has('tg:teacher')).toBe(false);
    expect(sent.at(-1).text).toBe('Αυτό το bot είναι ιδιωτικό.');
    let connected = false;
    await handleUpdate(env, msg(7, '/start ABCDEFGH12'), () => { connected = true; });
    expect(JSON.parse(kv.get('tg:teacher')).chat_id).toBe(7);
    expect(connected).toBe(true);
    expect(kv.has('tginvite:ABCDEFGH12')).toBe(false);
    await handleUpdate(env, msg(9, '/start ABCDEFGH12'));
    expect(JSON.parse(kv.get('tg:teacher')).chat_id).toBe(7);
  });
  it('непогоджений бланк друкується з четверга свого тижня, бланки тижня разом', async () => {
    const st = await import('../src/status.js');
    st.setReviewSource({ review: () => null, program: () => ({ teacher_review: { from: '2026-12-24', fallback: 'open' } }) });
    expect(st.thursdayOf('2026-12-27')).toBe('2026-12-24');
    expect(st.thursdayOf('2026-12-28')).toBe('2026-12-31');
    const sat = { id: 's', date: '2026-12-26', kind: 'letter', level: 5, prompt_el: 'x' };
    expect(st.canPrint(sat, new Date('2026-12-23T10:00:00'))).toBe(false);
    expect(st.canPrint(sat, new Date('2026-12-24T08:00:00'))).toBe(true);
    const list = [{ id: 'a', date: '2026-12-24', kind: 'copy', source_text: 'x' }, sat, { id: 'n', date: '2026-12-31', kind: 'copy', source_text: 'x' }];
    expect(st.weekBlanks(list, new Date('2026-12-24T08:00:00')).map((t) => t.id)).toEqual(['a', 's']);
  });
  it('нагадування викладачці в день письма: лише сьогоднішнє, з годиною', async () => {
    const { reminderMessage } = await import('../../worker/src/tg.js');
    const m = reminderMessage([{ date: '2026-12-26', kind: 'letter' }], 'https://x/r/k', '15:00');
    expect(m).toContain('ΕΓΚΡΙΣΗ · άσκηση χωρίς απάντηση');
    expect(m).toContain('μέχρι τις 15:00');
    expect(m).toContain('https://x/r/k');
  });
  it('після години письма завдання вже не змінюється', async () => {
    const { taskStarted } = await import('../../worker/src/index.js');
    const { lockAt, remindDay } = await import('../../worker/src/index.js');
    const sat = { date: '2026-12-26' };
    // вихідні: межа пт 15:00 (25.12 — разово робочий день), нагадування в пт
    expect(taskStarted(sat, new Date('2026-12-25T12:59:00Z'))).toBe(false);
    expect(taskStarted(sat, new Date('2026-12-25T13:00:00Z'))).toBe(true);
    expect(remindDay(sat)).toBe('2026-12-25');
    // пт 1.01.2027 офіційний вихідний: усе в чт 31.12
    expect(lockAt({ date: '2027-01-02' }).date).toBe('2026-12-31');
    expect(remindDay({ date: '2027-01-03' })).toBe('2026-12-31');
    // чт 1.04.2027 вихідний: межа — час письма в сам день, нагадування в ср
    expect(lockAt({ date: '2027-04-01' })).toEqual({ date: '2027-04-01', minutes: 660 });
    expect(remindDay({ date: '2027-04-01' })).toBe('2027-03-31');
    expect(taskStarted({ date: '2027-01-07', reading: true }, new Date('2027-01-07T13:00:00Z'))).toBe(false);
    const a = await import('../../worker/src/holidays.js');
    const b = await import('../src/holidays.js');
    expect(b.HOLIDAYS).toEqual(a.HOLIDAYS);
    expect(b.WORK_ANYWAY).toEqual(a.WORK_ANYWAY);
    const { lockTime } = await import('../src/schedule.js');
    expect(lockTime({ date: '2027-01-03' }).getDate()).toBe(31);
  });
  it('розшифровка без паперових переносів, звертання й підпис окремо', async () => {
    const { flowText } = await import('../src/marks.js');
    expect(flowText('Ξυπνάω στις επτά. Πίνω καφέ και\nτρώω ψωμί.')).toBe('Ξυπνάω στις επτά. Πίνω καφέ και τρώω ψωμί.');
    expect(flowText('Αγαπητή Άννα,\nΕίμαι στη Λευκωσία με την\nοικογένειά μου.\nΦιλιά,\nΆλεξ')).toBe('Αγαπητή Άννα,\nΕίμαι στη Λευκωσία με την οικογένειά μου.\nΦιλιά,\nΆλεξ');
    expect(flowText('α\n\nβ')).toBe('α\n\nβ');
  });
  it('повідомлення на погодження й на оцінку відрізняються з першого рядка', async () => {
    const tgm = await import('../../worker/src/tg.js');
    expect(tgm.reviewMessage([{ date: '2026-12-31', kind: 'copy' }], 'u', false).startsWith('📋')).toBe(true);
    expect(tgm.reminderMessage([{ date: '2026-12-31', kind: 'copy' }], 'u').startsWith('📋')).toBe(true);
    expect(tgm.gradeMessage({ date: '2026-12-24', kind: 'copy' }, 'u', '2027-01-07T10:00:00Z').startsWith('📝')).toBe(true);
  });
  it('запрошення учня зберігає його чат окремо від викладача', async () => {
    const { handleUpdate } = await import('../../worker/src/tg.js');
    const kv = new Map([['tginvite:STUDENT123', 'student'], ['tg:teacher', JSON.stringify({ chat_id: 7 })]]);
    const KV = { get: async (k, t) => (kv.has(k) ? (t === 'json' ? JSON.parse(kv.get(k)) : kv.get(k)) : null), put: async (k, v) => kv.set(k, v), delete: async (k) => kv.delete(k) };
    globalThis.fetch = async () => ({ json: async () => ({ ok: true, result: {} }) });
    await handleUpdate({ KV, TELEGRAM_BOT_TOKEN: 'x' }, { message: { chat: { id: 21, type: 'private' }, from: {}, text: '/start STUDENT123' } });
    expect(JSON.parse(kv.get('tg:student')).chat_id).toBe(21);
    expect(JSON.parse(kv.get('tg:teacher')).chat_id).toBe(7);
  });
  it('тестове запрошення не змінює чат викладача', async () => {
    const { handleUpdate } = await import('../../worker/src/tg.js');
    const kv = new Map([['tginvite:TESTCODE12', 'test'], ['tg:teacher', JSON.stringify({ chat_id: 7 })]]);
    const KV = { get: async (k, t) => (kv.has(k) ? (t === 'json' ? JSON.parse(kv.get(k)) : kv.get(k)) : null), put: async (k, v) => kv.set(k, v), delete: async (k) => kv.delete(k) };
    globalThis.fetch = async () => ({ json: async () => ({ ok: true, result: {} }) });
    let tested = null, connected = false;
    await handleUpdate({ KV, TELEGRAM_BOT_TOKEN: 'x' }, { message: { chat: { id: 11, type: 'private' }, from: {}, text: '/start TESTCODE12' } }, () => { connected = true; }, (c) => { tested = c; });
    expect(tested).toBe(11);
    expect(connected).toBe(false);
    expect(JSON.parse(kv.get('tg:teacher')).chat_id).toBe(7);
    expect(kv.has('tginvite:TESTCODE12')).toBe(false);
  });
});

import { pushItem, teacherItem, summary, groups, shortState, legacyRemind } from '../src/delivery.js';
describe('журнал доставки', () => {
  const now = new Date('2026-12-24T12:00:00').getTime();
  const at = (h, m = 0, d = 24) => new Date(`2026-12-${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).toISOString();
  const ok = [{ st: 201 }];
  it('статус нагадування в Telegram: дійшло, не дійшло, запасний push', () => {
    expect(pushItem({ id: 'a', at: at(11), channel: 'tg', tgAt: at(11), tgOk: true }).status).toBe('ok');
    const fail = pushItem({ id: 'b', at: at(11), channel: 'tg', tgAt: at(11), tgOk: false, tgError: 'Forbidden', log: ok });
    expect(fail.status).toBe('fail');
    expect(fail.meta[0][1]).toBe('Telegram: Forbidden');
    expect(fail.steps.map((x) => x[0])).toEqual(['ok', 'fail', 'via']);
    const nolink = pushItem({ id: 'c', at: at(10), tg: false, log: ok });
    expect(nolink.status).toBe('fail');
    expect(nolink.alert.action).toBe('Підключити');
  });
  it('повідомлення викладачці й підказка про заблокованого бота', () => {
    const t = teacherItem({ at: at(12), kind: 'grade', items: [{ date: '2026-12-24', kind: 'copy', title: 'Перепиши: мій день' }], ok: false, error: 'Forbidden: bot was blocked by the user' });
    expect(t.title).toBe('Перепиши: мій день');
    expect(t.status).toBe('fail');
    expect(t.alert.action).toBe('Запросити');
    const w = teacherItem({ at: at(9, 5), kind: 'review', items: [{ date: '2026-12-24' }, { date: '2026-12-26' }, { date: '2026-12-27' }], ok: true });
    expect(w.title).toBe('3 завдання тижня');
    expect(w.sub).toBe('Погодження · 9:05 · 24.12, 26.12, 27.12');
  });
  it('підсумок, групи й короткий стан', () => {
    const items = [
      pushItem({ id: 'a', at: at(11), channel: 'tg', tgOk: true, title: 'Відгук готовий' }),
      pushItem({ id: 'b', at: at(10), channel: 'tg', tgOk: true }),
      pushItem({ id: 'c', at: at(19, 0, 23), channel: 'tg', tgOk: false }),
      pushItem({ id: 'd', at: at(19, 0, 10), channel: 'tg', tgOk: true }),
    ];
    expect(summary(items, 'me', now)).toEqual({ ok: false, big: 'Дійшло 2 з 3', line: 'за 7 днів · 1 не прийняв Telegram' });
    const g = groups(items, now);
    expect(g.recent.map((x) => x.date)).toEqual(['24.12', '23.12']);
    expect(g.recent[0].today).toBe(true);
    expect(g.olderLabel).toBe('Грудень, раніше');
    expect(g.olderCount).toBe(1);
    expect(shortState(items, 'me', now)).toEqual({ value: '1 не дійшло', bad: true, unknown: false, last: 'останнє: «Відгук готовий», 11:00' });
    expect(summary([], 't', now).ok).toBe(null);
    const lr = legacyRemind('1', [], now);
    expect(lr.status).toBe('unknown');
    expect(legacyRemind('sent', [], now)).toBe(null);
    expect(shortState([lr], 't', now).value).toBe('є невідомі');
  });
});

describe('симуляції на погодженні', () => {
  const A = { id: 's1-A', kind: 'sim', sim: 's1', part: 'A', date: '2027-02-28', title_uk: 'СЕКРЕТНА ТЕМА', prompt_el: 'Γράψτε ένα γράμμα.' };
  const R = { id: 's1-R1', sim: 's1', rtype: 'tf', date: '2027-02-28', title_uk: 'СЕКРЕТНА ТЕМА', items: [], reading: true };
  it('викладачка погоджує письмо й читання симуляції', async () => {
    const { needsReview, reviewPage } = await import('../../worker/src/review.js');
    const st = await import('../src/status.js');
    const tr = { from: '2026-12-24' };
    st.setReviewSource({ review: () => null, program: () => ({ teacher_review: tr }) });
    for (const t of [A, R]) { expect(needsReview(t, tr)).toBe(true); expect(st.needsReview(t)).toBe(true); }
    st.setReviewSource({ review: () => null, program: () => null });
    const html = reviewPage({ key: 'k', review: { ids: [A.id, R.id] }, tasks: { [A.id]: A, [R.id]: R }, saved: {} });
    expect(html).toContain('Προσομοίωση εξέτασης · Θέμα Α');
    expect(html).toContain('Γράψτε ένα γράμμα.');
    const { reviewMessage } = await import('../../worker/src/tg.js');
    expect(reviewMessage([A, R], 'u', false)).toContain('προσομοίωση, ανάγνωση');
  });
  it('тема не потрапляє в сповіщення й журнал учня', async () => {
    const { studentTitle } = await import('../../worker/src/review.js');
    expect(studentTitle(A)).toBe('Симуляція, письмо А');
    expect(studentTitle(R)).toBe('Симуляція, читання');
    expect(studentTitle({ kind: 'copy', title_uk: 'Перепиши' })).toBe('Перепиши');
    const n = dueNotices({ paths: [], tasks: { [A.id]: A }, seenFeedback: null, now: new Date('2027-02-28T13:05:00Z') }).find((x) => x.kind === 'write');
    expect(n.data.url).toBe('#/sim');
    expect(JSON.stringify(n)).not.toContain('СЕКРЕТНА');
  });
});


import { assess } from '../src/recall.js';
import { canEasy, drillItems, drillSummary, hintFor } from '../src/daily.js';
import { asksHelp, levelOf, realLevel } from '../src/levels.js';
import { cardSeconds, dayLimit, judge } from '../src/cards.js';
describe('відповідь із пам’яті', () => {
  const o = (a, t) => assess([].concat(a), t).outcome;
  it('розрізняє наголос, правопис, граматику й непригадане', () => {
    expect(o('το νερό', 'Το νερό.')).toBe('correct');
    expect(o('το νερό', 'το νερο')).toBe('accent');
    expect(o('η οικογένειά μου', 'η οικογένεια μου')).toBe('accent');
    expect(o('το σπίτι', 'το σπήτι')).toBe('spelling');
    expect(o('η δουλειά', 'η δουλιά')).toBe('spelling');
    expect(o('το σπίτι', 'σπίτι')).toBe('grammar');
    expect(o('τα φώτα', 'το φώτα')).toBe('grammar');
    expect(o('είμαι', 'είναι')).toBe('grammar');
    expect(o('Τρώμε στο σπίτι.', 'τρώω στο σπίτι')).toBe('grammar');
    expect(o('το σπίτι', 'το αυτοκίνητο')).toBe('not_recalled');
    expect(o('το σπίτι', ' ')).toBe('not_recalled');
  });
  it('бере найближчий із прийнятних варіантів', () => {
    expect(assess(['Πίνω καφέ το πρωί.', 'Το πρωί πίνω καφέ.'], 'το πρωι πίνω καφέ')).toEqual({ outcome: 'accent', target: 'Το πρωί πίνω καφέ.' });
  });
  it('підказка не розкриває слова', () => {
    expect(hintFor('το σπίτι')).toBe('τ· σ····');
  });
  it('підсумок не плутає «з підказкою» із «самостійно»', () => {
    const a = [{ outcome: 'correct' }, { outcome: 'accent' }, { outcome: 'correct', hint: true }, { outcome: 'not_recalled' }];
    expect(drillSummary(a)).toMatchObject({ total: 4, own: 2, hinted: 1, lost: 1, clean: 1, accent: 1 });
  });
});
describe('рівні й легкий день', () => {
  it('допомога знижує фактичний рівень', () => {
    expect([realLevel(5, 'none'), realLevel(5, 'dict'), realLevel(5, 'translator'), realLevel(4, 'sample')]).toEqual([5, 4, 1, 0]);
    expect([levelOf({ kind: 'copy' }), levelOf({ kind: 'accents' }), levelOf({ kind: 'minitext', level: 2 }), levelOf({ kind: 'letter' })]).toEqual([0, 1, 2, null]);
    expect([asksHelp({ kind: 'copy' }), asksHelp({ kind: 'minitext' })]).toEqual([false, true]);
  });
  it('легкий день — до двох на тиждень', () => {
    expect(canEasy(['2027-01-04'], '2027-01-06')).toBe(true);
    expect(canEasy(['2027-01-04', '2027-01-05'], '2027-01-06')).toBe(false);
    expect(canEasy(['2027-01-04', '2027-01-05'], '2027-01-11')).toBe(true);
    expect(drillItems({ items: [1, 2, 3, 4, 5] }, true)).toEqual([1, 2, 3]);
  });
});
describe('Головна: пропущене не накопичується', () => {
  const tasks = ['2026-12-31', '2027-01-07', '2027-01-09'].map((d) => ({ id: `${d}-1`, date: d, kind: 'copy', step: 1 }));
  const ctx = (x = {}) => ({ tasks, textFor: () => null, feedbackFor: () => null, queuedIds: [], sentLocal: {}, seenFeedback: {}, ...x });
  it('7 січня показує завдання 7 січня, а не 31 грудня', () => {
    expect(homeCard(ctx(), new Date('2027-01-07T11:30:00')).task.id).toBe('2027-01-07-1');
    expect(homeCard(ctx(), new Date('2027-01-02T15:30:00')).task.id).toBe('2027-01-07-1');
  });
  it('коротка вправа — лише коли немає завдання дня; легкий день прибирає завдання дня', () => {
    const drill = { id: 'K', kind: 'drill' };
    expect(homeCard(ctx({ drill }), new Date('2027-01-04T10:00:00')).kind).toBe('drill');
    expect(homeCard(ctx({ drill }), new Date('2027-01-07T10:00:00')).kind).toBe('task');
    expect(homeCard(ctx({ drill, easy: true }), new Date('2027-01-07T10:00:00')).kind).toBe('drill');
    expect(homeCard(ctx({ easy: true }), new Date('2027-01-07T12:00:00')).task.id).toBe('2027-01-09-1');
  });
});
describe('картки: час і вид помилки', () => {
  const f = formulaCards().find((c) => c.id === 'f-letter-thanks-host');
  it('помилка в наголосі не скидає рівень формули', () => {
    expect(judge(f, "Σ' ευχαριστω για τη φιλοξενία!")).toEqual({ ok: false, outcome: 'accent', near: true });
    expect(judge(f, 'γεια')).toMatchObject({ outcome: 'not_recalled', near: false });
    expect(judge({ kind: 'accent', correct: 'Κάθε' }, 'Καθε')).toMatchObject({ ok: false, near: false });
    const log = (x) => replay([{ c: 'a', ok: true, at: '2027-01-01T10:00:00' }, { c: 'a', ok: true, at: '2027-01-02T10:00:00' }, { c: 'a', ok: false, ...x, at: '2027-01-05T10:00:00' }]).a;
    expect(log({ near: true })).toMatchObject({ level: 2, due: '2027-01-06' });
    expect(log({})).toMatchObject({ level: 0, due: '2027-01-06' });
  });
  it('довгі картки зменшують кількість, щоб лишитися в 4 хвилинах', () => {
    const day = (sec) => Array.from({ length: 8 }, (_, i) => ({ c: `c${i}`, at: new Date(new Date('2027-01-03T10:00:00').getTime() + i * sec * 1000).toISOString() }));
    expect(cardSeconds(day(48))).toBe(48);
    expect(dayLimit(day(48))).toBe(5);
    expect(dayLimit(day(15))).toBe(8);
    expect(dayLimit([])).toBe(8);
  });
  it('не більше двох нових формул на день', () => {
    const s = sessionFor(formulaCards(), {}, '2027-01-04', 8, null, 2);
    expect(s.fresh.length).toBe(2);
    const st = Object.fromEntries(s.fresh.map((c) => [c.id, { level: 1, seen: 1, last: '2027-01-04', due: '2027-01-05' }]));
    expect(sessionFor(formulaCards(), st, '2027-01-04', 8, null, 2).fresh.length).toBe(0);
  });
});
describe('нагадування про коротку вправу', () => {
  const now = new Date('2027-01-04T10:05:00Z'); // 12:05 у Нікосії
  const evening = new Date('2027-01-04T17:05:00Z'); // 19:05
  const daily = { '2027-01-04-K': { id: '2027-01-04-K', date: '2027-01-04', kind: 'drill', title_uk: 'Слова', minutes: 7 } };
  it('вправа о 12:00, увечері лише картки', () => {
    const n = dueNotices({ paths: [], tasks: {}, daily, now });
    expect(n.length).toBe(1);
    expect(n[0].data.url).toBe('#/drill/2027-01-04-K');
    expect(dueNotices({ paths: [], tasks: {}, daily, now: evening }).map((x) => x.kind)).toEqual(['cards']);
    expect(dueNotices({ paths: [], tasks: {}, daily, program: { daily: { remind_at: '13:00' } }, now })).toEqual([]);
  });
  it('вправу зроблено — нагадування немає', () => {
    expect(dueNotices({ paths: ['daily/results/2027-01-04-K-phone.json'], tasks: {}, daily, now })).toEqual([]);
  });
});

describe('сервер: tick працює від початку до кінця', () => {
  it('tick із підробленими GitHub, KV і Telegram не падає й надсилає «Час писати»', async () => {
    const { tick } = await import('../../worker/src/index.js');
    const store = new Map([['tg:student', JSON.stringify({ chat_id: 1 })]]);
    const KV = { get: async (k, t) => (store.has(k) ? (t === 'json' ? JSON.parse(store.get(k)) : store.get(k)) : null), put: async (k, v) => { store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async () => ({ keys: [], list_complete: true }) };
    const b64 = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o))));
    const files = { 'tasks/2026-12-31-1.json': { id: '2026-12-31-1', date: '2026-12-31', kind: 'copy', title_uk: 'Перепиши' }, 'program.json': {}, 'state/profile.json': { schedule: { writing: { 4: '11:00' } } } };
    const sent = [];
    const real = globalThis.fetch;
    globalThis.fetch = async (url, o) => {
      url = String(url);
      if (url.includes('/git/trees/')) return Response.json({ tree: Object.keys(files).map((path) => ({ path, type: 'blob' })) });
      const m = url.match(/\/contents\/(.+)$/);
      if (m) return Response.json({ content: b64(files[decodeURIComponent(m[1])]) });
      if (url.includes('api.telegram.org')) { sent.push(JSON.parse(o.body)); return Response.json({ ok: true, result: {} }); }
      return Response.json({});
    };
    try {
      await tick({ KV, GRAPHO_DATA_TOKEN: 't', TELEGRAM_BOT_TOKEN: 'x' }, new Date('2026-12-31T09:05:00Z'));
    } finally {
      globalThis.fetch = real;
    }
    expect(sent.some((x) => x.chat_id === 1 && x.text.includes('Час писати'))).toBe(true);
  });
  it('короткі вправи нагадуються учню, але викладачці в понеділок іде лише лист без підказок', async () => {
    const { tick } = await import('../../worker/src/index.js');
    const store = new Map([['tg:student', JSON.stringify({ chat_id: 1 })], ['tg:teacher', JSON.stringify({ chat_id: 2 })]]);
    const KV = { get: async (k, t) => (store.has(k) ? (t === 'json' ? JSON.parse(store.get(k)) : store.get(k)) : null), put: async (k, v) => { store.set(k, v); }, delete: async (k) => { store.delete(k); }, list: async () => ({ keys: [], list_complete: true }) };
    const b64 = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o))));
    const files = {
      'tasks/2027-01-07-1.json': { id: '2027-01-07-1', date: '2027-01-07', kind: 'letter', level: 5, title_uk: 'Лист', prompt_el: 'x' },
      'tasks/2027-01-09-1.json': { id: '2027-01-09-1', date: '2027-01-09', kind: 'sentences', level: 2, title_uk: 'Речення', items: [] },
      'reading/tasks/2027-01-09-R.json': { id: '2027-01-09-R', date: '2027-01-09', rtype: 'tf', items: [] },
      'daily/2027-01-04-K.json': { id: '2027-01-04-K', date: '2027-01-04', kind: 'drill', daily: true, title_uk: 'Слова', minutes: 7 },
      'daily/2027-01-05-K.json': { id: '2027-01-05-K', date: '2027-01-05', kind: 'minitext', daily: true, title_uk: 'Відповіді', minutes: 12 },
      'program.json': { teacher_review: { from: '2026-12-24' } },
      'state/profile.json': {},
    };
    const sent = [];
    const real = globalThis.fetch;
    globalThis.fetch = async (url, o) => {
      url = String(url);
      if (url.includes('/git/trees/')) return Response.json({ tree: Object.keys(files).map((path) => ({ path, type: 'blob' })) });
      const m = url.match(/\/contents\/(.+)$/);
      if (m) return Response.json({ content: b64(files[decodeURIComponent(m[1])]) });
      if (url.includes('api.telegram.org')) { sent.push(JSON.parse(o.body)); return Response.json({ ok: true, result: {} }); }
      return Response.json({});
    };
    try {
      const env = { KV, GRAPHO_DATA_TOKEN: 't', TELEGRAM_BOT_TOKEN: 'x' };
      await tick(env, new Date('2027-01-04T07:05:00Z'));
      const reviews = [...store].filter(([k]) => k.startsWith('review:')).map(([, v]) => JSON.parse(v).ids);
      expect(reviews).toEqual([['2027-01-07-1']]);
      expect(sent.filter((x) => x.chat_id === 2).length).toBe(1);
      await tick(env, new Date('2027-01-04T10:05:00Z'));
    } finally {
      globalThis.fetch = real;
    }
    expect(sent.filter((x) => x.chat_id === 2).length).toBe(1);
    expect(sent.some((x) => x.chat_id === 1 && x.text.includes('Коротка вправа'))).toBe(true);
  });
});

describe('журнал: робота, яку учень надіслав викладачці сам', () => {
  it('бот у чаті з викладачкою бачить посилання /t/<ключ> від учня й записує його один раз', async () => {
    const W = await import('../../worker/src/index.js');
    const exp = new Date(Date.now() + 864e5).toISOString();
    const store = new Map([['tg:student', JSON.stringify({ chat_id: 1 })], ['tg:teacher', JSON.stringify({ chat_id: 2 })], ['tg:biz', JSON.stringify({ id: 'B', enabled: true, can_reply: true })], ['share:abcdefgh12', JSON.stringify({ id: '2026-12-27-1', exp })]]);
    const KV = { get: async (k, t) => (store.has(k) ? (t === 'json' ? JSON.parse(store.get(k)) : store.get(k)) : null), put: async (k, v) => { store.set(k, v); }, delete: async (k) => { store.delete(k); } };
    const real = globalThis.fetch;
    globalThis.fetch = async (url) => (String(url).includes('/contents/') ? Response.json({ content: btoa(JSON.stringify({ id: '2026-12-27-1', date: '2026-12-27', kind: 'copy', title_uk: 'Перепиши' })) }) : Response.json({ ok: true, result: {} }));
    const upd = { business_message: { business_connection_id: 'B', chat: { id: 2 }, from: { id: 1 }, date: 1798450000, text: 'Γεια σας! https://grapho.sdhnik.workers.dev/t/abcdefgh12' } };
    try {
      await W.logMine({ KV, GRAPHO_DATA_TOKEN: 't' }, upd);
      await W.logMine({ KV, GRAPHO_DATA_TOKEN: 't' }, upd);
      await W.logMine({ KV, GRAPHO_DATA_TOKEN: 't' }, { business_message: { ...upd.business_message, from: { id: 2 } } });
    } finally { globalThis.fetch = real; }
    const log = JSON.parse(store.get('tg:log'));
    expect(log.length).toBe(1);
    expect(log[0]).toMatchObject({ kind: 'grade', via: 'me', manual: true, ok: true });
  });
});

import { tomorrowCount } from '../src/cards.js';
import { opensText } from '../src/status.js';
describe('перевірка інтерфейсу 28.12', () => {
  it('«завтра» не обіцяє більше карток, ніж дозволяє денна межа', () => {
    const up = [{ n: 0 }, { n: 7 }];
    expect(tomorrowCount(up, 0, 4)).toBe(4);
    expect(tomorrowCount(up, 0, 8)).toBe(7);
    expect(tomorrowCount(up, 5, 8)).toBe(8);
    expect(tomorrowCount([], 2, 4)).toBe(2);
  });
  it('у вівторок, але в четвер', () => {
    expect(opensText({ kind: 'diagnostic', date: '2027-01-05' })).toContain('у вівторок');
    expect(opensText({ kind: 'diagnostic', date: '2027-01-07' })).toContain('в четвер');
  });
});

import { audioPaths, counted, dictLines, dictReport, freshRun, heard, runOf } from '../src/dictation.js';
import { greekVoice } from '../src/speech.js';
import { asksHelp, levelOf } from '../src/levels.js';
import { blankHref, weekBlanks } from '../src/status.js';
describe('диктант', () => {
  const t = { id: '2027-01-15-K', kind: 'dictation', daily: true, date: '2027-01-15', mode: 'hand', lines: [{ el: 'Μένω στη Λευκωσία.', uk: 'Я живу в Нікосії.' }, { el: 'Πίνω νερό.', uk: 'Я пʼю воду.' }] };
  it('бланк не видає тексту диктанту', () => {
    expect(blankHref(t)).toBe('#/blank');
    expect(weekBlanks([t], new Date('2027-01-14T10:00:00'))).toEqual([]);
  });
  it('далі можна йти лише після прослуховування або перегляду саме цього речення', () => {
    const r = freshRun(dictLines(t).length);
    expect(heard(r)).toBe(false);
    const a = counted(r, 'plays');
    expect(heard(a)).toBe(true);
    expect(heard({ ...a, i: 1 })).toBe(false);
    expect(heard(counted({ ...a, i: 1 }, 'looks'))).toBe(true);
  });
  it('зберігає хід, а після зміни кількості речень починає спочатку', () => {
    const r = { ...counted(freshRun(2), 'plays'), i: 1 };
    expect(runOf(r, 2)).toEqual(r);
    expect(runOf(r, 3)).toEqual(freshRun(3));
    expect(runOf(null, 2)).toEqual(freshRun(2));
  });
  it('у text.json видно, слухав учень чи дивився', () => {
    const p = counted(freshRun(2), 'plays');
    expect(dictReport(p)).toEqual({ mode: 'audio', plays: [1, 0], looks: [0, 0] });
    expect(dictReport(counted(freshRun(2), 'looks')).mode).toBe('look');
    expect(dictReport(counted(p, 'looks')).mode).toBe('mixed');
  });
  it('це не самостійний текст: рівень С1, про допомогу не питаємо', () => {
    expect(levelOf(t)).toBe(1);
    expect(asksHelp(t)).toBe(false);
  });
  it('грає запис лише тоді, коли в ньому саме це речення', () => {
    const index = { lines: [{ el: 'Μένω στη Λευκωσία.', normal: '1-normal.mp3', slow: '1-slow.mp3' }, { el: 'Πίνω καφέ.', normal: '2-normal.mp3', slow: '2-slow.mp3' }] };
    const p = { normal: 'daily/audio/2027-01-15-K/1-normal.mp3', slow: 'daily/audio/2027-01-15-K/1-slow.mp3' };
    expect(audioPaths(t, index, () => 's')).toEqual([p, null]);
    expect(audioPaths(t, index, (x) => (x === p.slow ? null : 's'))).toEqual([null, null]);
    expect(audioPaths(t, null, () => 's')).toEqual([null, null]);
  });
  it('знаходить грецький голос за кодом мови', () => {
    expect(greekVoice([{ lang: 'en-US' }, { lang: 'el_GR', name: 'G' }]).name).toBe('G');
    expect(greekVoice([{ lang: 'el-GR', name: 'S' }]).name).toBe('S');
    expect(greekVoice([{ lang: 'elx' }, { lang: 'en-US' }])).toBeNull();
  });
});
