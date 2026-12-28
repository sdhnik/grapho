// Коротка щоденна вправа: по одному завданню на екрані, як у картках. Перевіряється одразу.
// Результат: daily/results/<id>-<пристрій>.json (введені відповіді, вид помилки, підказка, час, допомога).
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../icons.jsx';
import { local, navReplace, setLocal, useStore } from '../hooks.js';
import { drillById, treeSha } from '../data.js';
import { dailyToday, drillResult, easyDays } from '../ctx.js';
import { drillItems, drillSummary, hintFor } from '../daily.js';
import { OUTCOMES, assess } from '../recall.js';
import { helpTitle, levelTag } from '../levels.js';
import { DEVICE, blobImage } from '../gh.js';
import { putOut } from '../outbox.js';
import { isoDate } from '../schedule.js';
import { HelpSheet } from './help.jsx';
import { Header, plural, taskTitle } from './ui.jsx';

const wide = () => matchMedia('(min-width: 900px)').matches;
const TYPE = { recall: 'з пам’яті', gap: 'пропуск', build: 'речення зі слів', translate: 'переклад', accent: 'наголос', photo: 'фото' };
const ASK = { recall: 'Напиши грецькою', gap: 'Встав пропущене слово', build: 'Склади речення', translate: 'Переклади грецькою', accent: 'Напиши з наголосом', photo: 'Підпиши грецькою, з артиклем' };

// «Сьогодні легко»: три фрази замість завдання дня, до двох разів на тиждень.
export function takeEasy() {
  const today = isoDate(new Date());
  setLocal('easy.days', [...new Set([...easyDays(), today])]);
  const d = dailyToday();
  if (d.drill) location.hash = `#/drill/${d.drill.id}`;
}

function Photo({ path }) {
  const sha = treeSha(path);
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!sha) return;
    let u;
    blobImage(sha).then((b) => setUrl((u = URL.createObjectURL(b)))).catch(() => {});
    return () => u && URL.revokeObjectURL(u);
  }, [sha]);
  return <div class="dr-photo">{url ? <img src={url} alt="Фото до завдання" /> : <span class="muted">Завантажую фото…</span>}</div>;
}

export function Drill({ id }) {
  useStore();
  const task = drillById(id);
  if (!task) return <><Header title="Коротка вправа" back="#/" /><main class="main"><div class="card muted">Вправу не знайдено. Можливо, дані ще завантажуються.</div></main></>;
  if (drillResult(id)) return <DrillDone id={id} />;
  if (task.date > isoDate(new Date())) return <><Header title={taskTitle(task)} back="#/" /><main class="main"><div class="card">Вправа відкриється у свій день.</div></main></>;
  return <Run key={id} task={task} />;
}

function Run({ task }) {
  const key = `drillrun.${task.id}`;
  const easy = !!task.easy || dailyToday().easy;
  const items = drillItems(task, easy);
  const [run, setRun] = useState(() => local(key, null) || { started: new Date().toISOString(), answers: [] });
  const [val, setVal] = useState('');
  const [hint, setHint] = useState(false);
  const [res, setRes] = useState(null);
  const [i, setI] = useState(() => Math.min(run.answers.length, items.length));
  const input = useRef(null);
  const it = items[i];
  useEffect(() => { if (wide()) input.current?.focus(); }, [i]);
  const save = (v) => { setLocal(key, v); setRun(v); };

  const answer = (typed) => {
    if (res) return;
    const r = assess(it.answers, typed);
    const a = { i, type: it.type, ...(it.uk ? { uk: it.uk } : {}), ...(it.lex ? { lex: it.lex } : {}), typed: typed.trim(), target: r.target, outcome: r.outcome, hint, at: new Date().toISOString() };
    save({ ...run, answers: [...run.answers, a] });
    setRes(r);
  };
  const next = () => { setRes(null); setVal(''); setHint(false); setI(i + 1); };
  const finish = (help) => {
    const at = new Date().toISOString();
    const out = { id: task.id, date: task.date, step: task.step, level: task.level, device: DEVICE, started_at: run.started, at, seconds: Math.round((new Date(at) - new Date(run.started)) / 1000), easy, help, answers: run.answers };
    setLocal(`drill.${task.id}`, out);
    putOut(`daily/results/${task.id}-${DEVICE}.json`, out, `Коротка вправа ${task.date}`);
    localStorage.removeItem(`grapho.${key}`);
    navReplace(`#/drill/${task.id}`);
  };
  if (!it) return <main class="main"><HelpSheet onSend={finish} onBack={() => (location.hash = '#/')} action="Завершити" /></main>;
  const onKey = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (res) next();
    else if (val.trim()) answer(val);
  };
  const field = <input ref={input} lang="el" class={`ck-input${res ? (res.outcome === 'correct' ? ' ok' : res.outcome === 'not_recalled' ? ' bad' : ' near') : ''}`} value={val} readOnly={!!res} onInput={(e) => setVal(e.currentTarget.value)} onKeyDown={onKey} autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck={false} aria-label="Відповідь грецькою" />;
  const [before, after] = (it.el || '').split('___');
  return (
    <div class="ck-run-wrap">
      <div class="ck-top">
        <a class="icon-btn ck-close" href="#/" aria-label="Закрити"><Icon name="cross" /></a>
        <a class="ck-close-pc" href="#/"><Icon name="cross" size={16} />Закрити</a>
        <div class="ck-prog">
          <div class="ck-prog-row"><span>{taskTitle(task)}</span><b>{i + 1} / {items.length}</b></div>
          <div class="ck-prog-bar"><span style={{ width: `${((i + (res ? 1 : 0)) / items.length) * 100}%` }} /></div>
        </div>
        <b class="ck-count-pc">{i + 1} / {items.length}</b>
      </div>
      <main class="main ck-run">
        <div class="ck-card">
          <div class="ck-card-top"><span class="ck-chip formula">{TYPE[it.type]}</span><span class="ck-src">{levelTag(task)}{easy ? ' · легкий день' : ''}</span></div>
          {it.type === 'photo' && <Photo path={it.image} />}
          <div class="ck-q">{it.ask_uk || ASK[it.type]}</div>
          {it.words && <div class="dr-words" lang="el">{it.words.map((w) => <span>{w}</span>)}</div>}
          {it.type === 'accent' && <div class="ck-uk" lang="el">{it.el}</div>}
          {it.uk && it.type !== 'accent' && <div class={it.type === 'gap' || it.type === 'build' ? 'dr-tr' : 'ck-uk'}>{it.uk}</div>}
          {it.type === 'gap' ? <div class="ck-sent" lang="el">{before && <span>{before.trim()}</span>}{field}{after && <span>{after.trim()}</span>}</div> : field}
          {hint && !res && <div class="ck-hint" lang="el">{hintFor(it.answers[0])}</div>}
          {res && (
            <div class={`ck-res ${res.outcome === 'correct' ? 'ok' : res.outcome === 'not_recalled' ? 'bad' : 'near'}`} role="status">
              <Icon name={res.outcome === 'correct' ? 'check' : res.outcome === 'not_recalled' ? 'cross' : 'alert'} size={18} />
              <div>
                <b>{cap(OUTCOMES[res.outcome].title)}{hint && res.outcome !== 'not_recalled' ? ', з підказкою' : ''}.</b>
                {res.outcome !== 'correct' && <> Правильно: <b lang="el">{res.target}</b></>}
                {res.outcome !== 'correct' && it.rule_uk && <div class="ck-res-rule">{it.rule_uk}</div>}
              </div>
            </div>
          )}
        </div>
        <div class="ck-btns">
          {res ? (
            <button class="btn block" onClick={next}>{i + 1 < items.length ? 'Далі' : 'До підсумку'}</button>
          ) : (
            <>
              <button class="btn outline" onClick={() => (hint ? answer('') : setHint(true))}>{hint ? 'Не пам’ятаю' : 'Підказка'}</button>
              <button class="btn dark grow" disabled={!val.trim()} onClick={() => answer(val)}>Перевірити</button>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);

function DrillDone({ id }) {
  const task = drillById(id);
  const r = drillResult(id);
  const s = drillSummary(r.answers);
  const errs = r.answers.filter((a) => a.outcome !== 'correct');
  const kinds = [[s.accent, 'наголос'], [s.spelling, 'правопис'], [s.grammar, 'форма або артикль']].filter(([n]) => n);
  return (
    <main class="main ck-done">
      <div class="ck-done-ico"><Icon name="check" size={34} width={2.6} /></div>
      <h1>Вправу зроблено</h1>
      <p class="ck-done-sub">{taskTitle(task)} · {Math.max(1, Math.round(r.seconds / 60))} хв{r.easy ? ' · легкий день' : ''}</p>
      <div class="ck-done-tiles three">
        <div><b>{s.own}</b><span>згадано самостійно</span></div>
        <div><b>{s.hinted}</b><span>з підказкою</span></div>
        <div class={s.lost ? 'bad' : ''}><b>{s.lost}</b><span>не згадано</span></div>
      </div>
      <p class="ck-done-next">{kinds.length ? `Помилки у згаданих словах: ${kinds.map(([n, k]) => `${k} — ${n}`).join(', ')}.` : 'У згаданих словах помилок немає.'}{r.help && r.help !== 'none' ? ` Допомога: ${helpTitle(r.help).toLowerCase()}.` : ''}</p>
      {errs.length > 0 && (
        <>
          <div class="sec-label ck-sec">Подивись ще раз</div>
          {errs.map((a) => <div class="ck-done-row" lang="el">{a.typed && a.outcome !== 'not_recalled' ? <s>{a.typed}</s> : null} {a.target}</div>)}
        </>
      )}
      <div class="ck-btns"><a class="btn block" href="#/">На головну</a></div>
    </main>
  );
}
