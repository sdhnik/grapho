// Чисті функції над program.json (редакція 2, затверджена 21.12.2026).

// Поточний крок: перший, у якого крайній термін (until) ще не минув.
export function stepFor(steps, today) {
  return (steps || []).find((s) => today <= s.until) || null;
}

// Підетап кроку на дату (крок 2: речення → мінітекст; крок 3: 30–50 → 50–70 слів).
export function stepPart(step, today) {
  return (step?.parts || []).find((p) => p.from <= today && today <= p.until) || null;
}

// Тест: двозначні пункти не рахуються, результат нормалізується до 25 балів.
// answers: { [пункт]: true|false|null }, excluded: список пунктів без оцінки.
export function setScore(answers, excluded = [], max = 25) {
  const skip = new Set(excluded);
  const counted = Object.keys(answers).filter((k) => !skip.has(k));
  const correct = counted.filter((k) => answers[k] === true).length;
  const missed = counted.filter((k) => answers[k] == null).length; // «не встиг»
  const wrong = counted.length - correct - missed; // «помилка»
  const score = counted.length ? Math.round((correct / counted.length) * max * 10) / 10 : 0;
  return { correct, wrong, missed, counted: counted.length, excluded: Object.keys(answers).length - counted.length, score, max };
}
