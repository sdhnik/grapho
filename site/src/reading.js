// Читання: завдання лежать у grapho-data reading/tasks/<id>.json, результати в reading/results/.
// Окрема тека, щоб тиха перевірка письма (tasks/ без texts/) не рахувала їх невиконаними.
//
// Формат завдання:
// { id, date, rtype: 'tf' | 'match' | 'choice' | 'gaps', title_uk, minutes, goal_minutes,
//   instruction_el, instruction_uk, texts: [{ label, body }],
//   items: [...],                      // перший з example: true — приклад 0, у бал не йде
//   endings: [{ k: 'Α', t }],          // лише match
//   bank: ['слово', ...],              // лише gaps; у body пропуски позначені {{0}}, {{1}} …
//   glossary: { 'слово': 'переклад' }, // ключ: слово без наголосів, малими
//   phrases: [{ el: 'λαϊκή αγορά', uk: 'ринок, базар' }] }
// Пункти: tf { q, q_uk, a: 'Σ'|'Λ', quote, why_uk }; match { q, a: 'Γ', quote, why_uk };
// choice { q, q_uk, dialog: [..], options: [4], a: індекс, quote, why_uk }; gaps { a: 'слово', quote, why_uk }.
import { stripAccents } from './greek.js';

export const RTYPES = {
  tf: { n: 1, uk: 'правда чи неправда' },
  match: { n: 2, uk: 'закінчення речень' },
  choice: { n: 3, uk: 'вибір відповіді' },
  gaps: { n: 4, uk: 'пропуски' },
};
export const TF = ['Σ', 'Λ'];
export const LETTERS = ['α', 'β', 'γ', 'δ'];

// Ключ словника: без наголосів, діерезису й розділових знаків, малими; τελικό ς = σ.
export const wordKey = (w) =>
  stripAccents(String(w || '').toLowerCase())
    .replace(/[ϊΐ]/g, 'ι')
    .replace(/[ϋΰ]/g, 'υ')
    .replace(/ς/g, 'σ')
    .replace(/[^\p{L}\p{N}]/gu, '');

// Текст на слова й проміжки; кожне слово знає, чи воно в стійкому виразі (phrase).
export function tokenize(body, phrases = []) {
  const toks = [];
  const re = /(\{\{\d+\}\})|([\p{L}\p{N}'’]+)|([^\p{L}\p{N}{]+|\{)/gu;
  let m;
  while ((m = re.exec(body))) {
    if (m[1]) toks.push({ gap: Number(m[1].slice(2, -2)) });
    else if (m[2]) toks.push({ w: m[2], key: wordKey(m[2]) });
    else toks.push({ s: m[3] });
  }
  const words = toks.map((t, i) => (t.w ? i : -1)).filter((i) => i >= 0);
  for (const ph of phrases) {
    const keys = ph.el.split(/\s+/).map(wordKey).filter(Boolean);
    for (let i = 0; i + keys.length <= words.length; i++) {
      if (keys.every((k, j) => toks[words[i + j]].key === k)) for (let j = 0; j < keys.length; j++) toks[words[i + j]].phrase = ph;
    }
  }
  return toks;
}

export const lookup = (task, key) => task?.glossary?.[key] ?? null;

export const scored = (task) => (task?.items || []).filter((it) => !it.example);

// Бал: правильні, помилки й «не встиг» (без відповіді) окремо, як у програмі.
export function scoreReading(task, answers) {
  const per = scored(task).map((it, i) => {
    const got = answers[i];
    const ok = got !== undefined && got !== null && got !== '' && String(got) === String(it.a);
    return { i, got, ok, missed: got === undefined || got === null || got === '' };
  });
  return {
    total: per.length,
    correct: per.filter((p) => p.ok).length,
    wrong: per.filter((p) => !p.ok && !p.missed).length,
    missed: per.filter((p) => p.missed).length,
    per,
  };
}

export function verdict(correct, total) {
  const r = total ? correct / total : 0;
  return r >= 0.85 ? 'Чудово!' : r >= 0.6 ? 'Добре!' : r >= 0.4 ? 'Непогано' : 'Варто повторити';
}

export const fmtSec = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

// Завдання 2 і 4: закінчення чи слова, вже вибрані в інших пунктах (і в прикладі 0).
export function usedAnswers(task, answers, except) {
  const s = new Set();
  const ex = (task.items || []).find((it) => it.example);
  if (ex) s.add(ex.a);
  Object.entries(answers).forEach(([i, v]) => Number(i) !== except && v && s.add(v));
  return s;
}
