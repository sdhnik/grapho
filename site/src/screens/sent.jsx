import { Header, SyncNote, fmtTime, taskTitle } from './ui.jsx';
import { Icon } from '../icons.jsx';
import { useStore } from '../hooks.js';
import { taskById } from '../data.js';
import { statusCtx } from '../ctx.js';
import { isDelayed, sentAt, taskState } from '../status.js';
import { hhmm, nextCheck } from '../schedule.js';

export function Sent({ id }) {
  useStore();
  const ctx = statusCtx();
  const task = taskById(id);
  const st = taskState(id, ctx);
  const at = sentAt(id, ctx);
  if (st === 'feedback') location.replace(`#/feedback/${id}`);
  const delayed = isDelayed(at);
  return (
    <>
      <Header title={taskTitle(task)} back="#/" />
      <main class="main">
        <SyncNote />
        <div class="hero">
          <div class="row" style={{ gap: '12px' }}>
            <span class="dot" style={{ width: '44px', height: '44px', borderRadius: '14px', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={st === 'queued' ? 'clock' : 'check'} />
            </span>
            <h2 style={{ margin: 0 }}>{st === 'queued' ? 'Збережено, чекає інтернету' : 'Надіслано'}</h2>
          </div>
          <p style={{ marginTop: '12px' }}>
            {st === 'queued'
              ? 'Текст і фото лежать на цьому пристрої. Надішлю, щойно з’явиться інтернет.'
              : delayed
                ? 'Перевірка затримується. Відгук прийде на одній з наступних перевірок, нічого робити не треба.'
                : `${at ? `Надіслано о ${fmtTime(at)}. ` : ''}Відгук прийде приблизно о ${hhmm(nextCheck(at ? new Date(at) : new Date()))}.`}
          </p>
          <a class="btn secondary" href="#/">На Головну</a>
        </div>
      </main>
    </>
  );
}
