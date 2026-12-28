// «Прогрес» за макетами Progress / ProgressScrolled / ProgressDesktop / ProgressMedal.
import { useState } from 'preact/hooks';
import { allFeedback, cardLogs, challengeFor, program, readingTasks, tasks, teacherFor, textFor } from '../data.js';
import { local } from '../hooks.js';
import { sentLocal } from '../queue.js';
import { Icon } from '../icons.jsx';
import { stepFor } from '../program.js';
import { GROUPS, challengeProgress, medals, weekEnd, readingForecast, stepProgress, topErrors, weekStreak, weeklyReading, weeklyWriting, writingForecast } from '../progress.js';
import { readResult } from './read.jsx';
import { nDays } from './ui.jsx';
import { levelOf } from '../levels.js';
import { helpOf } from '../data.js';
import { countsForForecast, FORECAST_MIN } from '../progress.js';
import { drillResults } from '../data.js';
const DS = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const MONTHS_S = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const fmtShort = (d) => `${DS[d.getDay()]}, ${d.getDate()} ${MONTHS_S[d.getMonth()]}`;
import { isoDate } from '../schedule.js';

const EXAM = new Date('2027-05-11T00:00:00');
const daysToExam = () => Math.ceil((EXAM - new Date(new Date().toDateString())) / 86400000);
const MONTHS_G = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const dm = (s) => `${s.slice(8, 10)}.${s.slice(5, 7)}`;
const fromText = (s) => `з ${Number(s.slice(8, 10))} ${MONTHS_G[Number(s.slice(5, 7)) - 1]}`;

// Усі власні тексти з відгуками (без пробних) і результати читання.
export function progressData() {
  const fbs = Object.fromEntries(allFeedback().map((f) => [f.id || f.task, f]));
  const texts = tasks()
    .filter((t) => !t.sample && t.kind !== 'diagnostic')
    .map((t) => {
      const tx = textFor(t.id);
      const at = tx?.submitted_at || sentLocal()[t.id] || null;
      return { id: t.id, kind: t.kind, step: t.step, words: tx?.words, input: tx?.input, level: tx?.level ?? levelOf(t), help: helpOf(t.id), optional: !!t.optional, at, body: fbs[t.id]?.transcript || tx?.text || '', fb: fbs[t.id] || null, teacher: teacherFor(t.id), task: t };
    })
    .filter((t) => t.at);
  const reading = readingTasks().map((t) => readResult(t.id)).filter(Boolean);
  const seen = new Set();
  const cardAnswers = [];
  for (const l of cardLogs()) for (const a of l.answers || []) { const k = `${a.id}|${a.at}`; if (!seen.has(k)) { seen.add(k); cardAnswers.push(a); } }
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k?.startsWith('grapho.cardlog.')) for (const a of local(k.slice(7), []) || []) { const kk = `${a.id}|${a.at}`; if (!seen.has(kk)) { seen.add(kk); cardAnswers.push(a); } }
  }
  const today = isoDate(new Date());
  const streak = weekStreak([...texts, ...drillResults().map((r) => ({ at: r.at }))], today);
  const writing = writingForecast(texts.filter((t) => t.fb));
  const read = readingForecast(reading);
  return { texts, reading, cardAnswers, today, streak, writing, read, medals: medals({ texts, reading, cardAnswers, streak, writing }) };
}

const VERDICT = { above: 'вище порогу', edge: 'на межі порогу', below: 'нижче порогу' };

function Forecast({ writing, read, texts, reading }) {
  const hand = texts.filter((t) => t.fb && countsForForecast(t)).length;
  const helped = texts.some((t) => ['translator', 'sample'].includes(t.help) && t.fb?.score?.points != null);
  const teacher = texts.filter((t) => t.teacher?.score != null).sort((a, b) => (b.teacher.at || '').localeCompare(a.teacher.at || ''))[0];
  const note = [
    writing
      ? `Лише самостійні листи від руки (${hand}).`
      : `Прогноз письма зʼявиться після ${FORECAST_MIN} самостійних листів без підказок і допомоги; зараз їх ${hand}.`,
    read ? ` Читання без перекладу: ${reading.length}.` : ' Читання — після перших вправ 31.12.',
    helped ? ' Листи, написані з допомогою, зберігають оцінку, але в прогноз не йдуть.' : '',
    teacher ? ` Викладач: ${teacher.teacher.score}/${teacher.teacher.max} за «${teacher.task.title_uk}».` : '',
  ].join('');
  const col = (title, f, empty) => (
    <div class="pg-fc">
      <div class="pg-fc-t">{title}</div>
      <div class="pg-fc-v">{f ? <>{f.lo}–{f.hi}</> : '—'}<span>/25</span></div>
      <span class={`pg-badge ${f ? f.verdict : 'none'}`}>{f ? VERDICT[f.verdict] : empty}</span>
    </div>
  );
  return (
    <section class="hero pg-hero">
      <div class="pg-hero-top"><b>Прогноз на іспит</b><span>поріг 15/25</span></div>
      <div class="pg-fcs">
        {col('Письмо', writing, `${hand} з ${FORECAST_MIN} робіт`)}
        {col('Читання', read, 'з 31 грудня')}
      </div>
      <p class="pg-note">{note}</p>
    </section>
  );
}

function Weekly({ texts, reading, today }) {
  const [tab, setTab] = useState('w');
  const w = weeklyWriting(texts.filter((t) => t.fb), today);
  const r = weeklyReading(reading, today);
  const pct = w.filter((x) => x.pct != null || x.of25 == null);
  const s4 = w.filter((x) => x.of25 != null);
  const bars = (list, val, max, cls, last) => list.map((x, i) => (
    <div class={`pg-bar ${cls}${last && i === list.length - 1 ? ' last' : ''}`}>
      <span class="v">{val(x) != null ? (cls === 'pct' ? `${val(x)}%` : val(x)) : ''}</span>
      <span class="col"><i style={{ height: `${val(x) != null ? Math.max(3, (val(x) / max) * 100) : 0}%` }} /></span>
      <span class="d">{dm(x.week)}</span>
    </div>
  ));
  const any = tab === 'w' ? w.some((x) => x.pct != null || x.of25 != null) : r.some((x) => x.of25 != null);
  return (
    <section class="pg-card pg-weekly">
      <div class="pg-card-h">
        <h2>По тижнях</h2>
        <div class="seg">
          <button class={tab === 'w' ? 'on' : ''} onClick={() => setTab('w')}>Письмо</button>
          <button class={tab === 'r' ? 'on' : ''} onClick={() => setTab('r')}>Читання</button>
        </div>
      </div>
      {tab === 'w' ? (
        <div class="pg-chart">
          <div class="pg-part">
            <div class="pg-cap">Кроки 1–4 · % від максимуму</div>
            <div class="pg-bars">{bars(pct, (x) => x.pct, 100, 'pct')}</div>
          </div>
          {s4.length > 0 && (
            <div class="pg-part s4">
              <div class="pg-cap acc">З кроку 5 · бал /25</div>
              <div class="pg-bars thr">{bars(s4, (x) => x.of25, 25, 'pts', true)}<em style={{ bottom: `${22 + 150 * 0.6}px` }}><b>поріг 15</b></em></div>
            </div>
          )}
        </div>
      ) : (
        <div class="pg-chart">
          <div class="pg-part">
            <div class="pg-cap">Читання · бал /25</div>
            <div class="pg-bars">{bars(r, (x) => x.of25, 25, 'pts', true)}</div>
          </div>
        </div>
      )}
      <p class="pg-foot">{any ? (tab === 'w' ? 'До кроку 5 — частка правильних слів і речень. З кроку 5 — бал /25.' : 'Частка правильних відповідей, переведена в /25.') : tab === 'w' ? 'Стовпчики з’являться після перших відгуків.' : 'Перші вправи з читання відкриються 31 грудня.'}</p>
    </section>
  );
}

function Program({ texts, today }) {
  const steps = program()?.steps || [];
  const cur = stepFor(steps, today);
  const done = (id) => texts.some((t) => t.id === id && t.fb);
  return (
    <section class="pg-card pg-prog">
      <div class="pg-card-h"><h2>Програма</h2><span class="pill">{nDays(daysToExam())} до іспиту</span></div>
      <ol>
        {steps.map((s) => {
          const past = today > s.until;
          const now = cur?.n === s.n;
          const st = now ? stepProgress(tasks().filter((t) => (t.step ?? 1) === s.n && !t.sample && !t.optional && t.kind !== 'diagnostic'), done) : null;
          return (
            <li class={past ? 'done' : now ? 'now' : 'next'}>
              <span class="n">{past ? <Icon name="check" size={16} width={2.6} /> : s.n}</span>
              <div class="b">
                <div class="t">{s.title_uk}</div>
                {now && st.total > 0 && <div class="pg-step"><span class="track"><i style={{ width: `${Math.round(st.ratio * 100)}%` }} /></span><span>{st.n} з {st.total}</span></div>}
                {!past && !now && <div class="s">{fromText(s.from)}</div>}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const TREND = { better: 'краще', worse: 'гірше', same: 'без змін', new: 'нове' };
function Errors({ texts, today }) {
  const top = topErrors(texts, today);
  return (
    <section class="pg-card pg-errs">
      <div class="pg-card-h"><h2>Найчастіші помилки</h2><span class="muted">6 тижнів</span></div>
      {top.length ? (
        <>
          {top.map((e) => (
            <div class="pg-err">
              <span class="dot" style={{ background: e.color }} />
              <div class="b"><b>{e.title}</b><span>на текст: {String(e.first).replace('.', ',')} → {String(e.last).replace('.', ',')}</span></div>
              <div class="mini">{e.bars.map((v, i) => <i style={{ height: `${v == null ? 8 : Math.max(12, (v / Math.max(...e.bars.filter((x) => x != null), 1)) * 100)}%`, background: i === e.bars.length - 1 ? e.color : e.soft }} />)}</div>
              <span class={`tr ${e.trend}`}>{TREND[e.trend]}</span>
            </div>
          ))}
          <a class="pg-link" href="#/cards">Повторити в картках «З моїх листів» <Icon name="chev" size={16} /></a>
        </>
      ) : <p class="muted pg-empty">Тут будуть групи помилок з ваших відгуків і як вони змінюються щотижня.</p>}
    </section>
  );
}

function Medals({ list }) {
  const [open, setOpen] = useState(null);
  const m = list.find((x) => x.id === open);
  return (
    <section class="pg-card pg-medals">
      <div class="pg-card-h"><h2>Медалі</h2><span class="muted">{list.filter((x) => x.earned).length} з {list.length}</span></div>
      <div class="pg-mgrid">
        {list.map((x) => (
          <button class={`pg-medal${x.earned ? ' on' : ''}${open === x.id ? ' sel' : ''}`} onClick={() => setOpen(open === x.id ? null : x.id)}>
            <span class="ic"><Icon name={x.icon} size={22} /></span>
            <span class="t">{x.title}</span>
          </button>
        ))}
      </div>
      {m && (
        <div class="pg-sheet-wrap" onClick={(e) => e.target === e.currentTarget && setOpen(null)}>
          <div class="pg-sheet" role="dialog" aria-label={m.title}>
            <div class="pg-sheet-h">
              <span class={`ic${m.earned ? ' on' : ''}`}><Icon name={m.icon} size={22} /></span>
              <div><b>{m.title}</b><span>{m.earned ? (m.earned === 'так' ? 'отримано' : `отримано ${dm(m.earned)}`) : 'ще не отримано'}</span></div>
            </div>
            <p>{m.how}</p>
            {!m.earned && (
              <div class="pg-sheet-p">
                <div><span>Зараз</span><b>{m.now}</b></div>
                <span class="track"><i style={{ width: `${Math.round(m.ratio * 100)}%` }} /></span>
              </div>
            )}
            <button class="btn block outline pg-ph" onClick={() => setOpen(null)}>Зрозуміло</button>
          </div>
        </div>
      )}
    </section>
  );
}

export function Progress() {
  const d = progressData();
  const cur = stepFor(program()?.steps, d.today);
  return (
    <>
      <header class="header page opt-head ck-head">
        <div>
          <h1>Прогрес</h1>
          <span class="opt-sub">{fmtShort(new Date())}{cur ? ` · Крок ${cur.n}` : ''}</span>
        </div>
        {d.streak > 0 && <span class="ck-streak pg-streak"><Icon name="flame" size={16} />{d.streak} {d.streak === 1 ? 'тиждень' : d.streak < 5 ? 'тижні' : 'тижнів'}<span class="ck-pc">&nbsp;поспіль</span></span>}
      </header>
      <main class="main pg-main">
        <div class="pg-grid">
          <div class="pg-col">
            <Forecast {...d} />
            <div class="pg-ph-only"><Weekly {...d} /></div>
            <Program {...d} />
          </div>
          <div class="pg-col">
            <div class="pg-pc-only"><Weekly {...d} /></div>
            <Errors {...d} />
            <Medals list={d.medals} />
          </div>
        </div>
      </main>
    </>
  );
}

// Челендж тижня для Головної (макети Desktop, MainLesson). Без файлу від перевірки — щоденні картки, які й так у плані.
export function weekChallenge() {
  try {
    const d = progressData();
    const week = weekEnd(d.today);
    const ch = challengeFor(week) || { kind: 'cards_days', target: 4, title_uk: 'Картки 4 дні цього тижня' };
    const cardDays = d.cardAnswers.map((a) => isoDate(new Date(a.at)));
    return challengeProgress(ch, { texts: d.texts, cardDays, week });
  } catch {
    return null;
  }
}

// Нова медаль для Головної (макет MainMedal): перша отримана, яку ще не закривали.
export function newMedal() {
  const seen = local('medals.seen', []);
  try {
    return progressData().medals.find((m) => m.earned && !seen.includes(m.id)) || null;
  } catch {
    return null;
  }
}
export const _GROUPS = GROUPS;
