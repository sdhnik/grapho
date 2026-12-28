// Симуляція іспиту за макетами SimHub(+Desktop), SimulationDesktop, SimWriteTimer(+Desktop), SimResume, SimTimeUp(+Desktop),
// SimRead(+Desktop), SimResult(+Desktop). Як на іспиті: без перекладу й підказок, письмо тільки від руки, паузи немає.
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../icons.jsx';
import { local, navReplace, setLocal, useStore } from '../hooks.js';
import { feedbackFor, readingTask, simById, simResults, sims, taskById, teacherFor } from '../data.js';
import { enqueue } from '../queue.js';
import { compress } from '../photo.js';
import { BUILD, DEVICE } from '../gh.js';
import { putOut } from '../outbox.js';
import { RTYPES, scoreReading, scored } from '../reading.js';
import { isoDate } from '../schedule.js';
import { READ_SEC, WRITE_SEC, mmss, readingTotal, remaining, verdict15, writingTotal } from '../sim.js';
import { ChoiceItems, GapsBank, Instruction, MatchItems, TextCards, TfItems, useWide } from './read.jsx';
import { goBack } from '../hooks.js';

const DS = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const MS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const dayText = (iso) => { const d = new Date(`${iso}T12:00:00`); return `${DS[d.getDay()]}, ${d.getDate()} ${MS[d.getMonth()]}`; };
const hm = (at) => new Date(at).toTimeString().slice(0, 5);
const today = () => isoDate(new Date());
const stateKey = (id) => `sim.${id}`;
const simState = (id) => local(stateKey(id), {}) || {};
const saveState = (id, patch) => setLocal(stateKey(id), { ...simState(id), ...patch });
const readRes = (id) => local(`simread.${id}`, null) || simResults(id).filter((r) => r.kind === 'reading').sort((a, b) => (b.at || '').localeCompare(a.at || ''))[0] || null;
const wrote = (id) => !!(simState(id).sentA && simState(id).sentB) || (!!feedbackFor(`${id}-A`) && !!feedbackFor(`${id}-B`));

function Head({ title, sub, back = '#/practice', right }) {
  return (
    <header class="header sim-head">
      <a class="icon-btn" href={back} aria-label="Назад" onClick={(e) => { e.preventDefault(); goBack(back); }}><Icon name="back" /></a>
      <div class="titles"><h1>{title}</h1>{sub && <div class="meta">{sub}</div>}</div>
      {right}
    </header>
  );
}

// Таймер, що тікає щосекунди.
function useTick(on) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => set((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [on]);
}
// Екран не гасне під час відліку.
function useWakeLock(on) {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return;
    let lock = null;
    navigator.wakeLock.request('screen').then((l) => (lock = l)).catch(() => {});
    return () => lock?.release?.();
  }, [on]);
}
function beep() {
  try {
    navigator.vibrate?.([300, 150, 300]);
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    o.frequency.value = 880;
    o.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.6);
  } catch {}
}

// Поточна симуляція: найближча відкрита без результату, інакше наступна за датою.
export function currentSim() {
  const list = sims();
  const t = today();
  return list.find((s) => s.date <= t && !(readRes(s.id) && wrote(s.id))) || list.find((s) => s.date > t) || null;
}

// ---- вибір ----
export function SimHub() {
  useStore();
  const s = currentSim();
  const t = today();
  const locked = s && s.date > t;
  const past = sims().filter((x) => x.id !== s?.id && (readRes(x.id) || feedbackFor(`${x.id}-A`)));
  const last = past[past.length - 1];
  const lastR = last && readRes(last.id) ? readingTotal(readRes(last.id).parts || []).score : null;
  const lastW = last ? writingTotal(feedbackFor(`${last.id}-A`), feedbackFor(`${last.id}-B`), teacherFor(`${last.id}-A`), teacherFor(`${last.id}-B`))?.total : null;
  const sub = s ? `${locked ? 'відкриється ' : ''}${dayText(s.date)}` : 'у розкладі з 14 березня';
  const blanks = s ? `#/blank?codes=${encodeURIComponent(`${s.id}-A,${s.id}-B`)}` : '#/blank';
  const card = (kind, title, mins, text, lastText, dark) => (
    <section class={`sim-card${dark ? ' dark' : ''}`}>
      <div class="sim-card-h">
        <h2>{title}</h2>
        {dark && <span class="chip acc">як на іспиті</span>}
        <span class="chip">{mins} хв</span>
      </div>
      <p>{text}</p>
      <p class="last">Минулого разу: {lastText}</p>
      <div class="sim-btns">
        {kind !== 'read' && <a class={`btn ${dark ? 'ghost-d' : 'outline'}`} href={blanks}><Icon name="print" size={18} />Бланки</a>}
        <a class={`btn ${dark ? 'primary' : 'outline'}${!s || locked ? ' disabled' : ''}`} aria-disabled={!s || locked} href={!s || locked ? undefined : kind === 'write' ? `#/simw/${s.id}` : `#/simr/${s.id}${kind === 'full' ? '?full=1' : ''}`}>Почати</a>
      </div>
    </section>
  );
  return (
    <>
      <Head title="Симуляція іспиту" sub={sub} />
      <main class="main sim-main">
        {!s && <div class="card"><p class="sub">Перша симуляція з'явиться за програмою: контрольна робота 14 березня, спільна з Volta — 11 квітня.</p></div>}
        <div class="sim-hub">
          {card('full', 'Повна', 75, 'Читання 30 хв, потім письмо 45 хв', last ? `читання ${lastR ?? '—'}, письмо ${lastW ?? '—'}` : '—', true)}
          {card('write', 'Письмо', 45, '2 листи від руки на бланках', lastW != null ? `${lastW} з 25` : '—')}
          {card('read', 'Читання', 30, 'Усі 4 частини, без перекладу', lastR != null ? `${lastR} з 25` : '—')}
        </div>
        <div class="sim-rules">
          <div class="k">Як на іспиті</div>
          <p>Без перекладу, підказок і паузи.</p>
          <p>Письмо тільки від руки, бланки треба роздрукувати заздалегідь.</p>
          <p>Читання перевіряється одразу, письмо — на найближчій перевірці.</p>
        </div>
      </main>
    </>
  );
}

// ---- письмо ----
export function SimWrite({ id }) {
  useStore();
  const sim = simById(id);
  const A = taskById(`${id}-A`), B = taskById(`${id}-B`);
  const st = simState(id);
  const running = !!st.writeStart && !st.writeEnd;
  const left = st.writeStart ? remaining(st.writeStart, WRITE_SEC) : WRITE_SEC;
  useTick(running);
  useWakeLock(running);
  const [, rerender] = useState(0);
  const [resume, setResume] = useState(() => running && st.leftAt);
  const warned = useRef(!!st.warned);

  useEffect(() => {
    if (!running) return;
    const away = () => document.visibilityState === 'hidden' && saveState(id, { leftAt: new Date().toISOString() });
    document.addEventListener('visibilitychange', away);
    return () => document.removeEventListener('visibilitychange', away);
  }, [running]);
  useEffect(() => {
    if (!running) return;
    if (left <= 300 && !warned.current) { warned.current = true; saveState(id, { warned: true }); beep(); }
    if (left === 0) { beep(); saveState(id, { writeEnd: new Date().toISOString() }); rerender((x) => x + 1); }
  });

  if (!sim || !A || !B) return (<><Head title="Симуляція · Письмо" /><main class="main"><div class="card"><p class="sub">Симуляцію ще не завантажено.</p></div></main></>);
  const sub = dayText(sim.date);
  const start = () => { saveState(id, { writeStart: new Date().toISOString(), writeEnd: null, leftAt: null, warned: false }); warned.current = false; rerender((x) => x + 1); };
  const finish = () => { if (confirm('Завершити письмо раніше? Час далі не піде.')) { saveState(id, { writeEnd: new Date().toISOString() }); rerender((x) => x + 1); } };
  const taskBox = (t, part, max) => (
    <section class="sim-task">
      <div class="sim-task-h"><span class="k">Завдання {part}</span>{t.register && <span class="chip w">{t.register}</span>}<span class="chip d">{max} балів</span></div>
      {running || st.writeEnd ? <p lang="el">{t.prompt_el}</p> : <><h3>Тема відкриється з відліком</h3><p class="muted">{t.hint_uk || (part === 'А' ? '80–100 слів · лист або опис для знайомої людини' : '80–100 слів · лист установі, оголошення або запрошення')}</p></>}
    </section>
  );

  if (st.writeEnd) return <SimTimeUp id={id} sim={sim} st={st} onSent={() => rerender((x) => x + 1)} />;

  if (resume) {
    return (
      <>
        <Head title="Симуляція · Письмо" sub={`${sub} · триває`} />
        <main class="main sim-main">
          <section class="hero sim-resume">
            <b>Симуляцію не завершено</b>
            <span class="muted-d">Відлік не зупинявся, поки тебе не було</span>
            <div class="sim-big">{mmss(left)}<span>залишилось з 45:00</span></div>
            <p>Вихід о {hm(st.leftAt)}, повернення о {hm(Date.now())}. На іспиті паузи немає, тому й тут час іде далі.</p>
          </section>
          {taskBox(A, 'А', 12)}{taskBox(B, 'Б', 13)}
          <div class="sim-foot col">
            <button class="btn block" onClick={() => { saveState(id, { leftAt: null }); setResume(false); }}>Продовжити писати</button>
            <button class="btn block outline" onClick={() => { saveState(id, { writeEnd: new Date().toISOString() }); rerender((x) => x + 1); }}>Завершити й сфотографувати бланки</button>
          </div>
        </main>
      </>
    );
  }

  const blanks = `#/blank?codes=${encodeURIComponent(`${id}-A,${id}-B`)}`;
  return (
    <>
      <Head title="Симуляція · Письмо" sub={running ? `${sub} · пауза недоступна` : sub} />
      <main class="main sim-main">
        <div class="sim-write">
          <div class="sim-side">
            <section class="hero sim-timer">
              <div class="sim-big">{mmss(left)}{running && <span>залишилось</span>}</div>
              {running ? (
                <>
                  <span class="track"><i style={{ width: `${(left / WRITE_SEC) * 100}%` }} /></span>
                  <p>Пиши на бланках А і Б. Екран не гасне. На 5 хвилинах буде сигнал.</p>
                </>
              ) : (
                <>
                  <p class="muted-d">на обидва завдання · оцінка з 25 · поріг ≈ 15</p>
                  <ul class="sim-check">
                    <li><Icon name="check" size={16} />Тільки від руки на бланку, як на іспиті</li>
                    <li><Icon name="check" size={16} />Без підказок і перекладу</li>
                    <li><Icon name="check" size={16} />Не підписуйся справжнім іменем</li>
                    <li><Icon name="check" size={16} />Після 45 хвилин сфотографуй обидва бланки</li>
                  </ul>
                  <a class="btn block ghost-d" href={blanks}><Icon name="print" size={18} />Роздрукувати бланки</a>
                  <button class="btn block primary" onClick={start}><Icon name="clock" size={18} />Почати відлік</button>
                </>
              )}
            </section>
          </div>
          <div class="sim-tasks">
            {taskBox(A, 'А', 12)}{taskBox(B, 'Б', 13)}
            {!running && <p class="muted sim-note">Як на іспиті: тему не видно заздалегідь. Роздрукуй порожні бланки, а завдання з'являться на екрані разом із відліком.</p>}
          </div>
        </div>
        {running && <div class="sim-foot"><button class="btn block outline" onClick={finish}>Завершити раніше</button></div>}
      </main>
    </>
  );
}

function SimTimeUp({ id, sim, st, onSent }) {
  const [pages, setPages] = useState({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const input = useRef(null);
  const sent = (p) => st[`sent${p}`] || !!feedbackFor(`${id}-${p}`);
  const next = ['A', 'B'].find((p) => !sent(p) && !pages[p]) || null;
  const pick = useRef('A');
  const add = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const blob = await compress(f);
    setPages((x) => ({ ...x, [pick.current]: { blob, url: URL.createObjectURL(blob) } }));
  };
  const open = (p) => { pick.current = p; input.current?.click(); };
  const send = async () => {
    setBusy(true); setErr(null);
    try {
      for (const p of ['A', 'B']) {
        if (!pages[p] || sent(p)) continue;
        const tid = `${id}-${p}`;
        await enqueue({ id: tid, message: `Симуляція: ${tid}`, pages: [pages[p].blob], text: { id: tid, task: tid, sim: id, input: 'photo', pages: ['page-1.jpg'], started_at: st.writeStart, submitted_at: new Date().toISOString(), seconds: Math.round((new Date(st.writeEnd) - new Date(st.writeStart)) / 1000), device: DEVICE, app: BUILD } });
        saveState(id, { [`sent${p}`]: new Date().toISOString() });
      }
      onSent();
    } catch (e) { setErr(e.message || String(e)); }
    setBusy(false);
  };
  const done = sent('A') && sent('B');
  const row = (p) => {
    const ok = sent(p) || pages[p];
    return (
      <button class={`sim-photo${ok ? ' ok' : next === p ? ' next' : ''}`} onClick={() => !sent(p) && open(p)}>
        {pages[p] ? <img src={pages[p].url} alt="" /> : <span class="ph"><Icon name="camera" size={20} /></span>}
        <div class="b"><b>Бланк {p === 'A' ? 'А' : 'Б'}</b><span>{sent(p) ? 'надіслано' : pages[p] ? `сфотографовано · завдання ${p === 'A' ? 'А' : 'Б'}` : next === p ? 'наступний' : 'чекає'}</span></div>
        {ok && <Icon name="check" size={20} />}
      </button>
    );
  };
  return (
    <>
      <Head title="Симуляція · Письмо" sub={`${dayText(sim.date)} · завершено`} />
      <main class="main sim-main">
        <section class="hero sim-up"><span class="bell"><Icon name="bell" size={22} /></span><div><b>Час вийшов</b><span>{mmss(Math.min(WRITE_SEC, Math.round((new Date(st.writeEnd) - new Date(st.writeStart)) / 1000)))} · відклади ручку</span></div></section>
        <h2 class="sim-h2">Сфотографуй обидва бланки</h2>
        <div class="sim-photos">{row('A')}{row('B')}</div>
        <p class="sim-info"><Icon name="clock" size={16} />Бал і відгук прийдуть після найближчої перевірки, зазвичай протягом години.</p>
        <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={add} />
        {err && <p class="err">{err}</p>}
        <div class="sim-foot">
          {done ? <a class="btn block" href={`#/simres/${id}`}>До результату</a>
            : next ? <button class="btn block" onClick={() => open(next)}><Icon name="camera" size={18} />Фото бланка {next === 'A' ? 'А' : 'Б'}</button>
            : <button class="btn block" disabled={busy} onClick={send}>Надіслати на перевірку</button>}
        </div>
      </main>
    </>
  );
}

// ---- читання ----
export function SimRead({ id, q }) {
  useStore();
  const desk = useWide();
  const sim = simById(id);
  const full = q?.get?.('full') === '1';
  const parts = (sim?.reading || []).map((rid) => readingTask(rid)).filter(Boolean);
  const st = simState(id);
  const [cur, setCur] = useState(0);
  const [answers, setAnswers] = useState(() => local(`simans.${id}`, null) || parts.map(() => ({})));
  const [gap, setGap] = useState(null);
  const [tab, setTab] = useState('text');
  const [, rerender] = useState(0);
  const startedAt = st.readStart;
  const left = startedAt ? remaining(startedAt, READ_SEC) : READ_SEC;
  useTick(!!startedAt);
  useEffect(() => { setLocal(`simans.${id}`, answers); }, [answers]);
  useEffect(() => { if (startedAt && left === 0) submit(); });
  if (!sim || parts.length < 4) return (<><Head title="Симуляція · Читання" /><main class="main"><div class="card"><p class="sub">Симуляцію ще не завантажено.</p></div></main></>);
  if (!startedAt) {
    return (
      <>
        <Head title="Симуляція · Читання" sub={dayText(sim.date)} back="#/sim" />
        <main class="main sim-main">
          <section class="hero sim-timer">
            <div class="sim-big">30:00</div>
            <p class="muted-d">4 частини · оцінка з 25 · поріг 15{full ? ' · потім письмо 45 хв' : ''}</p>
            <ul class="sim-check">
              <li><Icon name="check" size={16} />Переклад вимкнено</li>
              <li><Icon name="check" size={16} />Між частинами можна переходити в будь-якому порядку</li>
              <li><Icon name="check" size={16} />Коли час вийде, відповіді здадуться самі</li>
            </ul>
            <button class="btn block primary" onClick={() => { saveState(id, { readStart: new Date().toISOString(), full }); setCur(0); rerender((x) => x + 1); }}><Icon name="clock" size={18} />Почати відлік</button>
          </section>
        </main>
      </>
    );
  }
  const task = parts[cur];
  const a = answers[cur] || {};
  const total = scored(task).length;
  const count = (x, t) => Object.values(x || {}).filter((v) => v !== undefined && v !== null && v !== '').length;
  const all = parts.reduce((s, t, i) => s + count(answers[i], t), 0);
  const allTotal = parts.reduce((s, t) => s + scored(t).length, 0);
  const set = (i, v) => {
    const n = answers.map((x) => ({ ...x }));
    if (v === undefined) delete n[cur][i]; else n[cur][i] = v;
    setAnswers(n);
    if (task.rtype === 'gaps' && v !== undefined) setGap(Array.from({ length: total }, (_, k) => k).find((k) => k > i && n[cur][k] === undefined) ?? null);
  };
  function submit() {
    if (simState(id).readEnd) return;
    const per = parts.map((t, i) => ({ id: t.id, rtype: t.rtype, ...scoreReading(t, answers[i] || {}), per: scoreReading(t, answers[i] || {}).per.map((x, k) => ({ ...x, excluded: !!scored(t)[k]?.excluded })) }));
    const res = { id, kind: 'reading', parts: per.map(({ id: pid, rtype, correct, total: tt, wrong, missed, per: pp }) => ({ id: pid, rtype, correct, total: tt, wrong, missed, per: pp })), seconds: Math.round((Date.now() - new Date(startedAt).getTime()) / 1000), device: DEVICE, at: new Date().toISOString() };
    res.score = readingTotal(res.parts).score;
    setLocal(`simread.${id}`, res);
    saveState(id, { readEnd: res.at });
    putOut(`sims/results/${id}-reading-${DEVICE}.json`, res, `Симуляція ${id}: читання ${res.score}/25`);
    navReplace(simState(id).full ? `#/simw/${id}` : `#/simres/${id}`);
  }
  const trySubmit = () => { if (all < allTotal && !confirm(`Без відповіді ${allTotal - all} з ${allTotal}. Здати?`)) return; submit(); };
  const noop = () => {};
  const questions = (
    <div class="rd-qpanel">
      <Instruction task={task} tr={false} setTr={noop} noTr />
      {task.rtype === 'tf' && <TfItems task={task} answers={a} set={set} tr={false} />}
      {task.rtype === 'choice' && <ChoiceItems task={task} answers={a} set={set} tr={false} sel={null} onTap={noop} />}
      {task.rtype === 'match' && <MatchItems task={task} answers={a} set={set} desk={desk} />}
    </div>
  );
  const gapEl = (n) => {
    const ex = task.items[0]?.example ? 0 : null;
    if (n === 0 && ex === 0) return <span class="rd-gap ex"><sup>0</sup>{task.items[0].a}</span>;
    const i = n - 1;
    return <button class={`rd-gap${a[i] ? ' filled' : ''}${gap === i ? ' cur' : ''}`} onClick={(e) => { e.stopPropagation(); setGap(i); }}><sup>{n}</sup>{a[i] || '\u00a0'}</button>;
  };
  let body;
  if (task.rtype === 'gaps') body = <div class="rd-gaps-layout"><div><Instruction task={task} tr={false} setTr={noop} noTr /><TextCards task={task} sel={null} onTap={noop} gaps={gapEl} /></div><GapsBank task={task} answers={a} cur={gap} set={set} /></div>;
  else if (task.rtype === 'choice') body = questions;
  else if (!desk) body = (
    <>
      <div class="rd-tabs" role="tablist">
        <button class={tab === 'text' ? 'on' : ''} onClick={() => setTab('text')}>Текст</button>
        <button class={tab === 'q' ? 'on' : ''} onClick={() => setTab('q')}>Питання <span class="rd-count">{count(a)}/{total}</span></button>
      </div>
      {tab === 'text' ? <TextCards task={task} sel={null} onTap={noop} /> : questions}
    </>
  );
  else body = <div class="rd-cols"><div class="rd-textpanel"><div class="rd-panel-k">Текст</div><TextCards task={task} sel={null} onTap={noop} /><p class="sim-note"><Icon name="book" size={14} /> Переклад вимкнено. Між частинами можна переходити в будь-якому порядку.</p></div><div class="rd-qcard">{questions}</div></div>;
  return (
    <>
      <header class="header sim-head">
        <a class="icon-btn" href="#/sim" aria-label="Вийти" onClick={(e) => { e.preventDefault(); goBack('#/sim'); }}><Icon name="back" /></a>
        <div class="titles"><h1>Симуляція · Читання</h1><div class="meta">Відповіді: {all} з {allTotal}</div></div>
        <span class={`ty-timer${left < 300 ? ' over' : ''}`}><Icon name="clock" size={16} />{mmss(left)}</span>
        <button class="btn outline sim-pc" onClick={trySubmit}>Здати</button>
      </header>
      <main class={`main rd rd-t-${task.rtype} sim-read`}>
        <div class="sim-parts">
          {parts.map((t, i) => (
            <button class={`${i === cur ? 'on' : ''}${count(answers[i]) === scored(t).length ? ' full' : ''}`} onClick={() => { setCur(i); setGap(null); setTab('text'); }}>
              <b>{i + 1}</b><span class="sim-pc">{RTYPES[t.rtype]?.uk}</span><em>{count(answers[i])}/{scored(t).length}</em>
            </button>
          ))}
          <button class="btn sim-ph" onClick={trySubmit}>Здати</button>
        </div>
        {body}
      </main>
    </>
  );
}

// ---- результат ----
const LEVEL = { weak: 'слабко', ok: 'нормально', good: 'добре', слабко: 'слабко', нормально: 'нормально', добре: 'добре' };
const LEVEL_N = { слабко: 1, нормально: 2, добре: 3 };
export function SimResult({ id }) {
  useStore();
  const sim = simById(id);
  const rr = readRes(id);
  const r = rr ? readingTotal(rr.parts || []) : null;
  const fbA = feedbackFor(`${id}-A`), fbB = feedbackFor(`${id}-B`);
  const w = writingTotal(fbA, fbB, teacherFor(`${id}-A`), teacherFor(`${id}-B`));
  const kind = rr && (simState(id).sentA || fbA) ? 'Повна симуляція' : rr ? 'Читання' : 'Письмо';
  const both = r && w ? (r.score >= 15 && w.total >= 15 ? 'обидва вище порогу' : r.score >= 15 || w.total >= 15 ? 'одне вміння нижче порогу' : 'обидва нижче порогу') : null;
  const levels = fbA?.levels || fbB?.levels || null;
  if (!sim) return (<><Head title="Результат симуляції" /><main class="main"><div class="card"><p class="sub">Симуляцію ще не завантажено.</p></div></main></>);
  const col = (title, v, sub, has) => (
    <div class="pg-fc">
      <div class="pg-fc-t">{title}</div>
      <div class="pg-fc-v">{v != null ? v : '—'}<span>/25</span></div>
      <div class="sim-fc-s">{has ? sub : 'після перевірки'}</div>
    </div>
  );
  const letter = (p, t, fb) => {
    const tch = teacherFor(`${id}-${p}`);
    const pts = tch?.score ?? fb?.score?.points;
    return (
      <a class="sim-letter" href={fb ? `#/feedback/${id}-${p}` : undefined}>
        <div class="b"><b>Лист {p === 'A' ? 'А' : 'Б'}{t?.title_uk ? ` · ${t.title_uk}` : ''}</b><span>{fb ? fb.summary_uk?.split('.')[0] || '' : 'чекає на перевірку'}</span></div>
        <b class="pts">{pts != null ? `${pts}/${p === 'A' ? 12 : 13}` : '—'}</b>
        {fb && <Icon name="chev" size={18} />}
      </a>
    );
  };
  return (
    <>
      <Head title="Результат симуляції" sub={`${dayText(sim.date)}${fbA || fbB ? '' : ' · письмо чекає на перевірку'}`} />
      <main class="main sim-main">
        <div class="pg-grid">
          <div class="pg-col">
            <section class="hero pg-hero">
              <div class="pg-hero-top"><b>{kind}</b>{both && <span class={`pg-badge ${both.startsWith('обидва вище') ? 'above' : 'edge'}`}>{both}</span>}</div>
              <div class="pg-fcs">
                {col('Читання', r ? Math.round(r.score) : null, 'перевірено одразу', !!r)}
                {col('Письмо', w ? w.total : null, w ? `А ${w.a}/12 · Б ${w.b}/13` : '', !!w)}
              </div>
              <p class="pg-note">Поріг для кожного вміння — 15 з 25.{r?.excluded ? ` Двозначні пункти (${r.excluded}) не рахуються, бал переведено в /25.` : ''}</p>
            </section>
            {(simState(id).sentA || fbA || fbB) && <section class="pg-card sim-letters">{letter('A', taskById(`${id}-A`), fbA)}{letter('B', taskById(`${id}-B`), fbB)}</section>}
          </div>
          <div class="pg-col">
            {rr && (
              <section class="pg-card sim-parts-res">
                <div class="pg-card-h"><h2>Читання по частинах</h2></div>
                {rr.parts.map((p, i) => (
                  <div class="sim-pr"><span>{i + 1} · {RTYPES[p.rtype]?.uk}</span><span class="track"><i style={{ width: `${(p.correct / p.total) * 100}%` }} /></span><b>{p.correct}/{p.total}</b></div>
                ))}
              </section>
            )}
            {levels && (
              <section class="pg-card sim-levels">
                <div class="pg-card-h"><h2>Письмо за критеріями</h2></div>
                {Object.entries(levels).map(([k, v]) => (
                  <div class="sim-lv"><div><span>{k}</span><b>{LEVEL[v] || v}</b></div><div class="segs">{[1, 2, 3].map((n) => <i class={n <= (LEVEL_N[LEVEL[v]] || 0) ? 'on' : ''} />)}</div></div>
                ))}
              </section>
            )}
            <div class="sim-btns end">
              <a class="btn outline" href="#/cards">Повторити помилки в картках</a>
              <a class="btn" href="#/practice">Готово</a>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
