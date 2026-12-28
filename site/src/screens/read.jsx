// Читання за макетами ReadText / ReadQuestions / ReadMatch / ReadChoice / ReadGaps / ReadResult (+ Desktop).
// Відповіді перевіряються одразу в застосунку; результат іде в reading/results/<id>-<пристрій>.json.
import { useEffect, useState } from 'preact/hooks';
import { Header } from './ui.jsx';
import { Icon } from '../icons.jsx';
import { local, navReplace, setLocal, useStore } from '../hooks.js';
import { readingResults, readingTask, readingTasks } from '../data.js';
import { DEVICE } from '../gh.js';
import { putOut } from '../outbox.js';
import { isLocked, isMissed, opensText, reviewPending } from '../status.js';
import { LETTERS, RTYPES, TF, fmtSec, lookup, scoreReading, scored, tokenize, usedAnswers, verdict, wordKey } from '../reading.js';

const wide = () => matchMedia('(min-width: 900px)').matches;
export function useWide() {
  const [w, setW] = useState(wide());
  useEffect(() => {
    const on = () => setW(wide());
    addEventListener('resize', on);
    return () => removeEventListener('resize', on);
  }, []);
  return w;
}

export const readResult = (id) => local(`readres.${id}`, null) || readingResults(id).sort((a, b) => (b.at || '').localeCompare(a.at || ''))[0] || null;
export const nextReading = (now = new Date()) => readingTasks().find((t) => !isLocked(t, now) && !isMissed(t, now) && !readResult(t.id)) || null;

// ---- переклад по тапу: темна смуга внизу ----
function TapBar({ task, sel, onClose }) {
  if (!sel) return null;
  const tr = lookup(task, sel.key);
  return (
    <div class="rd-tap" role="status">
      <div class="rd-tap-text">
        <div><b lang="el">{sel.w}</b> — {tr || <span class="dim">перекладу немає в словнику завдання</span>}</div>
        {sel.phrase && <div class="dim">у виразі <b lang="el">{sel.phrase.el}</b> — {sel.phrase.uk}</div>}
      </div>
      <button class="rd-tap-x" onClick={onClose} aria-label="Закрити"><Icon name="cross" size={18} /></button>
    </div>
  );
}

// Текст зі словами, які можна тапнути; quotes підсвічуються (результат).
function Body({ text, phrases, sel, onTap, quotes = [], gaps }) {
  const marks = quotes.filter((q) => q && text.includes(q));
  const parts = [];
  if (marks.length) {
    let rest = text;
    while (rest) {
      let best = null;
      for (const q of marks) {
        const at = rest.indexOf(q);
        if (at >= 0 && (!best || at < best.at)) best = { at, q };
      }
      if (!best) { parts.push({ t: rest }); break; }
      if (best.at) parts.push({ t: rest.slice(0, best.at) });
      parts.push({ t: best.q, hl: true });
      rest = rest.slice(best.at + best.q.length);
    }
  } else parts.push({ t: text });
  const render = (t) =>
    tokenize(t, phrases).map((tok) => {
      if (tok.gap !== undefined) return gaps ? gaps(tok.gap) : `(${tok.gap})`;
      if (tok.s) return tok.s;
      const on = sel && sel.key === tok.key && sel.w === tok.w;
      return (
        <span class={`tw${on ? ' on' : ''}`} onClick={(e) => { e.stopPropagation(); onTap?.({ w: tok.w, key: tok.key, phrase: tok.phrase }); }}>{tok.w}</span>
      );
    });
  return <>{parts.map((p) => (p.hl ? <mark class="rd-hl">{render(p.t)}</mark> : render(p.t)))}</>;
}

export function TextCards({ task, sel, onTap, quotes, gaps }) {
  return (
    <div class="rd-texts" lang="el">
      {task.texts.map((x) => (
        <div class="rd-text">
          {x.label && <div class="rd-label">{x.label}</div>}
          {x.body.split(/\n{2,}/).map((para) => (
            <p><Body text={para} phrases={task.phrases} sel={sel} onTap={onTap} quotes={quotes} gaps={gaps} /></p>
          ))}
        </div>
      ))}
    </div>
  );
}

const TapHint = () => (
  <p class="rd-hint"><Icon name="translate" size={15} />Тапни слово, щоб побачити переклад. У симуляції переклад вимкнено.</p>
);

// ---- питання ----
export function Instruction({ task, tr, setTr, noTr }) {
  return (
    <>
      <p class="rd-instr" lang="el">{task.instruction_el}</p>
      {tr && task.instruction_uk && <p class="rd-instr-uk">{task.instruction_uk}</p>}
      {!noTr && <button class="btn outline rd-tr" onClick={() => setTr(!tr)}>{tr ? 'Сховати переклад' : 'Показати переклад'}</button>}
    </>
  );
}

export function TfItems({ task, answers, set, tr }) {
  const ex = task.items.find((it) => it.example);
  return (
    <div class="rd-list">
      {ex && (
        <div class="rd-row ex">
          <span class="rd-n">0</span>
          <div class="rd-q" lang="el">{ex.q} <span class="rd-ex">приклад</span>{tr && ex.q_uk && <div class="rd-q-uk">{ex.q_uk}</div>}</div>
          <div class="tf">{TF.map((v) => <span class={`tf-b${v === ex.a ? ' ex-on' : ' ex-off'}`}>{v}</span>)}</div>
        </div>
      )}
      {scored(task).map((it, i) => (
        <div class="rd-row">
          <span class="rd-n">{i + 1}</span>
          <div class="rd-q" lang="el">{it.q}{tr && it.q_uk && <div class="rd-q-uk">{it.q_uk}</div>}</div>
          <div class="tf">
            {TF.map((v) => (
              <button class={`tf-b${answers[i] === v ? ' on' : ''}`} aria-pressed={answers[i] === v} onClick={() => set(i, answers[i] === v ? undefined : v)}>{v}</button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function ChoiceItem({ it, n, picked, onPick, ex, tr, sel, onTap, phrases }) {
  return (
    <div class={`rd-choice${ex ? ' ex' : ''}`}>
      <div class="rd-choice-h"><span class="rd-n">{n}</span><b lang="el">{it.q}</b>{ex && <span class="rd-ex">приклад</span>}</div>
      {tr && it.q_uk && <div class="rd-q-uk">{it.q_uk}</div>}
      {it.dialog?.length > 0 && <div class="rd-dialog" lang="el">{it.dialog.map((l) => <div>— <Body text={l} phrases={phrases} sel={sel} onTap={onTap} /></div>)}</div>}
      <div class="rd-opts">
        {it.options.map((o, k) => {
          const on = ex ? k === it.a : picked === k;
          return (
            <button class={`rd-opt${on ? (ex ? ' ex-on' : ' on') : ''}`} disabled={ex} aria-pressed={on} onClick={() => onPick?.(picked === k ? undefined : k)}>
              <span class="rd-letter">{LETTERS[k]}</span><span lang="el">{o}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ChoiceItems({ task, answers, set, tr, sel, onTap }) {
  const ex = task.items.find((it) => it.example);
  return (
    <div class="rd-choices">
      {ex && <ChoiceItem it={ex} n={0} ex tr={tr} sel={sel} onTap={onTap} phrases={task.phrases} />}
      {scored(task).map((it, i) => <ChoiceItem it={it} n={i + 1} picked={answers[i]} onPick={(v) => set(i, v)} tr={tr} sel={sel} onTap={onTap} phrases={task.phrases} />)}
    </div>
  );
}

function EndingList({ task, answers, i, onPick }) {
  const used = usedAnswers(task, answers, i);
  return (
    <div class="rd-endings" lang="el">
      {task.endings.map((e) => (
        <button class={`rd-end${used.has(e.k) ? ' used' : ''}${answers[i] === e.k ? ' on' : ''}`} onClick={() => onPick(answers[i] === e.k ? undefined : e.k)}>
          <b>{e.k}</b><span>{e.t}</span>
        </button>
      ))}
    </div>
  );
}

export function MatchItems({ task, answers, set, desk }) {
  const [open, setOpen] = useState(null);
  const ex = task.items.find((it) => it.example);
  const endText = (k) => task.endings.find((e) => e.k === k)?.t;
  const pick = (i, v) => { set(i, v); setOpen(null); };
  return (
    <div class="rd-list">
      {ex && (
        <div class="rd-mrow ex">
          <div class="rd-mq"><span class="rd-n">0</span><span lang="el">{ex.q}</span></div>
          <div class="rd-pick ex" lang="el"><b>{ex.a}</b><span>{endText(ex.a)}</span><span class="rd-ex">приклад</span></div>
        </div>
      )}
      {scored(task).map((it, i) => (
        <div class="rd-mrow">
          <div class="rd-mq"><span class="rd-n">{i + 1}</span><span lang="el">{it.q}</span></div>
          <button class={`rd-pick${answers[i] ? ' on' : ''}${open === i ? ' open' : ''}`} onClick={() => setOpen(open === i ? null : i)} lang="el">
            {answers[i] ? <><b>{answers[i]}</b><span>{endText(answers[i])}</span></> : <span class="dim">Обрати закінчення</span>}
            <Icon name="chev" size={18} />
          </button>
          {desk && open === i && (
            <div class="rd-drop">
              <EndingList task={task} answers={answers} i={i} onPick={(v) => pick(i, v)} />
              <p class="rd-foot">Закреслені вже використані</p>
            </div>
          )}
        </div>
      ))}
      {!desk && open !== null && (
        <div class="sheet-back" onClick={() => setOpen(null)}>
          <div class="sheet rd-sheet" role="dialog" onClick={(e) => e.stopPropagation()}>
            <div class="grab" />
            <div class="rd-sheet-k">{open + 1} · закінчення для</div>
            <h3 lang="el">{scored(task)[open].q}</h3>
            <EndingList task={task} answers={answers} i={open} onPick={(v) => pick(open, v)} />
            <p class="rd-foot">Закреслені вже використані. Кожне закінчення лише один раз.</p>
          </div>
        </div>
      )}
    </div>
  );
}

export function GapsBank({ task, answers, cur, set }) {
  const used = usedAnswers(task, answers, cur);
  return (
    <div class="rd-bank-wrap">
      <div class="rd-bank-k">{cur === null ? 'Тапни пропуск, потім слово' : `Пропуск ${cur + 1} · обери слово`}</div>
      <div class="rd-bank" lang="el">
        {task.bank.map((w) => (
          <button class={`rd-word${used.has(w) ? ' used' : ''}${cur !== null && answers[cur] === w ? ' on' : ''}`} disabled={cur === null} onClick={() => set(cur, answers[cur] === w ? undefined : w)}>{w}</button>
        ))}
      </div>
    </div>
  );
}

// ---- екран завдання ----
export function Read({ id }) {
  useStore();
  const desk = useWide();
  const task = readingTask(id);
  const key = `read.${id}`;
  const saved = local(key, null);
  const [answers, setAnswers] = useState(saved?.answers || {});
  const [started] = useState(saved?.started || new Date().toISOString());
  const [tab, setTab] = useState('text');
  const [tr, setTr] = useState(false);
  const [sel, setSel] = useState(null);
  const [looked, setLooked] = useState(saved?.looked || []);
  const [gap, setGap] = useState(null);

  useEffect(() => { setLocal(key, { answers, started, looked }); }, [answers, looked]);

  if (!task)
    return (
      <>
        <Header title="Читання" back="#/practice" />
        <main class="main"><div class="card"><p class="sub">Завдання ще не завантажилось. Спробуйте за хвилину.</p></div></main>
      </>
    );
  if (isLocked(task)) {
    return (
      <>
        <Header title="Читання" back="#/practice" />
        <main class="main"><div class="card"><p class="sub">{reviewPending(task) ? `${opensText(task)}.` : `Це завдання відкриється ${task.date.split('-').reverse().slice(0, 2).join('.')}.`}</p></div></main>
      </>
    );
  }

  const meta = RTYPES[task.rtype];
  const total = scored(task).length;
  const count = Object.values(answers).filter((v) => v !== undefined && v !== null && v !== '').length;
  const set = (i, v) => {
    const a = { ...answers };
    if (v === undefined) delete a[i];
    else a[i] = v;
    setAnswers(a);
    if (task.rtype === 'gaps' && v !== undefined) {
      const next = Array.from({ length: total }, (_, k) => k).find((k) => k > i && a[k] === undefined);
      setGap(next ?? null);
    }
  };
  const tap = (s) => {
    setSel(s);
    if (!looked.includes(s.key)) setLooked([...looked, s.key]);
  };
  const check = () => {
    const sc = scoreReading(task, answers);
    const seconds = Math.round((Date.now() - new Date(started).getTime()) / 1000);
    const words = looked.map((k) => ({ key: k, uk: lookup(task, k) })).filter((x) => x.uk);
    const res = { id, rtype: task.rtype, answers, correct: sc.correct, wrong: sc.wrong, missed: sc.missed, total: sc.total, seconds, looked: words.map((x) => x.key), device: DEVICE, at: new Date().toISOString() };
    setLocal(`readres.${id}`, res);
    localStorage.removeItem(`grapho.${key}`);
    putOut(`reading/results/${id}-${DEVICE}.json`, res, `Читання: ${id} — ${sc.correct} з ${sc.total}`);
    navReplace(`#/readres/${id}`);
  };

  const twoTabs = !desk && (task.rtype === 'tf' || task.rtype === 'match');
  const head = (
    <Header
      title="Читання"
      meta={`Завдання ${meta.n} · ${meta.uk}`}
      back="#/practice"
      right={<span class="rd-time">{twoTabs && tab === 'questions' ? `ціль ${task.goal_minutes || task.minutes + 1} хв` : `~${task.minutes} хв`}</span>}
    />
  );
  const done = count === total;
  const bar = twoTabs && tab === 'text'
    ? <div class="fb-bar rd-bar"><button class="btn block" onClick={() => setTab('questions')}>До питань</button></div>
    : <div class="fb-bar rd-bar"><span>Відповіді: {count} з {total}</span><button class={`btn ${done ? 'primary' : 'secondary'}`} disabled={!count} onClick={check}>Перевірити</button></div>;

  const gapEl = (n) => {
    const ex = task.items[0]?.example ? 0 : null;
    if (n === 0 && ex === 0) return <span class="rd-gap ex"><sup>0</sup>{task.items[0].a}</span>;
    const i = n - 1;
    return (
      <button class={`rd-gap${answers[i] ? ' filled' : ''}${gap === i ? ' cur' : ''}`} onClick={(e) => { e.stopPropagation(); setGap(i); }}>
        <sup>{n}</sup>{answers[i] || '\u00a0'}
      </button>
    );
  };

  const questions = (
    <div class="rd-qpanel">
      <Instruction task={task} tr={tr} setTr={setTr} />
      {task.rtype === 'tf' && <TfItems task={task} answers={answers} set={set} tr={tr} />}
      {task.rtype === 'choice' && <ChoiceItems task={task} answers={answers} set={set} tr={tr} sel={sel} onTap={tap} />}
      {task.rtype === 'match' && <MatchItems task={task} answers={answers} set={set} desk={desk} />}
    </div>
  );

  let body;
  if (task.rtype === 'gaps') {
    body = (
      <div class="rd-gaps-layout">
        <div>
          <Instruction task={task} tr={tr} setTr={setTr} />
          <TextCards task={task} sel={sel} onTap={tap} gaps={gapEl} />
        </div>
        <GapsBank task={task} answers={answers} cur={gap} set={set} />
      </div>
    );
  } else if (task.rtype === 'choice') {
    body = <>{questions}<TapHint /></>;
  } else if (twoTabs) {
    body = (
      <>
        <div class="rd-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'text'} class={tab === 'text' ? 'on' : ''} onClick={() => setTab('text')}>{task.rtype === 'match' ? task.texts[0]?.tab || 'Текст' : 'Текст'}</button>
          <button role="tab" aria-selected={tab === 'questions'} class={tab === 'questions' ? 'on' : ''} onClick={() => setTab('questions')}>Питання <span class="rd-count">{count}/{total}</span></button>
        </div>
        {tab === 'text' ? <><TapHint /><TextCards task={task} sel={sel} onTap={tap} /></> : questions}
      </>
    );
  } else {
    body = (
      <div class="rd-cols">
        <div class="rd-textpanel">
          {task.rtype === 'match' && <div class="rd-panel-k">{task.texts[0]?.tab || 'Текст'}</div>}
          <TextCards task={task} sel={sel} onTap={tap} />
          <TapHint />
        </div>
        <div class="rd-qcard">{questions}{bar}</div>
      </div>
    );
  }

  return (
    <>
      {head}
      <main class={`main rd rd-t-${task.rtype}`} onClick={() => sel && setSel(null)}>
        {body}
        {!(desk && (task.rtype === 'tf' || task.rtype === 'match')) && bar}
      </main>
      <TapBar task={task} sel={sel} onClose={() => setSel(null)} />
    </>
  );
}

// ---- результат ----
function ResultRow({ task, it, i, got }) {
  const ok = got !== undefined && String(got) === String(it.a);
  const missed = got === undefined || got === null || got === '';
  let ans;
  if (task.rtype === 'tf')
    ans = (
      <div class="tf">
        {TF.map((v) => <span class={`tf-b ${v === it.a ? 'right' : v === got ? 'wrong' : 'off'}`}>{v}</span>)}
      </div>
    );
  else {
    const show = (v) => (task.rtype === 'choice' ? `${LETTERS[v]} ${it.options[v]}` : task.rtype === 'match' ? `${v} ${task.endings.find((e) => e.k === v)?.t || ''}` : v);
    ans = (
      <div class="rd-ans" lang="el">
        {!ok && !missed && <span class="rd-chip wrong">{show(got)}</span>}
        {missed && <span class="rd-chip miss">без відповіді</span>}
        <span class="rd-chip right">{show(it.a)}</span>
      </div>
    );
  }
  return (
    <>
      <div class={`rd-row res${task.rtype === 'tf' ? '' : ' col'}`}>
        <span class="rd-n">{i + 1}</span>
        <div class="rd-q" lang="el">{task.rtype === 'gaps' ? `Пропуск ${i + 1}` : it.q}{missed && task.rtype === 'tf' && <span class="rd-miss">без відповіді</span>}</div>
        {ans}
      </div>
      {!ok && it.quote && (
        <div class="rd-why">
          <div class="rd-why-k">У тексті</div>
          <div lang="el">«{it.quote}»</div>
          {it.why_uk && <div class="rd-why-uk">{it.why_uk}</div>}
        </div>
      )}
    </>
  );
}

export function ReadResult({ id }) {
  useStore();
  const desk = useWide();
  const task = readingTask(id);
  const res = readResult(id);
  const [showText, setShowText] = useState(false);
  if (!task || !res)
    return (
      <>
        <Header title="Читання" back="#/practice" />
        <main class="main"><div class="card"><p class="sub">Результату ще немає.</p></div></main>
      </>
    );
  const meta = RTYPES[task.rtype];
  const items = scored(task);
  const wrongQuotes = items.filter((it, i) => String(res.answers[i]) !== String(it.a)).map((it) => it.quote);
  const words = (res.looked || []).map((k) => ({ k, uk: lookup(task, k), w: findWord(task, k) })).filter((x) => x.uk);
  const next = nextReading();
  const head = <Header title={desk ? 'Читання · результат' : 'Читання'} meta={desk ? meta.uk : `Результат · ${meta.uk}`} back="#/practice" />;
  const summary = (
    <>
      <div class="rd-score">
        <div class="rd-big">{res.correct}<small>/{res.total}</small></div>
        <div>
          <div class="rd-verdict">{verdict(res.correct, res.total)}</div>
          <div class="rd-score-sub">На іспиті це завдання ≈ {res.correct} з {res.total} балів. Час: {fmtSec(res.seconds)}{res.missed ? ` · без відповіді: ${res.missed}` : ''}</div>
        </div>
      </div>
      {words.length > 0 && (
        <div class="rd-words"><b>Перекладені слова:</b> {words.map((x, k) => <>{k ? ' · ' : ''}<b lang="el">{x.w}</b> — {x.uk}</>)}</div>
      )}
    </>
  );
  const list = (
    <div class="rd-reslist">
      {items.map((it, i) => <ResultRow task={task} it={it} i={i} got={res.answers[i]} />)}
    </div>
  );
  const textView = (
    <div class="rd-textpanel">
      <div class="rd-panel-k">Текст</div>
      <TextCards task={task} quotes={wrongQuotes} gaps={(n) => <span class="rd-gap ex"><sup>{n}</sup>{(task.items[0]?.example ? task.items[n] : task.items[n - 1])?.a}</span>} />
    </div>
  );
  if (desk)
    return (
      <>
        {head}
        <main class="main rd rd-result">
          <div class={task.texts.length ? 'rd-cols' : 'rd-one'}>
            {task.texts.length > 0 && textView}
            <div>
              {summary}
              <div class="rd-qcard">{list}</div>
              <div class="row rd-res-btns">
                {next && <a class="btn outline" href={`#/read/${next.id}`}>Ще одне завдання</a>}
                <a class="btn primary" href="#/practice">Готово</a>
              </div>
            </div>
          </div>
        </main>
      </>
    );
  return (
    <>
      {head}
      <main class="main rd rd-result">
        {showText ? textView : <>{summary}{list}</>}
        <div class="fb-bar rd-bar">
          {task.texts.length > 0 && <button class="btn outline" onClick={() => setShowText(!showText)}>{showText ? 'До результату' : 'До тексту'}</button>}
          <a class="btn primary grow" href="#/practice">Готово</a>
        </div>
      </main>
    </>
  );
}

// Слово з тексту в тому вигляді, як воно написане (для «Перекладені слова»).
function findWord(task, key) {
  const all = [...task.texts.map((x) => x.body), ...(task.items || []).flatMap((it) => it.dialog || [])];
  for (const b of all) for (const tok of tokenize(b)) if (tok.key === key) return tok.w;
  return key;
}

// Чи є пункт без відповіді — для тестів.
export const _wordKey = wordKey;
