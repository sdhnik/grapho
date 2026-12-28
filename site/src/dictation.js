// Диктант (kind 'dictation', п'ятниця, daily/<дата>-K.json): чисті функції без DOM.
// Речення лежать у lines: [{ el, uk }], а не в source_text: до відгуку учень не має бачити тексту
// ні на екрані завдання, ні на бланку.
export const isDictation = (t) => t?.kind === 'dictation';
export const dictLines = (t) => (t?.lines || []).filter((l) => l?.el);

// Шляхи записів для кожного речення. Запис годиться, лише якщо в ньому саме цей текст і обидва файли є.
export function audioPaths(t, index, sha) {
  return dictLines(t).map((l, j) => {
    const a = index?.lines?.[j];
    if (!a || a.el !== l.el) return null;
    const p = { normal: `daily/audio/${t.id}/${a.normal}`, slow: `daily/audio/${t.id}/${a.slow}` };
    return sha(p.normal) && sha(p.slow) ? p : null;
  });
}

export const LOOK_SECONDS = 5; // «Подивись, закрий, напиши»
export const PAUSE_MS = 3500; // між першим і другим, повільнішим, читанням

export const freshRun = (n) => ({ i: 0, mode: 'audio', plays: Array(n).fill(0), looks: Array(n).fill(0), done: false });

// Збережений хід диктанту; якщо завдання змінилося (інша кількість речень), починаємо спочатку.
export const runOf = (saved, n) => (saved && saved.plays?.length === n && saved.looks?.length === n ? { ...saved, i: Math.min(saved.i || 0, n - 1) } : freshRun(n));

export const counted = (run, key) => ({ ...run, [key]: run[key].map((x, j) => (j === run.i ? x + 1 : x)) });

// Далі можна йти, коли речення хоч раз прозвучало або його показано.
export const heard = (run) => run.plays[run.i] + run.looks[run.i] > 0;

// Що записати в text.json: слухав чи дивився й скільки разів кожне речення.
export function dictReport(run) {
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  return { mode: !sum(run.looks) ? 'audio' : !sum(run.plays) ? 'look' : 'mixed', plays: run.plays, looks: run.looks };
}
