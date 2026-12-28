import { useEffect, useRef, useState } from 'preact/hooks';
import { Header, fmtDay, fmtTime, plural, taskMeta, taskTitle } from './ui.jsx';
import { Icon } from '../icons.jsx';
import { local, setLocal, useStore } from '../hooks.js';
import { canClean, cleanId, feedbackFor, helpOf, pagesOf, taskById, tasks, teacherFor } from '../data.js';
import { statusCtx } from '../ctx.js';
import { taskState } from '../status.js';
import { DEVICE, blobImage } from '../gh.js';
import { correctedText, flowText, groupKind, marks } from '../marks.js';
import { bare, countWords, sameAnswer } from '../greek.js';
import { fixItems, stepCounts } from '../fixcheck.js';
import { putOut } from '../outbox.js';
import { WORKER, revokeShare, shareText } from '../push.js';

const CLS = { accent: 'm-accent', vocab: 'm-vocab', grammar: 'm-grammar', spelling: 'm-spelling', unsure: 'm-unsure' };
const NAMES = { accent: 'наголос', spelling: 'правопис', grammar: 'граматика', vocab: 'лексика' };
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');

// Стан проходження зберігається на пристрої й дублюється в журнал fixes-log/ (перевірку не запускає).
function useFixState(id) {
  const key = `fix.${id}`;
  const sample = !!taskById(id)?.sample;
  const [st, setSt] = useState(() => local(key, { done: {}, tries: {}, disputes: {} }));
  const save = (next) => {
    setSt(next);
    setLocal(key, next);
    if (!sample) putOut(`fixes-log/${id}-${DEVICE}.json`, { id, device: DEVICE, updated_at: new Date().toISOString(), ...next }, `Відгук ${id}: спроби`);
  };
  return [st, save];
}

// Подія, яку Claude має переглянути на наступній перевірці (файл у fixes/ запускає перевірку).
function report(id, kind, data) {
  if (taskById(id)?.sample) return; // пробний текст: правки не йдуть на перевірку
  const at = new Date().toISOString();
  const name = `fixes/${id}-${kind}-${at.replace(/[:.]/g, '-')}.json`;
  putOut(name, { id, kind, at, device: DEVICE, ...data }, `Відгук ${id}: ${kind === 'dispute' ? 'не погоджуюсь' : 'прочитано не так'}`);
}

function usePhoto(sha) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!sha) return;
    let u;
    blobImage(sha).then((b) => setUrl((u = URL.createObjectURL(b)))).catch(() => {});
    return () => u && URL.revokeObjectURL(u);
  }, [sha]);
  return url;
}

function PhotoStrip({ pages }) {
  const [full, setFull] = useState(null);
  const url = usePhoto(pages[0]?.sha);
  return (
    <>
      <button class="fb-photo" onClick={() => setFull(0)} aria-label="Відкрити фото на весь екран">
        {url ? <img src={url} alt="" /> : <span class="muted">Завантажую фото…</span>}
        <span class="open"><Icon name="expand" size={14} />Відкрити фото{pages.length > 1 ? ` (${pages.length})` : ''}</span>
      </button>
      {full !== null && <FullPhoto pages={pages} i={full} setI={setFull} />}
    </>
  );
}

function FullPhoto({ pages, i, setI }) {
  const url = usePhoto(pages[i].sha);
  return (
    <div class="photo-full" role="dialog" aria-label="Фото рукопису">
      {url && <img src={url} alt={`Сторінка ${i + 1}`} />}
      <button class="icon-btn" onClick={() => setI(null)} aria-label="Закрити"><Icon name="cross" /></button>
      {pages.length > 1 && (
        <div class="photo-pages">
          {pages.map((_, j) => <button class={j === i ? 'on' : ''} onClick={() => setI(j)}>{j + 1}</button>)}
        </div>
      )}
    </div>
  );
}

function ScoreCard({ fb, prev }) {
  const s = fb.score || {};
  const c = stepCounts(fb);
  const pct = s.percent !== undefined;
  return (
    <div class="scorecard fb-score">
      <div>
        <div class="big">{pct ? <>{s.percent}<small>%</small></> : s.points !== undefined ? <>{s.points}<small>/{s.max}</small></> : '—'}</div>
        <div class="cap">{pct ? 'слів правильно' : 'бал'}</div>
      </div>
      <div class="rows">
        {s.sentences_total !== undefined && <div><span>Речень без помилок</span><span>{s.sentences_ok} з {s.sentences_total}</span></div>}
        {s.total_words !== undefined && <div><span>{s.sentences_total !== undefined ? 'Слів правильно' : 'Слів без помилок'}</span><span>{s.correct_words} з {s.total_words}</span></div>}
        {pct && c.accent && s.sentences_total === undefined && <div><span>Наголоси</span><span>{c.accent.ok} з {c.accent.of}</span></div>}
        {pct && c.spelling && s.sentences_total === undefined && <div><span>Правопис</span><span>{c.spelling.ok} з {c.spelling.of}</span></div>}
        {prev !== null && <div class="prev-line">Минулого разу {prev}%</div>}
      </div>
    </div>
  );
}

// Крок 2: речення списком із галочками (макет Step2Feedback). Правки прив'язані до речення полем n.
function SentenceList({ fb, items, sel, onPick }) {
  const list = (fb.sentences || []).map((x) => (typeof x === 'string' ? { text: x } : x));
  return (
    <ol class="fb-sents" lang="el">
      {list.map((x, i) => {
        const corr = (fb.corrections || []).filter((c) => c.n === i + 1);
        const parts = marks(x.text || '', corr, []);
        const ok = x.ok ?? corr.length === 0;
        return (
          <li>
            <span class="n">{i + 1}</span>
            <span class="t">
              {x.text ? parts.map((p) => {
                if (p.kind && p.kind !== 'unsure') {
                  const j = items.findIndex((it) => (it.n ?? i + 1) === i + 1 && bare(it.wrote || '') === bare(p.text));
                  return <mark class={`${CLS[p.kind]}${j >= 0 && j === sel ? ' sel' : ''}`} title={p.title} onClick={() => j >= 0 && onPick(j)}>{p.text}</mark>;
                }
                return p.text;
              }) : <span class="empty">без відповіді</span>}
            </span>
            {ok && x.text && <Icon name="check" size={18} />}
          </li>
        );
      })}
    </ol>
  );
}

// Розшифровка: позначені слова відкривають картку, будь-яке інше — «Прочитано не так».
function Transcript({ fb, items, sel, onPick, onWord }) {
  const parts = marks(flowText(fb.transcript || ''), fb.corrections || [], (fb.uncertain || []).map((u) => u.word));
  const idx = (text) => items.findIndex((it) => bare(it.wrote || '') === bare(text));
  return (
    <div class="transcript tappable" lang="el">
      {parts.map((p) => {
        if (p.kind && p.kind !== 'unsure') {
          const i = idx(p.text);
          return <mark class={`${CLS[p.kind]}${i >= 0 && i === sel ? ' sel' : ''}`} title={p.title} onClick={() => (i >= 0 ? onPick(i) : onWord(p.text))}>{p.text}</mark>;
        }
        if (p.kind === 'unsure') return <mark class="m-unsure" onClick={() => onWord(p.text)}>{p.text}</mark>;
        return p.text.split(/(\s+)/).map((w) => (/\S/.test(w) ? <span class="w" onClick={() => onWord(w)}>{w}</span> : w));
      })}
    </div>
  );
}

function Wrong({ tries, rule }) {
  return (
    <>
      <div class="wrong" role="status"><Icon name="warn" size={18} /><span>Ще ні{rule ? `. ${rule}` : '. Спробуй ще раз.'}</span></div>
      <div class="tries">Спроба {tries.length} з 2. Після другої покажемо відповідь.</div>
    </>
  );
}

function ItemCard({ it, i, n, st, save, setSel, id }) {
  const done = st.done[i];
  const tries = st.tries[i] || [];
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState('');
  const [hint, setHint] = useState(false);
  const [disp, setDisp] = useState(false);
  const inp = useRef();
  useEffect(() => { setOpen(false); setVal(''); setHint(false); setDisp(false); }, [i]);
  useEffect(() => { if (open) inp.current?.focus(); }, [open]);

  const attempt = (answer) => {
    const ok = sameAnswer(answer, it.correct);
    const t = [...tries, answer];
    const next = { ...st, tries: { ...st.tries, [i]: t } };
    if (ok) next.done = { ...st.done, [i]: 'ok' };
    else if (t.length >= 2) next.done = { ...st.done, [i]: 'shown' };
    save(next);
    setVal('');
  };
  const dispute = () => {
    report(id, 'dispute', { wrote: it.wrote, correct: it.correct, group: it.group });
    save({ ...st, done: { ...st.done, [i]: 'disputed' }, disputes: { ...st.disputes, [i]: new Date().toISOString() } });
  };
  const wrong = !done && tries.length > 0;

  return (
    <div class={`fb-item k-${it.kind}`}>
      <div class="fb-item-head">
        <span class="lbl">{cap(it.group || NAMES[it.kind])} · {i + 1}/{n}</span>
        {n > 1 && <button class="icon-btn" onClick={() => setSel((i - 1 + n) % n)} aria-label="Попередня"><Icon name="back" size={20} /></button>}
        {n > 1 && <button class="icon-btn" onClick={() => setSel((i + 1) % n)} aria-label="Наступна"><Icon name="chev" size={20} /></button>}
      </div>

      {done ? (
        <>
          <div class="pair" lang="el"><s>{it.wrote}</s> → <b class="ok">{it.correct}</b></div>
          <div class={`res ${done}`}>
            <Icon name={done === 'ok' ? 'check' : done === 'disputed' ? 'warn' : 'clock'} size={18} />
            <span>{done === 'ok' ? 'Виправлено правильно.' : done === 'disputed' ? 'Позначено: Claude перегляне правку на наступній перевірці.' : 'Ось правильна відповідь. Це слово ще повториш у картках.'}</span>
          </div>
          {it.rule_uk && <p class="rule">{it.rule_uk}</p>}
        </>
      ) : it.variants ? (
        <>
          <div class="q" lang="el">{it.wrote}: де наголос?</div>
          <div class="variants" lang="el">
            {it.variants.map((v) => (
              <button class={tries.includes(v) ? 'bad' : ''} disabled={tries.includes(v)} onClick={() => attempt(v)}>{v}</button>
            ))}
          </div>
          {wrong ? <Wrong tries={tries} rule={it.rule_uk} /> : <p class="rule">Обери варіант.</p>}
        </>
      ) : (
        <>
          <div class="pair" lang="el"><s>{it.wrote}</s> → {!open && <b>?</b>}</div>
          {open ? (
            <form class="fix-row" onSubmit={(e) => { e.preventDefault(); if (val.trim()) attempt(val); }}>
              <input ref={inp} lang="el" class={wrong ? 'bad' : ''} value={val} onInput={(e) => setVal(e.currentTarget.value)} autocomplete="off" autocapitalize="off" spellcheck={false} aria-label="Правильна форма" />
              <button class="btn dark" type="submit" disabled={!val.trim()}>Перевірити</button>
            </form>
          ) : (
            <div class="fix-row">
              <button class="btn dark" onClick={() => setOpen(true)}>Виправ сам</button>
              {it.rule_uk && <button class="link-btn" onClick={() => setHint(!hint)} aria-expanded={hint}>Підказка</button>}
            </div>
          )}
          {wrong ? <Wrong tries={tries} rule={it.rule_uk} /> : hint && it.rule_uk && <p class="rule">{it.rule_uk}</p>}
        </>
      )}

      {!done && (disp ? (
        <div class="disp">
          <span>Правка хибна? Claude перегляне її ще раз, а картку з неї не створимо.</span>
          <div class="row"><button class="btn sm" onClick={dispute}>Так, не погоджуюсь</button><button class="btn sm outline" onClick={() => setDisp(false)}>Скасувати</button></div>
        </div>
      ) : (
        <button class="link-btn muted-link" onClick={() => setDisp(true)}><Icon name="warn" size={15} />Не погоджуюсь із правкою</button>
      ))}
    </div>
  );
}

function Misread({ word, id, close }) {
  const [val, setVal] = useState(word.replace(/[^\p{L}\p{N}?[\]]/gu, ''));
  const [sent, setSent] = useState(false);
  return (
    <div class="sheet-back" onClick={close}>
      <div class="sheet" role="dialog" aria-label="Прочитано не так" onClick={(e) => e.stopPropagation()}>
        {sent ? (
          <>
            <h3>Дякую!</h3>
            <p class="sub">Claude перечитає це слово на фото під час наступної перевірки й виправить відгук, якщо помилився.</p>
            <button class="btn" onClick={close}>Добре</button>
          </>
        ) : (
          <>
            <h3>Прочитано не так?</h3>
            <p class="sub">Прочитано: <b lang="el">{word}</b>. Напиши, як насправді на фото.</p>
            <input lang="el" value={val} onInput={(e) => setVal(e.currentTarget.value)} autocomplete="off" spellcheck={false} aria-label="Як написано на фото" />
            <div class="row">
              <button class="btn outline" onClick={close}>Скасувати</button>
              <button class="btn" disabled={!val.trim()} onClick={() => { report(id, 'misread', { read_as: word, written: val.trim() }); setSent(true); }}>Надіслати</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// «Показати викладачу»: посилання на сторінку з фото й текстом, викладач ставить бал.
function ShareSheet({ id, task, close }) {
  const saved = local('shares', {})[id];
  const live = saved && new Date(saved.exp) > new Date() ? saved : null;
  const [link, setLink] = useState(live);
  const [err, setErr] = useState(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (link) return;
    shareText(id).then((r) => { setLocal('shares', { ...local('shares', {}), [id]: r }); setLink(r); }).catch((e) => setErr(e.message));
  }, []);
  const exp = link ? new Date(link.exp) : null;
  const copy = async () => { try { await navigator.clipboard.writeText(link.url); setCopied(true); } catch {} };
  const send = async () => { try { await navigator.share({ title: 'Γράφω', text: 'Αξιολόγηση γραπτού', url: link.url }); } catch { copy(); } };
  const [tgMsg, setTgMsg] = useState(null);
  const sendTg = async () => {
    setTgMsg('Надсилаю…');
    try {
      const r = await shareText(id, link?.key, true);
      setLocal('shares', { ...local('shares', {}), [id]: r }); setLink(r);
      if (r.tg === 'manual' && r.manual) {
        // Від вас: відкриваємо Telegram із готовим текстом (рішення учня 28.12); tg:// відкриває застосунок, не Chrome
        const t = encodeURIComponent(r.manual.text);
        location.href = r.manual.username ? `tg://resolve?domain=${encodeURIComponent(r.manual.username)}&text=${t}` : `tg://msg?text=${t}`;
        setTgMsg(r.manual.username ? 'Відкрив Telegram із готовим текстом у чаті з викладачкою. Натисніть «Надіслати».' : 'Відкрив Telegram із готовим текстом. Виберіть чат із викладачкою й натисніть «Надіслати».');
      } else setTgMsg(r.tg === 'sent' ? 'Надіслано викладачці від вас у Telegram.' : 'Викладач ще не підключений у Telegram (Опції → «Викладач у Telegram»).');
    } catch (e) { setTgMsg(e.message); }
  };
  const revoke = async () => {
    try { await revokeShare(link.key); } catch {}
    const all = local('shares', {}); delete all[id]; setLocal('shares', all);
    close();
  };
  return (
    <div class="sheet-back" onClick={close}>
      <div class="sheet" role="dialog" aria-label="Показати викладачу" onClick={(e) => e.stopPropagation()}>
        <div class="grab" />
        <h3>Показати викладачу</h3>
        <p class="sub">Викладач побачить фото рукопису й розпізнаний текст «{taskTitle(task)}», поставить бал і збереже. Бал зʼявиться тут, у Відгуку.</p>
        {err ? <p class="error">{err}</p> : (
          <div class="share-link">
            <code>{link ? link.url.replace(/^https:\/\/(grapho)[^/]*/, '$1…') : 'Створюю посилання…'}</code>
            <button class="btn dark sm" onClick={copy} disabled={!link}>{copied ? 'Скопійовано' : 'Копіювати'}</button>
          </div>
        )}
        <button class="btn share-tg" onClick={sendTg} disabled={!link}><Icon name="send" size={18} />Надіслати викладачу в Telegram</button>
        {tgMsg && <p class="otest-msg" role="status">{tgMsg}</p>}
        <ul class="share-facts">
          <li><Icon name="check" size={16} />Посилання відкриває лише цей текст, решта grapho-data недоступна.</li>
          <li><Icon name="check" size={16} />Діє 14 днів{exp ? `, до ${String(exp.getDate()).padStart(2, '0')}.${String(exp.getMonth() + 1).padStart(2, '0')}` : ''}. Сторінка грецькою.</li>
          <li><Icon name="check" size={16} />Оцінку й виправлення застосунку викладач за замовчуванням не бачить.</li>
        </ul>
        <div class="row">
          <button class="btn outline" onClick={link ? revoke : close}>{link ? 'Скасувати доступ' : 'Закрити'}</button>
          <button class="btn outline" onClick={send} disabled={!link}><Icon name="send" size={18} />Інакше</button>
        </div>
      </div>
    </div>
  );
}

function TeacherCard({ id, onShare }) {
  const t = teacherFor(id);
  return (
    <div class="fb-teacher">
      <div class="h"><span>Оцінка викладача</span>{t ? <b>{t.score} / {t.max}</b> : <span class="muted">ще немає</span>}</div>
      {t?.comment && <p lang="el">{t.comment}</p>}
      {WORKER && <button class="btn outline sm" onClick={onShare}><Icon name="send" size={16} />{t ? 'Посилання ще раз' : 'Показати викладачу'}</button>}
    </div>
  );
}

// Відсоток попереднього тексту (для «Минулого разу»).
function prevPercent(task) {
  if (!task || task.kind === 'diagnostic') return null;
  const list = tasks().filter((t) => !t.optional && t.kind !== 'diagnostic');
  const i = list.findIndex((t) => t.id === task.id);
  for (let j = i - 1; j >= 0; j--) {
    const p = feedbackFor(list[j].id)?.score?.percent;
    if (p !== undefined) return p;
  }
  return null;
}


export function Feedback({ id }) {
  useStore();
  const fb = feedbackFor(id);
  const task = taskById(id);
  const [st, save] = useFixState(id);
  const [sel, setSel] = useState(0);
  const [word, setWord] = useState(null);
  const [share, setShare] = useState(false);
  useEffect(() => {
    if (fb) setLocal('seen', { ...local('seen', {}), [id]: new Date().toISOString() });
  }, [!!fb]);
  if (!fb)
    return (
      <>
        <Header title="Відгук" back="#/" />
        <main class="main"><div class="card muted">Відгуку ще немає.</div></main>
      </>
    );
  if (task?.clean_of) return <CleanFeedback id={id} task={task} fb={fb} />;
  const pages = pagesOf(id);
  const items = fixItems(fb);
  const n = items.length;
  const passed = Object.keys(st.done).filter((k) => +k < n).length;
  const counts = {};
  for (const c of fb.corrections || []) counts[groupKind(c.group)] = (counts[groupKind(c.group)] || 0) + 1;
  const cc = fb.content_card;
  const unsure = (fb.uncertain || []).map((u) => u.word);
  const diag = task?.kind === 'diagnostic';
  const nextOpen = items.findIndex((_, j) => !st.done[j]);

  return (
    <>
      <Header title={`Відгук: ${taskTitle(task).replace(/^./, (c) => c.toLowerCase())}`} meta={`${taskMeta(task || {})}${fb.checked_at ? ` · ${fmtDay(fb.checked_at)} · ${fmtTime(fb.checked_at)}` : ''}${teacherFor(id) ? ' · оцінено викладачем' : ''}${['translator', 'sample'].includes(helpOf(id)) ? ' · з допомогою' : ''}`} back="#/"
        right={WORKER && pages.length > 0 && !diag ? <button class="icon-btn fb-share" onClick={() => setShare(true)} aria-label="Показати викладачу"><Icon name="send" size={20} /></button> : null} />
      <main class="main fb-main">
        <div class="fb-grid">
          <div class="fb-left">
            {task?.sample && (
              <div class="fb-sample">
                <div><b>Пробний текст.</b> Тут можна спробувати відгук і сторінку викладача: прогрес, бал кроку й картки не змінюються.</div>
                <button class="btn outline sm" onClick={() => { save({ done: {}, tries: {}, disputes: {} }); setSel(0); }}>Почати знову</button>
              </div>
            )}
            <ScoreCard fb={fb} prev={prevPercent(task)} />
            {pages.length > 0 && !diag && <TeacherCard id={id} onShare={() => setShare(true)} />}
            {fb.summary_uk && (
              <div class="fb-summary">
                <div class="h">Головне</div>
                <p>{fb.summary_uk}</p>
                {fb.handwriting_notes_uk?.length > 0 && (
                  <>
                    <div class="h">Почерк</div>
                    <ul>{fb.handwriting_notes_uk.map((x) => <li>{x}</li>)}</ul>
                  </>
                )}
              </div>
            )}
            {cc && (cc.missing_points?.length > 0 || cc.length) && (
              <div class="fb-content">
                <div class="h">Зміст</div>
                {cc.missing_points?.length > 0 && <p>Пропущено: {cc.missing_points.join('; ')}</p>}
                {cc.length && <p>{cc.length}</p>}
              </div>
            )}
          </div>

          <div class="fb-right">
            {pages.length > 0 && <PhotoStrip pages={pages} />}
            {pages.length > 0 && (
              <div class="fb-hint">
                <Icon name="pen" size={18} />
                <span>
                  {unsure.length > 0 && <>Сумнівно прочитано: <b lang="el">{unsure.join(', ')}</b>. </>}
                  Якщо якесь слово прочитано не так, як на фото, тапни його.
                </span>
              </div>
            )}
            <div class="fb-text">
              {n > 0 && (
                <div class="chips">
                  {Object.entries(counts).map(([k, c]) => <span class={`gchip k-${k}`}><i />{NAMES[k]} {c}</span>)}
                </div>
              )}
              {fb.sentences?.length ? <SentenceList fb={fb} items={items} sel={n ? sel : -1} onPick={setSel} /> : <Transcript fb={fb} items={items} sel={n ? sel : -1} onPick={setSel} onWord={pages.length ? setWord : () => {}} />}
              {n > 0 ? (
                <ItemCard it={items[sel]} i={sel} n={n} st={st} save={save} setSel={setSel} id={id} />
              ) : (
                <div class="fb-clean"><Icon name="check" size={20} />{diag ? 'Виправляти нічого.' : 'Помилок немає. Так тримати!'}</div>
              )}
              <div class="fb-bar">
                <span>{n > 0 ? `Пройдено ${passed} з ${n}` : `${fb.score?.total_words ?? ''} ${fb.score?.total_words ? plural(fb.score.total_words, 'слово', 'слова', 'слів') + ' без помилок' : ''}`}</span>
                {n > 0 && nextOpen >= 0 ? (
                  <button class="btn grey" onClick={() => setSel(nextOpen)}>Виправлений текст</button>
                ) : (
                  <a class="btn" href={n > 0 || canClean(task) ? `#/corrected/${encodeURIComponent(id)}` : '#/'}>{canClean(task) ? 'Дописати й переписати' : n > 0 ? 'Виправлений текст' : 'На головну'}</a>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>
      {word && <Misread word={word} id={id} close={() => setWord(null)} />}
      {share && <ShareSheet id={id} task={task} close={() => setShare(false)} />}
    </>
  );
}

// Виправлений текст: розшифровка з усіма правками; зразок — для текстів з кроку 2.
// Слово з правкою: закреслено, як було, поруч правильно
function FixedText({ fb }) {
  const corr = fb.corrections || [];
  const parts = marks(flowText(fb.transcript || ''), corr, []);
  const fixFor = (text) => corr.find((c) => bare(c.wrote) === bare(text));
  return (
    <div class="transcript" lang="el">
      {parts.map((p) => {
        const f = p.kind && fixFor(p.text);
        const tail = f ? (p.text.match(/[^\p{L}\p{N}]+$/u) || [''])[0] : '';
        return f ? <><s class="was">{p.text.slice(0, p.text.length - tail.length)}</s> <ins class="now">{f.correct}</ins>{tail}</> : p.text;
      })}
    </div>
  );
}

const altLine = (alts) =>
  alts.map((a, i) => (
    <>{i ? ' ' : ''}<b lang="el" class="alt-w">{a.wrote}</b> не помилка: <b lang="el">{a.correct}</b> теж правильно, це інший варіант.</>
  ));

export function Corrected({ id, q }) {
  useStore();
  const fb = feedbackFor(id);
  const task = taskById(id);
  if (!fb) return <><Header title="Виправлений текст" back="#/" /><main class="main"><div class="card muted">Відгуку ще немає.</div></main></>;
  if (canClean(task)) return <CleanCopy id={id} task={task} fb={fb} q={q} />;
  const corr = fb.corrections || [];
  const step1 = ['copy', 'accents', 'diagnostic', 'dictation'].includes(task?.kind);
  return (
    <>
      <Header title="Виправлений текст" meta={taskTitle(task)} back={`#/feedback/${encodeURIComponent(id)}`} />
      <main class="main fb-main">
        <div class="fb-corrected">
          <div class="fb-hint"><Icon name="check" size={18} /><span>{corr.length} {plural(corr.length, 'виправлення', 'виправлення', 'виправлень')}: закреслено, як було, поруч правильно.</span></div>
          <FixedText fb={fb} />
          {fb.model_text && !step1 && (
            <div class="card"><h2>Зразок</h2><div class="source" lang="el">{fb.model_text}</div></div>
          )}
          <div class="fb-bar">
            <span>Наступне завдання — за розкладом.</span>
            <a class="btn" href="#/">На головну</a>
          </div>
        </div>
      </main>
    </>
  );
}

// «Дописати й переписати»: виправлений текст + що дописати; зразок відкривається після чистовика
function CleanCopy({ id, task, fb, q }) {
  const cid = cleanId(id);
  const cfb = feedbackFor(cid);
  const cst = taskState(cid, statusCtx());
  const [tab, setTab] = useState(q?.get?.('tab') === 'sample' ? 'sample' : 'text');
  const [ticks, setTicks] = useState(() => local(`clean.${id}`, []));
  const tick = (i) => { const v = ticks.includes(i) ? ticks.filter((x) => x !== i) : [...ticks, i]; setTicks(v); setLocal(`clean.${id}`, v); };
  const items = fixItems(fb);
  const corr = fb.corrections || [];
  const alts = fb.alternatives || [];
  const words = countWords(correctedText(fb));
  const [lo, hi] = task.words_range || [0, 0];
  const cc = fb.content_card || {};
  const hints = fb.expand?.length ? fb.expand : [...(cc.missing_points || []).map((p) => `Пункт: ${p}`), ...(cc.linkers_hint ? [cc.linkers_hint] : [])];
  const unlocked = cst !== 'open';
  const base = `#/write/${encodeURIComponent(cid)}`;
  const go = (h) => (e) => { e.preventDefault(); location.hash = h; };
  return (
    <>
      <Header title="Дописати й переписати" meta={`${taskTitle(task)} · пройдено ${items.length} з ${items.length}`} back={`#/feedback/${encodeURIComponent(id)}`} />
      <main class="main fb-main">
        <div class="fb-corrected cc-wrap">
          <div class="ty-mode cc-tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'text'} class={tab === 'text' ? 'on' : ''} onClick={() => setTab('text')}>Виправлений текст</button>
            <button role="tab" aria-selected={tab === 'sample'} class={tab === 'sample' ? 'on' : ''} onClick={() => setTab('sample')}><Icon name="timer" size={16} />Зразок</button>
          </div>
          {tab === 'text' ? (
            <>
              <div class="cc-info">
                <b>{corr.length} {plural(corr.length, 'виправлення', 'виправлення', 'виправлень')} з карток.</b>{alts.length ? <> {altLine(alts)}</> : null}
              </div>
              {(lo > 0 || hints.length > 0) && (
                <div class="cc-todo">
                  <div class="cc-todo-h">{lo ? `Допиши до ${lo}–${hi} слів · зараз ${words}` : 'Що дописати'}</div>
                  {hints.map((h, i) => (
                    <label class="cc-check"><input type="checkbox" checked={ticks.includes(i)} onChange={() => tick(i)} /><span>{h}</span></label>
                  ))}
                </div>
              )}
              <FixedText fb={fb} />
            </>
          ) : unlocked && fb.model_text ? (
            <div class="transcript" lang="el">{fb.model_text}</div>
          ) : (
            <div class="cc-locked">
              <div class="transcript cc-blur" lang="el" aria-hidden="true">{fb.model_text || fb.transcript}</div>
              <div class="cc-lock-card">
                <Icon name="timer" size={26} />
                <b>{unlocked ? 'Зразка до цього завдання немає' : 'Зразок відкриється після чистовика'}</b>
                <span>{unlocked ? 'Порівняй чистовик із виправленим текстом.' : 'Так ти напишеш своє, а не перекажеш готовий текст.'}</span>
              </div>
            </div>
          )}
          <div class="fb-bar cc-bar">
            {cst === 'open' ? (
              <>
                <span>Після чистовика Claude покаже орієнтовний бал. У прогноз він не йде.</span>
                <div class="cc-btns">
                  <a class="btn" href={`${base}?hand=1`} onClick={go(`${base}?hand=1`)}><Icon name="pen" size={18} />Від руки</a>
                  <a class="btn secondary" href={`${base}?kbd=1`} onClick={go(`${base}?kbd=1`)}><Icon name="cards" size={18} />Набрати</a>
                </div>
              </>
            ) : cfb ? (
              <>
                <span>Чистовик перевірено: орієнтовно {indic(cfb)}.</span>
                <a class="btn" href={`#/feedback/${encodeURIComponent(cid)}`}>Відгук на чистовик</a>
              </>
            ) : (
              <>
                <span>Чистовик надіслано. Відгук прийде після перевірки.</span>
                <a class="btn secondary" href="#/">На головну</a>
              </>
            )}
          </div>
        </div>
      </main>
    </>
  );
}

const indic = (f) => {
  const x = f.indicative || {};
  if (x.max) return `${fmtNum(x.score)}/${x.max}`;
  const p = x.percent ?? f.score?.percent;
  return p != null ? `${p}%` : '—';
};
const fmtNum = (n) => String(n ?? '—').replace('.', ',');

// Відгук на чистовик: орієнтовний бал, нові речення, нові помилки й інші варіанти
function CleanFeedback({ id, task, fb }) {
  const base = task.clean_of;
  const x = fb.indicative || {};
  const corr = fb.corrections || [];
  const alts = fb.alternatives || [];
  const spans = (fb.new_spans || []).filter(Boolean);
  const [sel, setSel] = useState(0);
  const prev = x.prev != null ? (x.max ? `${fmtNum(x.prev)}/${x.max}` : `${x.prev}%`) : null;
  // підсвітка: нові речення, помилки, інші варіанти
  const text = flowText(fb.transcript || '');
  const segs = [];
  {
    const marksAt = [];
    for (const sp of spans) { const i = text.indexOf(sp); if (i >= 0) marksAt.push({ a: i, b: i + sp.length, k: 'new' }); }
    const words = [...corr.map((c, j) => ({ w: c.wrote, k: 'err', j })), ...alts.map((c) => ({ w: c.wrote, k: 'alt' }))];
    for (const w of words) {
      if (!w.w) continue;
      const re = new RegExp(`(^|[^\\p{L}])(${w.w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?=[^\\p{L}]|$)`, 'u');
      const m = re.exec(text);
      if (m) marksAt.push({ a: m.index + m[1].length, b: m.index + m[1].length + m[2].length, k: w.k, j: w.j, inner: true });
    }
    const pts = [...new Set([0, text.length, ...marksAt.flatMap((m) => [m.a, m.b])])].sort((p, q) => p - q);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const inNew = marksAt.some((m) => m.k === 'new' && m.a <= a && m.b >= b);
      const w = marksAt.find((m) => m.inner && m.a <= a && m.b >= b);
      segs.push({ t: text.slice(a, b), n: inNew, k: w?.k, j: w?.j });
    }
  }
  const c = corr[sel];
  return (
    <>
      <Header title="Відгук на чистовик" meta={`${taskTitle(taskById(base))}${fb.checked_at ? ` · ${fmtDay(fb.checked_at)} · ${fmtTime(fb.checked_at)}` : ''}`} back={`#/corrected/${encodeURIComponent(base)}`} />
      <main class="main fb-main">
        <div class="cc-score">
          <div class="cc-num">
            <span class="cc-k">орієнтовно</span>
            <span class="cc-v">{x.max ? <>{fmtNum(x.score)}<small>/{x.max}</small></> : <>{x.percent ?? fb.score?.percent ?? '—'}<small>%</small></>}</span>
            {prev && <span class="cc-k">було {prev}</span>}
          </div>
          <div class="cc-why">
            {x.note_uk && <p>{x.note_uk}</p>}
            <p class="cc-k">У прогноз не йде: це тренування.</p>
          </div>
        </div>
        <div class="chips cc-chips">
          {spans.length > 0 && <span class="cc-chip k-new">нове</span>}
          {corr.length > 0 && <span class="cc-chip k-err">{plural(corr.length, 'помилка', 'помилки', 'помилок')} {corr.length}</span>}
          {alts.length > 0 && <span class="cc-chip k-alt">інший варіант {alts.length}</span>}
        </div>
        <div class="transcript cc-text" lang="el">
          {segs.map((g) => {
            const inner = g.k === 'err' ? <button class={`cc-err${g.j === sel ? ' on' : ''}`} onClick={() => setSel(g.j)}>{g.t}</button> : g.k === 'alt' ? <span class="cc-alt">{g.t}</span> : g.t;
            return g.n ? <mark class="cc-new">{inner}</mark> : inner;
          })}
        </div>
        {c && (
          <div class="cc-card">
            <div class="cc-card-h">{c.group}{spans.some((sp) => sp.includes(c.wrote)) ? ' · нове речення' : ''}</div>
            <div class="cc-card-w" lang="el"><s>{c.wrote}</s> → <b>{c.correct}</b></div>
            {c.rule_uk && <p>{c.rule_uk}{(fb.cards || []).some((k) => k.wrote === c.wrote) ? ' Слово піде в картки.' : ''}</p>}
          </div>
        )}
        {corr.length === 0 && <div class="fb-clean"><Icon name="check" size={20} />Нових помилок немає.</div>}
        <div class="fb-bar cc-bar">
          <div class="cc-btns">
            <a class="btn outline" href={`#/corrected/${encodeURIComponent(base)}?tab=sample`}>Відкрити зразок</a>
            <a class="btn" href="#/">Готово</a>
          </div>
        </div>
      </main>
    </>
  );
}
