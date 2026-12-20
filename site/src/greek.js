// Грецький текст: нормалізація для порівняння, підрахунок слів, зняття наголосів.

// Два коди наголосу (tonos U+0301 і oxia U+1F71…), апострофи, грецький знак питання (U+037E) і крапка з комою.
const OXIA = { 'ά': 'ά', 'έ': 'έ', 'ή': 'ή', 'ί': 'ί', 'ό': 'ό', 'ύ': 'ύ', 'ώ': 'ώ' };

export function normalize(s) {
  let t = (s || '').normalize('NFC');
  t = t.replace(/[άέήίόύώ]/g, (c) => OXIA[c]);
  t = t.replace(/[\u2019\u2018\u02BC\u0060\u00B4]/g, "'");
  t = t.replace(/\u037E/g, ';');
  t = t.replace(/\s+/g, ' ').trim();
  return t;
}

// Рівність відповіді «Виправ сам»: регістр першої літери враховується, пробіли й коди символів ні.
export const sameAnswer = (a, b) => normalize(a) === normalize(b);

export function countWords(s) {
  const t = normalize(s);
  if (!t) return 0;
  return t.split(' ').filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

// Зняти наголоси (для завдань «постав наголоси»), діерезис лишається.
export function stripAccents(s) {
  return (s || '')
    .normalize('NFD')
    .replace(/\u0301/g, '')
    .normalize('NFC')
    .replace(/ΐ/g, 'ϊ')
    .replace(/ΰ/g, 'ϋ');
}

// Слово без розділових знаків по краях: для пошуку правок у розшифровці.
export const bare = (w) => normalize(w).replace(/^[^\p{L}\p{N}[]+|[^\p{L}\p{N}\]?]+$/gu, '');
