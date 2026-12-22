// Логіка повного відгуку: варіанти наголосу, лічильники для картки балу.
import { normalize, stripAccents } from './greek.js';
import { groupKind } from './marks.js';

const VOW = 'αεηιουω';
const DIPH = ['αι', 'ει', 'οι', 'ου', 'υι', 'αυ', 'ευ', 'ηυ'];
const ACC = { α: 'ά', ε: 'έ', η: 'ή', ι: 'ί', ο: 'ό', υ: 'ύ', ω: 'ώ', Α: 'Ά', Ε: 'Έ', Η: 'Ή', Ι: 'Ί', Ο: 'Ό', Υ: 'Ύ', Ω: 'Ώ' };

// Позиції, куди можна поставити наголос: по одній на склад (у дифтонгу — друга літера).
function nuclei(word) {
  const w = word.toLowerCase();
  const out = [];
  for (let i = 0; i < w.length; i++) {
    if (!VOW.includes(w[i])) continue;
    if (i + 1 < w.length && DIPH.includes(w[i] + w[i + 1])) {
      out.push(i + 1);
      i++;
    } else out.push(i);
  }
  return out;
}

// Варіанти для «де наголос?»: правильна форма + інші склади з трьох останніх.
// null, якщо слово не підходить (кілька наголосів, без наголосу, з діерезисом).
export function accentVariants(correct) {
  const c = normalize(correct);
  const accents = (c.normalize('NFD').match(/\u0301/g) || []).length;
  if (accents !== 1 || /[ϊϋΐΰ]/.test(c)) return null;
  const plain = stripAccents(c);
  const pos = nuclei(plain).slice(-3);
  if (pos.length < 2) return null;
  const forms = pos.map((i) => plain.slice(0, i) + (ACC[plain[i]] || plain[i]) + plain.slice(i + 1));
  if (!forms.includes(c)) return null;
  return forms;
}

// Лічильники для темної картки кроку 1: наголоси й правопис «x з y».
export function stepCounts(fb) {
  const model = fb.model_text || fb.transcript || '';
  const words = model.normalize('NFC').match(/[\p{L}]+/gu) || [];
  const accented = words.filter((w) => /[άέήίόύώΐΰΆΈΉΊΌΎΏ]/.test(w)).length;
  const by = {};
  for (const c of fb.corrections || []) {
    const k = groupKind(c.group);
    by[k] = (by[k] || 0) + 1;
  }
  return {
    accent: accented ? { ok: Math.max(0, accented - (by.accent || 0)), of: accented } : null,
    spelling: words.length ? { ok: Math.max(0, words.length - (by.spelling || 0)), of: words.length } : null,
    by,
  };
}

// Пункти для проходження: картки (певні правки), інакше всі правки.
export function fixItems(fb) {
  const src = (fb.cards || []).length ? fb.cards : fb.corrections || [];
  return src.map((c) => ({ ...c, kind: groupKind(c.group), variants: groupKind(c.group) === 'accent' ? accentVariants(c.correct) : null }));
}
