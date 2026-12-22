// Чи завдання пишеться з клавіатури, і підрахунок речень у набраному тексті.
export const isTyped = (t, q) => !!q?.get?.('kbd') || !q?.get?.('hand') && (['sentences', 'minitext', 'message'].includes(t.kind) ? t.mode !== 'hand' : t.kind === 'letter' && t.mode === 'keyboard');
export const sentenceCount = (s) => (s.match(/[^.;!?]*[\p{L}][^.;!?]*[.;!?]+/gu) || []).length + (/[\p{L}][^.;!?]*$/u.test(s.trim()) ? 1 : 0);
