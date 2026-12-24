import { shown } from './write.jsx';
import { useEffect } from 'preact/hooks';
import { local, setLocal, useStore } from '../hooks.js';
import { taskById, tasks } from '../data.js';
import { unapproved } from '../status.js';

// Бланк A4 за макетом FirstRunBlankDesktop: кутові мітки-скоби, шапка з кодом, для діагностики й завдань кроку 1
// інструкція й текст у рамці, далі лінії. Для решти завдань бланк універсальний: лише мітки й лінії.
// Зразок діагностики вшитий у застосунок: бланк D-01 має друкуватися з текстом
// навіть до підключення токена чи до першої синхронізації (тоді tasks() ще порожній).
// Джерело — grapho-data tasks/D-01.json; якщо там текст зміниться, береться він.
const D01_FALLBACK = { id: 'D-01', code: 'D-01', kind: 'diagnostic', source_text: 'Αγαπητή Άννα,\nΕίμαι στη Λευκωσία με την οικογένειά μου. Ο καιρός είναι ωραίος και κάθε πρωί πίνουμε καφέ στη θάλασσα. Το απόγευμα περπατάμε στο κέντρο. Εδώ όλα είναι πολύ ήσυχα. Θα σου γράψω ξανά την Κυριακή.\nΦιλιά,\nΆλεξ' };

const SAMPLE_KINDS = ['diagnostic', 'copy', 'accents', 'sentences', 'message', 'minitext', 'letter'];
const INSTR = {
  diagnostic: 'Перепиши текст від руки на лініях нижче. Звичайним почерком, без поспіху, з усіма наголосами.',
  copy: 'Перепиши текст від руки на лініях нижче, літера в літеру, з усіма наголосами.',
  accents: 'Перепиши текст від руки на лініях нижче й постав наголоси. У кожному слові з двох і більше складів наголос є завжди.',
  sentences: 'Склади з підказок речення на лініях нижче: зміни форму слів, додай артиклі й прийменники. Пиши номер перед кожним реченням.',
  message: 'Напиши повідомлення на лініях нижче. Виконай усі пункти завдання.',
  minitext: 'Напиши короткий текст на лініях нижче.',
  letter: 'Напиши лист на лініях нижче. Виконай усі пункти завдання.',
};

export function BlankSheet({ code }) {
  useStore();
  const task = code ? tasks().find((t) => (t.code || t.id) === code) || taskById(code) || (code === 'D-01' ? D01_FALLBACK : null) : null;
  const diag = task?.kind === 'diagnostic';
  // Текст друкується на бланку для діагностики й завдань кроку 1: переписувати з аркуша зручніше, ніж з екрана.
  // У «Постав наголоси» друкуємо текст без наголосів, як на екрані.
  const sample = task && SAMPLE_KINDS.includes(task.kind) ? shown(task) || null : null;
  const lines = sample ? 12 : 17;
  return (
    <div class="blank-page">
      <i class="mark tl" /><i class="mark tr" /><i class="mark bl" /><i class="mark br" />
      <div class="bhead">
        <span lang="el">{diag ? 'Γράφω · Διάγνωση' : task?.kind === 'sim' ? `Γράφω · Προσομοίωση · ${task.part === 'B' ? 'Β' : 'Α'}` : 'Γράφω'}</span>
        <span>{task && unapproved(task) ? <small class="bunap">ще не погоджено · </small> : null}{code || ''}</span>
      </div>
      {sample && <div class="binstr">{INSTR[task.kind]}</div>}
      {sample && <div class="sample" lang="el" style={{ whiteSpace: "pre-line" }}>{sample}</div>}
      <div class="lines">{Array.from({ length: lines }, () => <div />)}</div>
    </div>
  );
}

export function Blank({ code, codes }) {
  const list = codes ? codes.split(',').filter(Boolean) : [code];
  // коли надруковано: якщо викладач змінить завдання після друку, екран письма попросить передрукувати
  useEffect(() => {
    const mark = () => setLocal('printed', { ...local('printed', {}), ...Object.fromEntries(list.map((c) => [c, new Date().toISOString()])) });
    addEventListener('beforeprint', mark);
    return () => removeEventListener('beforeprint', mark);
  }, [code, codes]);
  return (
    <div class="blank-wrap">
      <div class="print-bar">
        <button class="btn" onClick={() => print()}>Друкувати</button>
        <a class="btn secondary" href="#/" onClick={(e) => { if (history.length > 1) { e.preventDefault(); history.back(); } }}>Назад</a>
      </div>
      {list.map((c) => <BlankSheet code={c} />)}
    </div>
  );
}
