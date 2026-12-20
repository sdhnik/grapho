// Розбиття розшифровки на шматки з позначками правок і нерозбірливих слів.
import { bare } from './greek.js';

export function groupKind(group = '') {
  const g = group.toLowerCase();
  if (g.startsWith('наголос')) return 'accent';
  if (g.startsWith('лексика')) return 'vocab';
  if (g.startsWith('правопис')) return 'spelling';
  return 'grammar';
}

// corrections: [{ wrote, correct, group }]; кожна правка позначає перше ще не позначене входження слова.
export function marks(text, corrections = [], unsure = []) {
  const tokens = text.split(/(\s+)/);
  const used = new Set();
  const out = tokens.map((t) => ({ text: t }));
  for (const c of corrections) {
    const want = bare(c.wrote || '');
    if (!want) continue;
    const i = tokens.findIndex((t, j) => !used.has(j) && bare(t) === want);
    if (i < 0) continue;
    used.add(i);
    out[i] = { text: tokens[i], kind: groupKind(c.group), title: `${c.group}: ${c.correct}` };
  }
  const uns = new Set(unsure.map((u) => bare(u)));
  tokens.forEach((t, i) => {
    if (used.has(i)) return;
    if (t.includes('[?]') || (bare(t) && uns.has(bare(t)))) out[i] = { text: t, kind: 'unsure', title: 'нерозбірливо' };
  });
  // злити сусідні звичайні шматки
  const merged = [];
  for (const p of out) {
    const last = merged.at(-1);
    if (last && !last.kind && !p.kind) last.text += p.text;
    else merged.push({ ...p });
  }
  return merged;
}
