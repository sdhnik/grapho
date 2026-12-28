import { useState } from 'preact/hooks';
import { SyncNote, fmtDay, fmtLong, fmtTime, nDays, nWords, taskTitle } from './ui.jsx';
import { Icon, Logo } from '../icons.jsx';
import { local, useStore } from '../hooks.js';
import { dailyToday, statusCtx } from '../ctx.js';
import { drillResults, drills } from '../data.js';
import { drillItems } from '../daily.js';
import { isDictation } from '../dictation.js';
import { levelOf, levelTag, LEVELS } from '../levels.js';
import { takeEasy } from './drill.jsx';
import { blankHref, canPrint, homeCard, opensText, sentAt, taskState } from '../status.js';
import { greeting, hhmm, isLessonDay, isWritingDay, isoDate, nextCheck, weekOf, schedule } from '../schedule.js';
import { data, feedbackFor, program, teacherFor } from '../data.js';
import { stepFor } from '../program.js';
import { fixItems } from '../fixcheck.js';
import { deckState } from './cards.jsx';
import { nextReading } from './read.jsx';
import { isTyped } from './type.jsx';
import { newMedal, weekChallenge } from './progress.jsx';
import { setLocal } from '../hooks.js';


const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
const EXAM = new Date(2027, 4, 11);
const daysToExam = () => Math.ceil((EXAM - new Date(new Date().toDateString())) / 86400000);

const currentStep = () => stepFor(program()?.steps, isoDate(new Date()));

const DAYN = { 1: 'Пн', 2: 'Вт', 3: 'Ср', 4: 'Чт', 5: 'Пт', 6: 'Сб', 0: 'Нд' };
// Розклад тижня для картки «Цей тиждень» на ПК
function WeekPlan() {
  const s = schedule();
  const today = new Date().getDay();
  const lessons = s.lessons.map((d) => DAYN[d]).join(', ');
  const short = drills().some((t) => !t.easy);
  const at = program()?.daily?.remind_at || '12:00';
  const rows = [[lessons, short ? `урок · вправа о ${at}` : 'урок · картки', s.lessons.includes(today)]];
  const order = (d) => (+d + 6) % 7;
  for (const d of Object.keys(s.writing).sort((a, b) => order(a) - order(b))) rows.push([`${DAYN[d]}, ${s.writing[d]}`, 'текст від руки', +d === today]);
  const rest = [1, 2, 3, 4, 5, 6, 0].filter((d) => !s.lessons.includes(d) && !(d in s.writing));
  if (rest.length) rows.push([rest.map((d) => DAYN[d]).join(', '), short ? `короткий текст о ${at}` : 'картки', rest.includes(today)]);
  return (
    <div class="week-plan">
      {rows.map(([k, v, cur]) => (
        <div class={cur ? 'cur' : ''}><span>{k}</span><span>{v}</span></div>
      ))}
    </div>
  );
}

function Week({ ctx }) {
  const now = new Date();
  const today = isoDate(now);
  const s = schedule();
  const start = program()?.start || '2026-12-21';
  const sentDays = new Set(ctx.tasks.map((t) => sentAt(t.id, ctx)).filter(Boolean).map((iso) => isoDate(new Date(iso))));
  const drillDays = new Set([...drillResults().map((r) => r.date), ...(dailyToday(now).result ? [today] : [])]);
  const shortDays = new Set([...drills().filter((t) => !t.easy), ...ctx.tasks.filter((t) => t.daily)].map((t) => t.date));
  const cardDays = new Set(deckState().answers.map((a) => isoDate(new Date(a.at))));
  return (
    <>
      <div class="week" role="list" aria-label="Цей тиждень">
        {weekOf(now).map((d, i) => {
          const iso = isoDate(d);
          const writing = isWritingDay(d, s);
          const lesson = isLessonDay(d, s);
          const short = shortDays.has(iso);
          const done = sentDays.has(iso) || drillDays.has(iso) || (!writing && !short && cardDays.has(iso));
          const missed = writing && !done && iso < today && iso >= start;
          const isToday = iso === today;
          const tip = done ? (drillDays.has(iso) ? 'Вправу зроблено' : sentDays.has(iso) ? 'Текст написано' : 'Картки пройдено') : missed ? 'Пропущено, тема переходить далі' : writing ? `Текст о ${s.writing[d.getDay()]}` : lesson ? `Урок з викладачем${short ? ' і коротка вправа' : ''}` : short ? 'Короткий текст' : 'Картки';
          const cls = done ? 'done' : missed ? 'missed' : isToday ? 'today' : writing && iso > today ? 'planned' : '';
          return (
            <div role="listitem" class={`day ${cls}`} title={tip} aria-label={`${WD[i]} ${d.getDate()}: ${tip}`}>
              <span class="wd">{WD[i]}</span>
              <span class="n">{d.getDate()}</span>
              <Icon size={14} width={2.4} name={done ? 'check' : missed ? 'cross' : writing ? 'pen' : lesson ? 'lesson' : short ? 'pen' : 'cards'} />
            </div>
          );
        })}
      </div>
      <div class="legend-week">
        <span><Icon size={13} width={2.4} name="lesson" />урок</span>
        <span><Icon size={13} width={2.4} name="cards" />картки</span>
        <span><Icon size={13} width={2.4} name="pen" />текст</span>
        <span><Icon size={13} width={2.4} name="check" />готово</span>
      </div>
      <WeekPlan />
    </>
  );
}

// «Продовжити»: останній відгук, до якого варто повернутися
function Continue({ ctx }) {
  const hero = homeCard(ctx, new Date());
  const withFb = ctx.tasks.filter((t) => feedbackFor(t.id) && !(hero.kind === 'feedback' && hero.task.id === t.id)).map((t) => ({ t, fb: feedbackFor(t.id) }));
  if (!withFb.length) return null;
  const { t, fb } = withFb.sort((a, b) => (a.fb.checked_at || '').localeCompare(b.fb.checked_at || '')).at(-1);
  const sc = fb.score?.percent !== undefined ? [`${fb.score.percent}`, '%'] : fb.score?.points !== undefined ? [`${fb.score.points}`, `/${fb.score.max}`] : null;
  // Бал великим праворуч (рішення користувача 22.12), у підрядку лише прогрес виправлень
  const items = fixItems(fb);
  const done = Object.values(local(`fix.${t.id}`, { done: {} }).done || {}).filter(Boolean).length;
  const line = items.length ? `пройдено ${Math.min(done, items.length)} з ${items.length}` : null;
  return (
    <div class="cont-card">
      <div class="cont-k">Відгук{fb.checked_at ? ` · ${fmtDay(fb.checked_at)}` : ''}</div>
      <div class="cont-row">
        <div style={{ flex: '1', minWidth: '0' }}>
          <div class="cont-t">{taskTitle(t)}</div>
          {line && <div class="muted">{line}</div>}
          {teacherFor(t.id) && <span class="tchip"><Icon name="check" size={14} width={2.6} />оцінено викладачем: {teacherFor(t.id).score}/{teacherFor(t.id).max}</span>}
        </div>
        {sc && <div class="cont-score">{sc[0]}<small>{sc[1]}</small></div>}
      </div>
      <a class="btn dark" href={`#/feedback/${t.id}`}>Відкрити відгук</a>
    </div>
  );
}

const tags = (t) => [t.kind === 'diagnostic' ? 'перевірка почерку' : t.optional ? 'додатково' : `крок ${t.step ?? 1}`, isTyped(t) ? 'клавіатура' : 'від руки', levelTag(t), t.words ? nWords(t.words) : null, t.minutes ? `${t.minutes} хв` : null].filter(Boolean).join(' · ');

const tagList = (t) => [t.kind === 'diagnostic' ? 'перевірка почерку' : t.optional ? 'додатково' : `крок ${t.step ?? 1}`, isTyped(t) ? 'клавіатура' : 'від руки', levelTag(t), t.words ? nWords(t.words) : null, t.minutes ? `${t.minutes} хв` : null].filter(Boolean);

// Рівень завдання словами: скільки опори дано (С0–С5)
const levelLine = (t) => { const n = levelOf(t); return n == null ? null : `${levelTag(t)} · ${LEVELS[n].short}`; };

// «Сьогодні легко»: замість завдання дня три фрази з пам'яті, до двох разів на тиждень
function EasyButton() {
  if (!dailyToday().canEasy) return null;
  return <button class="btn outline easy-btn" onClick={takeEasy}>Сьогодні легко · 5 хв</button>;
}

function DrillHero({ task, exam }) {
  const d = dailyToday();
  const n = drillItems(task, d.easy || task.easy).length;
  return (
    <div class="hero">
      <div class="when">{d.easy ? 'Легкий день' : 'Коротка вправа на сьогодні'} · {exam}</div>
      <h2>{taskTitle(task)}</h2>
      <div class="tags">{[`крок ${task.step ?? 1}`, levelLine(task), `${d.easy ? 5 : task.minutes} хв`].filter(Boolean).join(' · ')}</div>
      <div class="hero-chips">{[`крок ${task.step ?? 1}`, levelLine(task), `${n} завдань`, `${d.easy ? 5 : task.minutes} хв`].filter(Boolean).map((x) => <span>{x}</span>)}</div>
      <div class="hero-actions">
        <a class="btn" href={`#/drill/${task.id}`}>Почати</a>
        <EasyButton />
      </div>
    </div>
  );
}

function TaskHero({ task, when, primary = true, locked = false }) {
  const today = task.date === isoDate(new Date());
  return (
    <div class="hero">
      <div class="when">{when}</div>
      <h2>{taskTitle(task)}</h2>
      <div class="tags">{tags(task)}</div>
      <div class="hero-chips">{tagList(task).map((x) => <span>{x}</span>)}</div>
      {locked ? (
        <div class="hero-actions">
          <div class="locked-note"><Icon name="clock" size={18} />{opensText(task)}</div>
          {canPrint(task) && <a class="btn outline" href={blankHref(task)}><Icon name="print" size={18} />Друк бланку</a>}
        </div>
      ) : (
      <div class="hero-actions">
      <a class={`btn${primary ? '' : ' secondary'}`} href={`#/write/${task.id}`}>{primary ? 'Почати' : 'Відкрити'}</a>
      {!isDictation(task) && <div class="row2">
        <a class="btn outline" href={task.source_text ? `#/blank?code=${encodeURIComponent(task.code || task.id)}` : '#/blank'}><Icon name="print" size={18} />Бланк</a>
        <a class="btn outline" href={`#/write/${task.id}`}><Icon name="camera" size={18} />Фото рукопису</a>
      </div>}
      {today && <EasyButton />}
      </div>
      )}
    </div>
  );
}

function MainCard({ ctx }) {
  const now = new Date();
  const c = homeCard(ctx, now);
  const exam = `${nDays(daysToExam())} до іспиту`;
  if (c.kind === 'feedback') {
    const fb = feedbackFor(c.task.id);
    const sc = fb?.score?.percent !== undefined ? `${fb.score.percent}%` : fb?.score?.points !== undefined ? `${fb.score.points}/${fb.score.max}` : '';
    return (
      <div class="hero">
        <div class="when">Відгук готовий{fb?.checked_at ? ` · ${fmtDay(fb.checked_at)}, ${fmtTime(fb.checked_at)}` : ''}</div>
        <h2>{taskTitle(c.task)}</h2>
        {sc && <div class="tags">{sc}</div>}
        {sc && <div class="hero-chips"><span>{sc}</span></div>}
        <div class="hero-actions"><a class="btn" href={`#/feedback/${c.task.id}`}>Відкрити відгук</a></div>
      </div>
    );
  }
  if (c.kind === 'diagnostic') return <TaskHero task={c.task} when={`Перед стартом · ${exam}`} />;
  if (c.kind === 'drill')
    return (
      <>
        {c.waiting && <Waiting ctx={ctx} task={c.waiting} />}
        <DrillHero task={c.task} exam={exam} />
      </>
    );
  if (c.kind === 'task') {
    const isToday = c.task.date === isoDate(now);
    const writing = isWritingDay(now) || isToday;
    const s = schedule();
    const when = writing
      ? `Сьогодні${s.writing[now.getDay()] ? ` о ${s.writing[now.getDay()]}` : ''} · ${exam}`
      : isLessonDay(now)
        ? `Сьогодні урок з викладачем · завдання на найближчий день письма`
        : `Наступне завдання · ${exam}`;
    return (
      <>
        {c.waiting && <Waiting ctx={ctx} task={c.waiting} />}
        <TaskHero task={c.task} when={c.locked ? `Наступне завдання · ${exam}` : when} primary={writing} locked={c.locked} />
      </>
    );
  }
  if (c.kind === 'waiting' || c.kind === 'delayed') return <Waiting ctx={ctx} task={c.task} hero />;
  const last = Object.values(data().files).map((f) => f.data?.checked_at).filter(Boolean).sort().at(-1);
  return (
    <div class="hero">
      <div class="when">{exam}</div>
      <h2>Нових завдань немає</h2>
      <p>Нові завдання з’являться після наступної перевірки{last ? `; остання була ${fmtDay(last)} о ${fmtTime(last)}` : ''}.</p>
    </div>
  );
}

function Waiting({ ctx, task, hero }) {
  const at = sentAt(task.id, ctx);
  const st = taskState(task.id, ctx);
  const delayed = homeCard({ ...ctx, tasks: [task] }).kind === 'delayed';
  const text =
    st === 'queued'
      ? 'Чекає інтернету, надішлю сам.'
      : delayed
        ? 'Перевірка затримується. Відгук прийде на одній з наступних перевірок, нічого робити не треба.'
        : `Відгук приблизно о ${hhmm(nextCheck(at ? new Date(at) : new Date()))}.`;
  if (hero)
    return (
      <div class="hero">
        <div class="when">{delayed ? 'Перевірка затримується' : `Надіслано${at ? ` о ${fmtTime(at)}` : ''}`}</div>
        <h2>{taskTitle(task)}</h2>
        <p>{text}</p>
      </div>
    );
  return (
    <div class="notice">
      <div style={{ flex: 1 }}>
        <div class="k">{delayed ? 'Затримка' : 'На перевірці'}</div>
        <div class="t">{taskTitle(task)}</div>
        <div class="muted">{text}</div>
      </div>
      <Icon name="clock" />
    </div>
  );
}

// «Практика на сьогодні»: картки й читання (макет Desktop; на телефоні — дві плитки, макет Main)
function TodayPractice() {
  const { session, minutes } = deckState();
  const rd = nextReading();
  const n = session.all.length;
  const qn = rd ? (rd.items || []).length : 0;
  return (
    <div class="today-card">
      <div class="sec-label">Практика на сьогодні</div>
      <div class="today-rows">
        <a class="today-row" href={n ? '#/cardrun' : '#/cards'}>
          <Icon name="cards" size={20} />
          <b>Картки</b>
          <span>{n ? `${n} · ${minutes} хв` : 'усе пройдено'}</span>
        </a>
        <a class="today-row" href={rd ? `#/read/${rd.id}` : '#/practice'}>
          <Icon name="book" size={20} />
          <b>Читання</b>
          <span>{rd ? `${qn} · ${rd.minutes || 5} хв` : 'немає на сьогодні'}</span>
        </a>
      </div>
    </div>
  );
}

// Челендж тижня (макети Desktop і MainLesson).
function Challenge() {
  const c = weekChallenge();
  if (!c) return null;
  return (
    <a class="chal-card" href="#/progress">
      <span class="ic"><Icon name="medal" size={20} /></span>
      <div class="b">
        <span class="k">Челендж тижня</span>
        <b lang="el">{c.title}</b>
        <span class="track"><i style={{ width: `${Math.round(c.ratio * 100)}%` }} /></span>
        <span class="s"><Icon name="medal" size={15} />{c.done} з {c.target}{c.medal ? ` · наступна медаль «${c.medal}»` : ''}</span>
      </div>
      <span class="n">{c.done}/{c.target}</span>
    </a>
  );
}

// Нова медаль (макет MainMedal): картка зверху, хрестик ховає її назавжди.
function MedalCard() {
  const [, force] = useState(0);
  const m = newMedal();
  if (!m) return null;
  const close = () => { setLocal('medals.seen', [...local('medals.seen', []), m.id]); force((x) => x + 1); };
  return (
    <a class="medal-card" href="#/progress">
      <span class="ic"><Icon name={m.icon} size={22} /></span>
      <div class="b"><span class="k">Нова медаль</span><b>{m.title}</b><span class="s">{m.how.split('.')[0]}</span></div>
      <button class="x" aria-label="Сховати" onClick={(e) => { e.preventDefault(); close(); }}><Icon name="cross" size={18} /></button>
    </a>
  );
}

export function Home() {
  useStore();
  const ctx = statusCtx();
  const loading = !data().at && !ctx.tasks.length;
  const step = currentStep();
  const now = new Date();
  return (
    <main class="main home">
      <div class="home-top">
        <Logo size={44} />
        <div class="titles">
          <div class="hello" lang="el">{greeting()}!</div>
          <div class="date">{fmtLong(now)}{step ? ` · Крок ${step.n}` : ''}</div>
        </div>
        <span class="top-chip">{nDays(daysToExam())} до іспиту</span>
      </div>
      <SyncNote />
      <MedalCard />
      <div class="home-grid">
        <div class="home-hero">{loading ? <div class="card muted">Завантажую завдання…</div> : <MainCard ctx={ctx} />}</div>
        <div class="week-card">
          <div class="sec-label">Цей тиждень</div>
          <Week ctx={ctx} />
        </div>
      </div>
      <div class="home-bottom"><Continue ctx={ctx} /><TodayPractice /><Challenge /></div>
    </main>
  );
}
