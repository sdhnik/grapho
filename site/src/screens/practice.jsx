import { Header, SyncNote, fmtDay, taskTitle } from './ui.jsx';
import { useStore } from '../hooks.js';
import { statusCtx } from '../ctx.js';
import { sentAt, taskState } from '../status.js';
import { feedbackFor } from '../data.js';

const LABEL = { open: 'Не почато', queued: 'Чекає інтернету', sent: 'На перевірці', feedback: 'Відгук' };

export function Practice() {
  useStore();
  const ctx = statusCtx();
  const rows = ctx.tasks.map((t) => ({ t, st: taskState(t.id, ctx) }));
  const open = rows.filter((r) => r.st === 'open');
  const done = rows.filter((r) => r.st !== 'open').reverse();
  const Row = ({ t, st }) => {
    const fb = st === 'feedback' ? feedbackFor(t.id) : null;
    const at = sentAt(t.id, ctx);
    const href = st === 'open' ? `#/write/${t.id}` : st === 'feedback' ? `#/feedback/${t.id}` : `#/sent/${t.id}`;
    return (
      <a class="fix row" href={href} style={{ textDecoration: 'none', color: 'inherit', justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <div>
          <div style={{ fontWeight: 700 }}>{taskTitle(t)}</div>
          <div class="muted">Крок {t.step ?? 1}{at ? ` · ${fmtDay(at)}` : ''}</div>
        </div>
        <span class={`pill${st === 'sent' || st === 'queued' ? ' warn' : ''}`}>
          {fb?.score?.percent !== undefined ? `${fb.score.percent}%` : fb?.score?.points !== undefined ? `${fb.score.points}/${fb.score.max}` : LABEL[st]}
        </span>
      </a>
    );
  };
  return (
    <>
      <Header title="Практика" cls="page" />
      <main class="main">
        <SyncNote />
        <div class="card">
          <h2>Завдання</h2>
          {open.length ? open.map((r) => <Row {...r} />) : <p class="muted">Нових завдань поки немає.</p>}
        </div>
        <div class="card">
          <h2>Архів</h2>
          {done.length ? done.map((r) => <Row {...r} />) : <p class="muted">Тут з’являться надіслані тексти й відгуки.</p>}
        </div>
        <div class="card row" style={{ justifyContent: 'space-between' }}>
          <div><b>Бланк для письма</b><div class="muted">Лінії й мітки по кутах; підійде й аркуш у лінію.</div></div>
          <a class="btn secondary" href="#/blank" target="_blank" rel="noopener">Відкрити</a>
        </div>
        <p class="muted">Читання й симуляції з’являться в наступних оновленнях.</p>
      </main>
    </>
  );
}
