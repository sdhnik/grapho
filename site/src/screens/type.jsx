// Письмо з клавіатури за макетами Step2 / Step2Desktop (речення з підказок), Step3 / Step3Desktop / WriteKeyboard
// (повідомлення й лист) і SendConfirm. Без автовиправлення й підказок; чернетка зберігається на пристрої.
import { isTyped, sentenceCount } from '../typed.js';
export { isTyped, sentenceCount };
import { useEffect, useRef, useState } from 'preact/hooks';
import { taskTitle } from './ui.jsx';
import { Icon } from '../icons.jsx';
import { goBack, local, navReplace, setLocal } from '../hooks.js';
import { enqueue } from '../queue.js';
import { BUILD, DEVICE } from '../gh.js';
import { countWords } from '../greek.js';
import { HelpSheet } from './help.jsx';
import { asksHelp, levelOf } from '../levels.js';
import { nWords, plural } from '../plural.js';
import { nextCheck, hhmm } from '../schedule.js';

const wide = () => matchMedia('(min-width: 900px)').matches;
const NO_AUTO = { autocomplete: 'off', autocorrect: 'off', autocapitalize: 'sentences', spellcheck: false, lang: 'el' };
const ACC_ROW = ['ά', 'έ', 'ή', 'ί', 'ό', 'ύ', 'ώ', 'ϊ'];

function useDraft(id, init) {
  const key = `draft.${id}`;
  const [d, setD] = useState(() => local(key, null) || { started: new Date().toISOString(), ...init });
  const save = (next) => {
    const v = { ...d, ...next, saved: new Date().toISOString() };
    setD(v);
    setLocal(key, v);
  };
  return [d, save, () => localStorage.removeItem(`grapho.${key}`)];
}

function Timer({ started, minutes }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((Date.now() - new Date(started)) / 1000));
  const mm = (x) => `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
  const over = minutes && s > minutes * 60;
  return (
    <span class={`ty-timer${over ? ' over' : ''}`} role="timer" aria-label={`Минуло ${Math.floor(s / 60)} хв`}>
      <Icon name="clock" size={16} />
      <b>{mm(s)}</b>
      {minutes ? <span>/ {mm(minutes * 60)}</span> : null}
    </span>
  );
}


// Вставити фразу в поле, на якому фокус
function insertInto(el, text, set) {
  if (!el) return;
  const a = el.selectionStart ?? el.value.length;
  const b = el.selectionEnd ?? el.value.length;
  const v = el.value.slice(0, a) + text + el.value.slice(b);
  set(v);
  requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + text.length, a + text.length); });
}

function Head({ task, sub, timer }) {
  return (
    <header class="header ty-head">
      <a class="icon-btn" href="#/" aria-label="Назад" onClick={(e) => { e.preventDefault(); goBack('#/'); }}><Icon name="back" /></a>
      <a class="back-text" href="#/" onClick={(e) => { e.preventDefault(); goBack('#/'); }}><Icon name="back" size={16} />Головна</a>
      <div class="titles">
        <h1>{taskTitle(task)}</h1>
        <span class="ty-sub">{sub}</span>
      </div>
      {timer}
    </header>
  );
}

function Confirm({ title, rows, note, onSend, onBack, busy }) {
  return (
    <div class="ty-sheet-wrap" role="dialog" aria-modal="true" aria-label={title}>
      <div class="ty-sheet">
        <i class="grip" />
        <h2>{title}</h2>
        {rows.map(([k, v]) => <div class="ty-sheet-row"><b>{k}</b><span>{v}</span></div>)}
        <p class="ty-sheet-note">{note}</p>
        <div class="ty-sheet-btns">
          <button class="btn outline" onClick={onSend} disabled={busy}>Все одно надіслати</button>
          <button class="btn" onClick={onBack}>Дописати</button>
        </div>
      </div>
    </div>
  );
}

const checkAt = () => hhmm(nextCheck(new Date()));

async function submit(task, d, payload, help) {
  const now = new Date().toISOString();
  await enqueue({
    id: task.id,
    message: `Текст: ${task.id} (клавіатура)`,
    pages: [],
    text: {
      id: task.id,
      task: task.id,
      step: task.step,
      input: 'keyboard',
      started_at: d.started,
      submitted_at: now,
      seconds: Math.round((Date.now() - new Date(d.started)) / 1000),
      device: DEVICE,
      app: BUILD,
      ...(task.clean_of ? { clean_of: task.clean_of } : {}),
      ...(levelOf(task) != null ? { level: levelOf(task) } : {}),
      ...(help ? { help } : {}),
      ...payload,
    },
  });
  navReplace(`#/sent/${task.id}`);
}

// ---- Крок 2: речення з підказок ----
export function TypeSentences({ task }) {
  const items = task.items || [];
  const [d, save, clear] = useDraft(task.id, { answers: items.map(() => '') });
  const [cur, setCur] = useState(() => Math.max(0, d.answers.findIndex((a) => !a.trim())));
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const refs = useRef([]);
  const done = d.answers.filter((a) => a.trim()).length;
  const set = (i, v) => save({ answers: d.answers.map((a, j) => (j === i ? v : a)) });
  useEffect(() => {
    if (wide()) refs.current[cur]?.focus();
  }, []);
  const [ask, setAsk] = useState(false);
  const goSend = () => { setConfirm(false); return asksHelp(task) ? setAsk(true) : send(null); };
  const send = async (help) => {
    setBusy(true);
    try {
      const sentences = d.answers.map((a) => a.trim());
      await submit(task, d, { sentences, text: sentences.filter(Boolean).join('\n'), words: countWords(sentences.join(' ')) }, help);
      clear();
    } catch (e) {
      console.warn(e);
      setBusy(false);
    }
  };
  const trySend = () => (done < items.length ? setConfirm(true) : goSend());
  return (
    <div class="ty-wrap">
      <Head task={task} sub={[`крок ${task.step ?? 2}`, task.lesson ? `урок ${task.lesson}` : null, 'клавіатура'].filter(Boolean).join(' · ')} timer={<Timer started={d.started} minutes={task.minutes || 15} />} />
      <main class="main ty-main">
        <p class="ty-lead">{task.instructions_uk || 'Склади речення: зміни форму слів, додай артиклі й прийменники.'}<span class="ty-pc"> Пиши на клавіатурі з грецькою розкладкою.</span></p>
        <div class="ty-sents">
          {items.map((it, i) => {
            const v = d.answers[i] || '';
            const active = i === cur;
            return (
              <div class={`ty-sent${active ? ' on' : ''}`} onClick={() => { setCur(i); requestAnimationFrame(() => refs.current[i]?.focus()); }}>
                <span class="n">{i + 1}</span>
                <div class="body">
                  <div class="prompts" lang="el">{(it.prompts || []).map((p) => <span>{p}</span>)}</div>
                  {!active && v.trim() ? (
                    <div class="done" lang="el"><Icon name="check" size={18} />{v}</div>
                  ) : (
                    <textarea
                      ref={(el) => (refs.current[i] = el)}
                      rows={1}
                      class="ty-input"
                      value={v}
                      onFocus={() => setCur(i)}
                      onInput={(e) => { set(i, e.currentTarget.value.replace(/\n/g, ' ')); e.currentTarget.style.height = 'auto'; e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`; }}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); const n = Math.min(items.length - 1, i + 1); setCur(n); requestAnimationFrame(() => refs.current[n]?.focus()); } }}
                      aria-label={`Речення ${i + 1}`}
                      {...NO_AUTO}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <div class="ty-foot">
          <span>{done} з {items.length} {plural(items.length, 'речення', 'речень', 'речень')}<span class="ty-pc"> · чернетку збережено · відгук після найближчої перевірки</span></span>
          <button class="btn" onClick={trySend} disabled={busy || !done}><span class="ty-ph">Надіслати</span><span class="ty-pc">Надіслати на перевірку</span></button>
        </div>
      </main>
      {ask && <HelpSheet onSend={send} onBack={() => setAsk(false)} busy={busy} />}
      {confirm && (
        <Confirm
          title="Надіслати на перевірку?"
          rows={[[`${done} з ${items.length}`, 'речень написано. Порожні речення рахуються як помилки.']]}
          note={`Відгук прийде приблизно о ${checkAt()}. Після надсилання текст не редагується.`}
          onSend={goSend}
          onBack={() => setConfirm(false)}
          busy={busy}
        />
      )}
    </div>
  );
}

// ---- Мінітекст, повідомлення, лист з клавіатури ----
export function TypeText({ task }) {
  const labels = task.labels?.length ? task.labels : [null];
  const points = task.points_el || [];
  const [d, save, clear] = useDraft(task.id, { parts: labels.map((_, i) => (i === 0 ? task.prefill || '' : '')), checked: [] });
  const [cur, setCur] = useState(0);
  const [open, setOpen] = useState(false);
  const [tr, setTr] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const refs = useRef([]);
  const text = d.parts.map((p) => p.trim()).filter(Boolean).join('\n');
  const words = countWords(text);
  const sents = sentenceCount(text);
  const [lo, hi] = task.words_range || [0, 0];
  const set = (i, v) => save({ parts: d.parts.map((a, j) => (j === i ? v : a)) });
  const toggle = (i) => save({ checked: d.checked.includes(i) ? d.checked.filter((x) => x !== i) : [...d.checked, i] });
  const grow = (el) => { if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; } };
  useEffect(() => { refs.current.forEach(grow); if (wide()) refs.current[0]?.focus(); }, []);
  const [ask, setAsk] = useState(false);
  const goSend = () => { setConfirm(false); return asksHelp(task) ? setAsk(true) : send(null); };
  const send = async (help) => {
    setBusy(true);
    try {
      await submit(task, d, { text, paragraphs: labels.map((l, i) => ({ label: l, text: d.parts[i].trim() })), points_checked: d.checked, words }, help);
      clear();
    } catch (e) {
      console.warn(e);
      setBusy(false);
    }
  };
  const short = lo && words < lo;
  const missing = points.filter((_, i) => !d.checked.includes(i));
  const trySend = () => (short || missing.length ? setConfirm(true) : goSend());
  const sub = [`крок ${task.step}`, task.genre, task.words_range ? `${lo}–${hi} слів` : null].filter(Boolean).join(' · ');
  const handHref = `#/write/${encodeURIComponent(task.id)}?hand=1`;
  const Mode = () => (
    <div class="ty-mode" role="tablist">
      <a role="tab" href={handHref} onClick={(e) => { e.preventDefault(); navReplace(handHref); }}><Icon name="pen" size={16} />Від руки</a>
      <span role="tab" aria-selected="true" class="on"><Icon name="cards" size={16} />Клавіатура</span>
    </div>
  );
  const Phrases = () =>
    task.phrases?.length ? (
      <div class="ty-phrases">
        <div class="k">Фрази · <span class="ty-ph">тап</span><span class="ty-pc">клік</span> вставляє</div>
        <div class="chips">{task.phrases.map((p) => <button lang="el" onMouseDown={(e) => e.preventDefault()} onClick={() => insertInto(refs.current[cur], (/\s$|^$/.test(refs.current[cur]?.value.slice(0, refs.current[cur]?.selectionStart) || '') ? '' : ' ') + p, (v) => set(cur, v))}>{p}</button>)}</div>
      </div>
    ) : null;
  const Points = () => (
    <div class="ty-task">
      <div class="k">{sub}</div>
      <p lang="el">{task.prompt_el}</p>
      {points.map((p, i) => (
        <label class="ty-pt"><input type="checkbox" checked={d.checked.includes(i)} onChange={() => toggle(i)} /><span lang="el">{p}</span></label>
      ))}
      {task.translation_uk && <button class="btn outline block" onClick={() => setTr(!tr)}>{tr ? 'Сховати переклад' : 'Показати переклад'}</button>}
      {tr && <p class="ty-tr">{task.translation_uk}</p>}
    </div>
  );
  return (
    <div class="ty-wrap">
      <Head task={task} sub={sub} timer={<Timer started={d.started} minutes={task.minutes || 15} />} />
      <main class="main ty-main ty-text">
        <div class="ty-left">
          <Points />
          <Phrases />
        </div>
        <div class="ty-right">
          <div class="ty-ph-only"><Mode /></div>
          <button class="ty-bar ty-ph-only" onClick={() => setOpen(!open)} aria-expanded={open}>
            <span lang="el">{task.prompt_el}</span>
            {points.length > 0 && <span class="pill">пункти {d.checked.length}/{points.length}</span>}
            <Icon name="chev" size={18} />
          </button>
          {open && <div class="ty-ph-only"><Points /></div>}
          <div class="ty-editor">
            <div class="ty-pc-only"><Mode /></div>
            {labels.map((l, i) => (
              <div class="ty-para">
                {l && <span class="lab">{l}</span>}
                <textarea
                  ref={(el) => (refs.current[i] = el)}
                  rows={1}
                  class="ty-area"
                  placeholder="…"
                  value={d.parts[i] || ''}
                  onFocus={() => setCur(i)}
                  onInput={(e) => { set(i, e.currentTarget.value); grow(e.currentTarget); }}
                  aria-label={l || 'Текст'}
                  {...NO_AUTO}
                />
              </div>
            ))}
            <div class="ty-count">
              <b class={short ? '' : 'ok'}>{words} з {lo}–{hi} слів</b>
              <span>{sents} {plural(sents, 'речення', 'речення', 'речень')}</span>
              <span class="ty-pc">Чернетку збережено</span>
            </div>
            <p class="ty-noauto">Без автовиправлення й підказок · у прогноз не йде</p>
            <button class="btn block ty-pc-only" onClick={trySend} disabled={busy || !words}>Надіслати на перевірку</button>
          </div>
          <div class="ty-ph-only"><Phrases /></div>
        </div>
      </main>
      <div class="ty-send ty-ph-only"><button class="btn block" onClick={trySend} disabled={busy || !words}>Надіслати на перевірку</button></div>
      {ask && <HelpSheet onSend={send} onBack={() => setAsk(false)} busy={busy} />}
      {confirm && (
        <Confirm
          title="Надіслати на перевірку?"
          rows={[
            ...(short ? [[String(words), `${plural(words, 'слово', 'слова', 'слів')} з ${lo}–${hi}. Короткий текст знижує оцінку за зміст.`]] : []),
            ...(missing.length ? [[`${d.checked.length}/${points.length}`, `пункти відмічено. Не відмічено: ${missing.join('; ')}.`]] : []),
          ]}
          note={`Відгук прийде приблизно о ${checkAt()}. Після надсилання текст не редагується.`}
          onSend={goSend}
          onBack={() => setConfirm(false)}
          busy={busy}
        />
      )}
    </div>
  );
}

export { nWords };
