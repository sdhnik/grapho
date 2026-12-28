// Запитання перед надсиланням: чим учень користувався. І таймер «Почати / Закінчити» для письма від руки.
import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../icons.jsx';
import { HELP } from '../levels.js';
import { local, setLocal } from '../hooks.js';

export function HelpSheet({ onSend, onBack, busy, action = 'Надіслати' }) {
  const [kind, setKind] = useState(null);
  return (
    <div class="ty-sheet-wrap" role="dialog" aria-modal="true" aria-label="Чим ти користувався?">
      <div class="ty-sheet">
        <i class="grip" />
        <h2>Чим користуєшся, крім завдання?</h2>
        <div class="help-list" role="radiogroup">
          {HELP.map((h) => (
            <button role="radio" aria-checked={kind === h.kind} class={`help-opt${kind === h.kind ? ' on' : ''}`} onClick={() => setKind(h.kind)}>
              <i><Icon name="check" size={14} width={3} /></i>
              <span><b>{h.title}</b><small>{h.sub}</small></span>
            </button>
          ))}
        </div>
        <p class="ty-sheet-note">Оцінка від цього не змінюється. Відповідь лише показує, що вже виходить без допомоги.</p>
        <div class="ty-sheet-btns">
          <button class="btn outline" onClick={onBack} disabled={busy}>Назад</button>
          <button class="btn" disabled={!kind || busy} onClick={() => onSend(kind)}>{busy ? 'Хвилинку…' : action}</button>
        </div>
      </div>
    </div>
  );
}

const mm = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
export const timerOf = (id) => local(`timer.${id}`, null);
export const timerSeconds = (t) => (t?.start ? Math.max(0, Math.round((new Date(t.stop || Date.now()) - new Date(t.start)) / 1000)) : null);
export function stopTimer(id) {
  const t = timerOf(id);
  if (t?.start && !t.stop) setLocal(`timer.${id}`, { ...t, stop: new Date().toISOString() });
  return timerOf(id);
}

// Час від натискання «Почати» до «Закінчити». Лежить на пристрої, тож закритий застосунок відлік не губить.
export function HandTimer({ id, minutes, stopped }) {
  const [t, setT] = useState(() => timerOf(id));
  const [, tick] = useState(0);
  const cur = stopped ? timerOf(id) : t;
  const running = cur?.start && !cur.stop;
  useEffect(() => {
    if (!running) return;
    const i = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(i);
  }, [running]);
  const save = (v) => { setLocal(`timer.${id}`, v); setT(v); };
  const s = timerSeconds(cur);
  return (
    <div class="hand-timer">
      <Icon name="timer" size={20} />
      <div>
        <b>{s == null ? 'Час письма' : mm(s)}</b>
        <span>{running ? `орієнтир ${minutes} хв, поспішати не треба` : s == null ? `орієнтир ${minutes} хв` : 'час записано'}</span>
      </div>
      {running ? (
        <button class="btn outline sm" onClick={() => save({ ...cur, stop: new Date().toISOString() })}>Закінчити</button>
      ) : s == null ? (
        <button class="btn dark sm" onClick={() => save({ start: new Date().toISOString() })}>Почати</button>
      ) : (
        <button class="btn outline sm" onClick={() => save({ start: new Date(Date.now() - s * 1000).toISOString() })}>Продовжити</button>
      )}
    </div>
  );
}
