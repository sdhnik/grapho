import { useStore } from '../hooks.js';
import { tasks } from '../data.js';

// Бланк A4 за макетом FirstRunBlankDesktop: кутові мітки-скоби, шапка з кодом, для діагностики (D-01)
// інструкція й текст-зразок у рамці, далі лінії. Для звичайних завдань бланк універсальний: лише мітки й лінії.
// Зразок діагностики вшитий у застосунок: бланк D-01 має друкуватися з текстом
// навіть до підключення токена чи до першої синхронізації (тоді tasks() ще порожній).
// Джерело — grapho-data tasks/D-01.json; якщо там текст зміниться, береться він.
const D01_FALLBACK = { id: 'D-01', code: 'D-01', kind: 'diagnostic', source_text: 'Αγαπητή Άννα,\nΕίμαι στη Λευκωσία με την οικογένειά μου. Ο καιρός είναι ωραίος και κάθε πρωί πίνουμε καφέ στη θάλασσα. Το απόγευμα περπατάμε στο κέντρο. Εδώ όλα είναι πολύ ήσυχα. Θα σου γράψω ξανά την Κυριακή.\nΦιλιά,\nΆλεξ' };

export function BlankSheet({ code }) {
  useStore();
  const task = code ? tasks().find((t) => (t.code || t.id) === code) || (code === 'D-01' ? D01_FALLBACK : null) : null;
  const diag = task?.kind === 'diagnostic';
  const sample = diag ? task.source_text : null;
  const lines = sample ? 12 : 17;
  return (
    <div class="blank-page">
      <i class="mark tl" /><i class="mark tr" /><i class="mark bl" /><i class="mark br" />
      <div class="bhead">
        <span lang="el">{diag ? 'Γράφω · Διάγνωση' : 'Γράφω'}</span>
        <span>{code || ''}</span>
      </div>
      {diag && <div class="binstr">Перепиши текст від руки на лініях нижче. Звичайним почерком, без поспіху, з усіма наголосами.</div>}
      {sample && <div class="sample" lang="el">{sample}</div>}
      <div class="lines">{Array.from({ length: lines }, () => <div />)}</div>
    </div>
  );
}

export function Blank({ code }) {
  return (
    <div class="blank-wrap">
      <div class="print-bar">
        <button class="btn" onClick={() => print()}>Друкувати</button>
        <a class="btn secondary" href="#/" onClick={(e) => { if (history.length > 1) { e.preventDefault(); history.back(); } }}>Назад</a>
      </div>
      <BlankSheet code={code} />
    </div>
  );
}
