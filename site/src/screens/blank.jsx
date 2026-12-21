import { stripAccents } from '../greek.js';
import { useStore } from '../hooks.js';
import { tasks } from '../data.js';

// Бланк A4 за макетом FirstRunBlankDesktop: кутові мітки-скоби, шапка з кодом, для діагностики й завдань кроку 1
// інструкція й текст у рамці, далі лінії. Для решти завдань бланк універсальний: лише мітки й лінії.
// Зразок діагностики вшитий у застосунок: бланк D-01 має друкуватися з текстом
// навіть до підключення токена чи до першої синхронізації (тоді tasks() ще порожній).
// Джерело — grapho-data tasks/D-01.json; якщо там текст зміниться, береться він.
const D01_FALLBACK = { id: 'D-01', code: 'D-01', kind: 'diagnostic', source_text: 'Αγαπητή Άννα,\nΕίμαι στη Λευκωσία με την οικογένειά μου. Ο καιρός είναι ωραίος και κάθε πρωί πίνουμε καφέ στη θάλασσα. Το απόγευμα περπατάμε στο κέντρο. Εδώ όλα είναι πολύ ήσυχα. Θα σου γράψω ξανά την Κυριακή.\nΦιλιά,\nΆλεξ' };

const SAMPLE_KINDS = ['diagnostic', 'copy', 'accents'];
const INSTR = {
  diagnostic: 'Перепиши текст від руки на лініях нижче. Звичайним почерком, без поспіху, з усіма наголосами.',
  copy: 'Перепиши текст від руки на лініях нижче, літера в літеру, з усіма наголосами.',
  accents: 'Перепиши текст від руки на лініях нижче й постав наголоси. У кожному слові з двох і більше складів наголос є завжди.',
};

export function BlankSheet({ code }) {
  useStore();
  const task = code ? tasks().find((t) => (t.code || t.id) === code) || (code === 'D-01' ? D01_FALLBACK : null) : null;
  const diag = task?.kind === 'diagnostic';
  // Текст друкується на бланку для діагностики й завдань кроку 1: переписувати з аркуша зручніше, ніж з екрана.
  // У «Постав наголоси» друкуємо текст без наголосів, як на екрані.
  const sample = task && SAMPLE_KINDS.includes(task.kind) && task.source_text ? (task.kind === 'accents' ? stripAccents(task.source_text) : task.source_text) : null;
  const lines = sample ? 12 : 17;
  return (
    <div class="blank-page">
      <i class="mark tl" /><i class="mark tr" /><i class="mark bl" /><i class="mark br" />
      <div class="bhead">
        <span lang="el">{diag ? 'Γράφω · Διάγνωση' : 'Γράφω'}</span>
        <span>{code || ''}</span>
      </div>
      {sample && <div class="binstr">{INSTR[task.kind]}</div>}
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
