import { Header, SyncNote, fmtTime, nWords, taskTitle } from './ui.jsx';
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
      <Header title="" back="#/" />
      <main class="main">
        <SyncNote />
        <div class="sent-ok">
          <span class="tick"><Icon name={st === 'queued' ? 'clock' : 'check'} size={34} width={2.6} /></span>
          <h2>{st === 'queued' ? 'Збережено' : 'Надіслано'}</h2>
          <div class="muted">{taskTitle(task)}{task?.words ? ` · ${nWords(task.words)}` : ''}{at ? ` · ${fmtTime(at)}` : ''}</div>
        </div>
        <div class="notice">
          <Icon name="clock" />
          <div style={{ flex: 1 }}>
            <div class="t">
              {st === 'queued' ? 'Чекає інтернету' : delayed ? 'Перевірка затримується' : `Відгук ${sameDay(at) ? 'сьогодні ' : ''}о ${hhmm(nextCheck(at ? new Date(at) : new Date()))}`}
            </div>
            <div class="muted">
              {st === 'queued' ? 'Текст і фото лежать на цьому пристрої. Надішлю, щойно з’явиться інтернет.' : delayed ? 'Відгук прийде на одній з наступних перевірок, нічого робити не треба.' : 'Відгук з’явиться на Головній, щойно Claude перевірить текст.'}
            </div>
          </div>
        </div>
        <a class="btn block" href="#/">На головну</a>
      </main>
    </>
  );
}

const sameDay = (at) => {
  const n = nextCheck(at ? new Date(at) : new Date());
  return n && n.toDateString() === new Date().toDateString();
};
