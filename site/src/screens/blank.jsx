import { useStore } from '../hooks.js';
import { tasks } from '../data.js';

// Бланк A4 для рукопису: 4 мітки по кутах, лінії. Для діагностики (D-01) зверху надрукований зразок.
export function Blank({ code }) {
  useStore();
  const task = code ? tasks().find((t) => (t.code || t.id) === code) : null;
  const sample = task?.source_text;
  const lines = sample ? 16 : 22;
  return (
    <div style={{ background: '#DDE3E2', minHeight: '100vh', paddingBottom: '20px' }}>
      <div class="print-bar">
        <button class="btn" onClick={() => print()}>Друкувати</button>
        <a class="btn secondary" href="#/" onClick={(e) => { if (history.length > 1) { e.preventDefault(); history.back(); } }}>Назад</a>
      </div>
      <div class="blank-page">
        <i class="mark tl" /><i class="mark tr" /><i class="mark bl" /><i class="mark br" />
        <div class="bhead"><span>Γράφω</span><span>{code || ''}</span></div>
        {sample && <div class="sample" lang="el">{sample}</div>}
        <div class="lines">{Array.from({ length: lines }, () => <div />)}</div>
      </div>
    </div>
  );
}
