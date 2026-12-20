import { Icon, Logo } from '../icons.jsx';
import { data } from '../data.js';
import { queueState, queued } from '../queue.js';

export function Header({ title, back, brand, right, cls }) {
  return (
    <header class={`header${cls ? ' ' + cls : ''}`}>
      {back && (
        <a class="icon-btn" href={back} aria-label="Назад">
          <Icon name="back" />
        </a>
      )}
      {brand ? (
        <>
          <Logo size={36} />
          <span class="wordmark" style={{ flex: 1 }}>Γράφω</span>
        </>
      ) : (
        <h1>{title}</h1>
      )}
      {right}
    </header>
  );
}

// Рядок про проблеми синхронізації (без мережі, токен, черга)
export function SyncNote() {
  const d = data();
  const q = queued();
  const qs = queueState();
  if (d.error?.kind === 'token' || qs.error?.kind === 'token')
    return <div class="card"><span class="pill err">Токен не працює</span> <a href="#/options">Оновити в Опціях</a></div>;
  if (q.length)
    return (
      <div class="card small">
        <span class="pill warn">Чекає надсилання: {q.length}</span>{' '}
        {qs.error ? (qs.error.kind === 'net' ? 'Надішлю, щойно з’явиться інтернет.' : qs.error.msg) : 'Надсилаю…'}
      </div>
    );
  if (d.error?.kind === 'net') return <div class="muted" style={{ margin: '0 0 12px' }}>Без інтернету: показую останні завантажені дані.</div>;
  return null;
}

export const fmtTime = (iso) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const DAYS = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
export const fmtDay = (iso) => {
  const d = new Date(iso);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return 'сьогодні';
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'учора';
  return `${DAYS[d.getDay()]} ${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}`;
};

// Коротка назва завдання для списків
export function taskTitle(t) {
  if (!t) return 'Завдання';
  if (t.title_uk) return t.title_uk;
  if (t.kind === 'diagnostic') return 'Діагностика почерку';
  if (t.kind === 'accents') return 'Перепиши й постав наголоси';
  if (t.kind === 'copy') return 'Перепиши від руки';
  return 'Завдання';
}
