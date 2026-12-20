import { Header, SyncNote, fmtDay, fmtTime, taskTitle } from './ui.jsx';
import { Icon } from '../icons.jsx';
import { useStore } from '../hooks.js';
import { statusCtx } from '../ctx.js';
import { homeCard, sentAt, taskState } from '../status.js';
import { greeting, hhmm, isLessonDay, isWritingDay, isoDate, nextCheck, weekOf, schedule } from '../schedule.js';
import { data, program } from '../data.js';

const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];

function Week({ ctx }) {
  const now = new Date();
  const today = isoDate(now);
  const s = schedule();
  const start = program()?.start || '2026-12-21';
  // дні, коли щось надіслано
  const sentDays = new Set(
    ctx.tasks.map((t) => sentAt(t.id, ctx)).filter(Boolean).map((iso) => isoDate(new Date(iso)))
  );
  return (
    <div class="card">
      <div class="week" role="list" aria-label="Цей тиждень">
        {weekOf(now).map((d, i) => {
          const iso = isoDate(d);
          const writing = isWritingDay(d, s);
          const lesson = isLessonDay(d, s);
          const done = sentDays.has(iso);
          const missed = writing && !done && iso < today && iso >= start;
          const tip = done ? 'Написано' : missed ? 'Пропущено, тема переходить далі' : writing ? `Письмо о ${s.writing[d.getDay()]}` : lesson ? 'Урок з викладачем' : 'Вільний день';
          return (
            <div role="listitem" class={`day${iso === today ? ' today' : ''}${done ? ' done' : ''}${missed ? ' missed' : ''}`} title={tip} aria-label={`${WD[i]}: ${tip}`}>
              {WD[i]}
              <span class="dot">
                <Icon size={18} name={done ? 'check' : missed ? 'cross' : writing ? 'pen' : lesson ? 'book' : 'clock'} />
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MainCard({ ctx }) {
  const now = new Date();
  const c = homeCard(ctx, now);
  if (c.kind === 'feedback')
    return (
      <div class="hero">
        <div class="kicker">Відгук готовий</div>
        <h2>{taskTitle(c.task)}</h2>
        <p>Подивись, що вийшло добре і що виправити.</p>
        <a class="btn" href={`#/feedback/${c.task.id}`}>Відкрити відгук</a>
      </div>
    );
  if (c.kind === 'diagnostic')
    return (
      <div class="hero">
        <div class="kicker">Перед стартом</div>
        <h2>Діагностика почерку</h2>
        <p>Перепиши короткий текст від руки й сфотографуй. Це 5–10 хвилин, не оцінка: так перевірка навчиться читати твій почерк.</p>
        <a class="btn" href={`#/write/${c.task.id}`}>Почати</a>
      </div>
    );
  if (c.kind === 'task') {
    const writing = isWritingDay(now);
    const lesson = isLessonDay(now);
    return (
      <>
        {c.waiting && <Waiting ctx={ctx} task={c.waiting} />}
        <div class="hero">
          <div class="kicker">{writing ? 'Завдання дня' : 'Наступне завдання'}</div>
          <h2>{taskTitle(c.task)}</h2>
          <p>
            {writing
              ? `Крок ${c.task.step}. Від руки, приблизно ${c.task.minutes || 15} хв.`
              : lesson
                ? 'Сьогодні урок з викладачем. Завдання чекає на день письма, але можна й наперед.'
                : 'Сьогодні вільний день. Можна написати наперед.'}
          </p>
          <a class={`btn${writing ? '' : ' secondary'}`} href={`#/write/${c.task.id}`}>{writing ? 'Почати' : 'Відкрити'}</a>
        </div>
      </>
    );
  }
  if (c.kind === 'waiting' || c.kind === 'delayed') return <Waiting ctx={ctx} task={c.task} hero />;
  const last = Object.values(data().files)
    .map((f) => f.data?.checked_at)
    .filter(Boolean)
    .sort()
    .at(-1);
  return (
    <div class="hero">
      <div class="kicker">Усе зроблено</div>
      <h2>Нових завдань немає</h2>
      <p>Нові завдання з’являться після наступної перевірки{last ? `; остання була ${fmtDay(last)} о ${fmtTime(last)}` : ''}.</p>
    </div>
  );
}

function Waiting({ ctx, task, hero }) {
  const at = sentAt(task.id, ctx);
  const st = taskState(task.id, ctx);
  const c = homeCard({ ...ctx, tasks: [task] });
  const delayed = c.kind === 'delayed';
  const text =
    st === 'queued'
      ? 'Чекає інтернету, надішлю сам.'
      : delayed
        ? 'Перевірка затримується. Відгук прийде на одній з наступних перевірок, нічого робити не треба.'
        : `Надіслано ${at ? `о ${fmtTime(at)}` : ''}. Відгук прийде приблизно о ${hhmm(nextCheck(at ? new Date(at) : new Date()))}.`;
  if (hero)
    return (
      <div class="hero">
        <div class="kicker">{delayed ? 'Затримка' : 'На перевірці'}</div>
        <h2>{taskTitle(task)}</h2>
        <p>{text}</p>
      </div>
    );
  return (
    <div class="card row" style={{ flexWrap: 'nowrap' }}>
      <Icon name="clock" />
      <div class="small"><b>{taskTitle(task)}</b> — {text}</div>
    </div>
  );
}

export function Home() {
  useStore();
  const ctx = statusCtx();
  const loading = !data().at && !ctx.tasks.length;
  return (
    <>
      <Header brand cls="home-head" />
      <main class="main">
        <div class="greet">{greeting()}!</div>
        <SyncNote />
        {loading ? <div class="card muted">Завантажую завдання…</div> : <MainCard ctx={ctx} />}
        <Week ctx={ctx} />
      </main>
    </>
  );
}
