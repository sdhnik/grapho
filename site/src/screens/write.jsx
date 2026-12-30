import { useEffect, useRef, useState } from 'preact/hooks';
import { Header, SyncNote, plural, taskMeta, taskTitle } from './ui.jsx';
import { Icon } from '../icons.jsx';
import { navReplace, useStore } from '../hooks.js';
import { taskById } from '../data.js';
import { enqueue } from '../queue.js';
import { compress } from '../photo.js';
import { DEVICE, BUILD, isPhone } from '../gh.js';
import { statusCtx } from '../ctx.js';
import { blankHref as blankLink, canPrint, isLocked, opensText, reviewOf, taskState } from '../status.js';
import { stripAccents } from '../greek.js';
import { local, setLocal } from '../hooks.js';
import { HandTimer, HelpSheet, stopTimer, timerSeconds } from './help.jsx';
import { asksHelp, levelOf } from '../levels.js';
import { dictLines, dictReport, isDictation } from '../dictation.js';
import { Dictation, dictRun } from './dictation.jsx';

// Бланк надруковано раніше, ніж викладач змінив завдання
export const reprint = (t) => { const p = local('printed', {})[t.code || t.id]; return !!(t.edited_at && p && p < t.edited_at); };
import { TypeSentences, TypeText, isTyped } from './type.jsx';

// Текст, який учень бачить: для «постав наголоси» без наголосів
export const shown = (t) =>
  t.kind === 'sentences'
    ? (t.items || []).map((it, i) => `${i + 1}. ${(it.prompts || []).join(' · ')}`).join('\n')
    : ['letter', 'message', 'minitext'].includes(t.kind)
      ? [t.prompt_el, ...(t.points_el || []).map((p) => `– ${p}`)].filter(Boolean).join('\n')
      : t.kind === 'accents'
        ? stripAccents(t.source_text)
        : t.source_text;

const LABEL = { copy: 'Текст для переписування', accents: 'Текст без наголосів', diagnostic: 'Текст-зразок', letter: 'Завдання', sentences: 'Підказки', message: 'Завдання', minitext: 'Завдання', dictation: 'Диктант' };
const HINT = {
  copy: 'Перепиши текст від руки, літера в літеру, з усіма наголосами.',
  accents: 'Перепиши текст на бланку від руки й постав наголоси. У кожному слові з двох і більше складів наголос є завжди.',
  diagnostic: 'Роздрукуй бланк D-01 (текст уже на ньому), перепиши текст від руки під ним і сфотографуй увесь аркуш.',
  letter: 'Напиши лист від руки на бланку й сфотографуй його.',
  sentences: 'Склади з підказок речення від руки на бланку: зміни форму слів, додай артиклі й прийменники. Потім сфотографуй.',
  message: 'Напиши повідомлення від руки на бланку й сфотографуй його.',
  minitext: 'Напиши короткий текст від руки на бланку й сфотографуй його.',
  dictation: 'Усі речення пройдено. Сфотографуй аркуш із диктантом.',
};

export function Write({ id, q }) {
  useStore();
  const task = taskById(id);
  const [pages, setPages] = useState([]); // [{ blob, url }]
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [showTr, setShowTr] = useState(false);
  const [ask, setAsk] = useState(false);
  const [, redraw] = useState(0); // диктант дійшов до фото
  const input = useRef();
  const started = useRef(new Date().toISOString());

  useEffect(() => () => pages.forEach((p) => URL.revokeObjectURL(p.url)), []);

  if (!task)
    return (
      <>
        <Header title="Завдання" back="#/" />
        <main class="main"><div class="card muted">Завдання не знайдено. Можливо, дані ще завантажуються.</div></main>
      </>
    );

  const state = taskState(id, statusCtx());
  if (state === 'open' && isLocked(task))
    return (
      <>
        <Header title={taskTitle(task)} back="#/" />
        <main class="main">
          <div class="card">
            <h2>{opensText(task)}</h2>
            {canPrint(task) ? (
              <>
                <p class="sub">Завдання відкривається лише у свій день письма. Бланк можна роздрукувати заздалегідь.</p>
                <a class="btn" style={{ marginTop: '12px' }} href={blankLink(task)} target={isPhone() ? undefined : '_blank'} rel="noopener"><Icon name="print" size={18} />Друк бланку</a>
              </>
            ) : (
              <p class="sub">{reviewOf(task)?.status === 'changes' ? `Коментар викладача: ${reviewOf(task).comment || 'без коментаря'}. Готую нову версію.` : 'Симуляції й листи без підказок спершу погоджує викладач. Посилання для викладача — у Практиці.'}</p>
            )}
          </div>
        </main>
      </>
    );
  if (state !== 'open')
    return (
      <>
        <Header title={taskTitle(task)} back="#/" />
        <main class="main">
          <div class="card">
            <h2>{state === 'feedback' ? 'Відгук уже готовий' : 'Уже надіслано'}</h2>
            <a class="btn" href={state === 'feedback' ? `#/feedback/${id}` : `#/sent/${id}`}>{state === 'feedback' ? 'Відкрити відгук' : 'Подивитися'}</a>
          </div>
        </main>
      </>
    );

  const dict = isDictation(task) ? dictRun(task) : null;
  if (dict && !dict.done) return <Dictation task={task} onDone={() => { scrollTo(0, 0); redraw((n) => n + 1); }} />;
  if (isTyped(task, q)) return task.kind === 'sentences' ? <TypeSentences task={task} /> : <TypeText task={task} />;
  const diag = task.kind === 'diagnostic';
  const blankHref = blankLink(task);

  async function addFiles(e) {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    if (!files.length) return;
    setErr(null);
    setBusy(true);
    try {
      const out = [];
      for (const f of files) {
        const blob = await compress(f);
        out.push({ blob, url: URL.createObjectURL(blob) });
      }
      stopTimer(id); // фото зроблено, отже письмо закінчено
      setPages((p) => [...p, ...out]);
    } catch (x) {
      console.warn(x);
      setErr('Не вдалося обробити фото. Спробуй ще раз.');
    } finally {
      setBusy(false);
    }
  }

  // «Повернути»: ще 90° за годинниковою стрілкою від уже збереженого фото
  async function rotate(i) {
    setBusy(true);
    try {
      const blob = await compress(pages[i].blob, { extra: 90, auto: false });
      URL.revokeObjectURL(pages[i].url);
      setPages((p) => p.map((x, j) => (j === i ? { blob, url: URL.createObjectURL(blob) } : x)));
    } finally {
      setBusy(false);
    }
  }

  function remove(i) {
    URL.revokeObjectURL(pages[i].url);
    setPages((p) => p.filter((_, j) => j !== i));
  }

  const trySend = () => (asksHelp(task) ? setAsk(true) : send(null));
  async function send(help) {
    setBusy(true);
    setErr(null);
    try {
      const now = new Date().toISOString();
      await enqueue({
        id,
        message: `Текст: ${id} (${pages.length} фото)`,
        pages: pages.map((p) => p.blob),
        text: {
          id,
          task: id,
          step: task.step,
          input: 'photo',
          ...(task.clean_of ? { clean_of: task.clean_of } : {}),
          pages: pages.map((_, i) => `page-${i + 1}.jpg`),
          started_at: started.current,
          ...(timerSeconds(stopTimer(id)) != null ? { write_seconds: timerSeconds(stopTimer(id)) } : {}),
          ...(levelOf(task) != null ? { level: levelOf(task) } : {}),
          ...(help ? { help } : {}),
          ...(dict ? { dictation: dictReport(dict) } : {}),
          submitted_at: now,
          device: DEVICE,
          app: BUILD,
        },
      });
      navReplace(`#/sent/${id}`);
    } catch (x) {
      console.warn(x);
      setErr('Не вдалося зберегти. Спробуй ще раз.');
      setBusy(false);
    }
  }

  const acc = accentStats(task.source_text || '');
  return (
    <>
      <Header title={taskTitle(task)} meta={taskMeta(task).replace('клавіатура', 'від руки')} back="#/" />
      <main class="main">
        <SyncNote />
        <div class="write-grid">
          <div>
            <p class="lead">{task.instructions_uk || HINT[task.kind] || ''}</p>
            <div class="source-card">
            <div class="source-label">{LABEL[task.kind] || 'Текст'}</div>
            {dict ? <p class="dict-after">{dictLines(task).length} {plural(dictLines(task).length, 'речення', 'речення', 'речень')}. Правильний текст побачиш у відгуку.</p> : <div class="source" lang="el">{shown(task)}</div>}
            <div class="chips">
              {task.kind === 'accents' && <span class="chip accent">{acc.count} наголосів</span>}
              {task.kind === 'accents' && acc.none.length > 0 && <span class="chip" lang="el">{acc.none.slice(0, 4).join(', ')} без наголосу</span>}
              {dict && <button class="chip" style={{ border: 0 }} onClick={() => { setLocal(`dict.${id}`, { ...dict, i: 0, done: false }); redraw((n) => n + 1); scrollTo(0, 0); }}><Icon name="sync" size={16} /> Послухати ще раз</button>}
              {task.translation_uk && !dict && (
                <button class="chip" style={{ border: 0 }} onClick={() => setShowTr(!showTr)} aria-expanded={showTr}>
                  <Icon name="translate" size={16} /> {showTr ? 'Сховати переклад' : 'Переклад'}
                </button>
              )}
            </div>
            {showTr && <p class="sub" style={{ marginTop: 0 }}>{task.translation_uk}</p>}
            </div>
            {(['message', 'minitext', 'sentences'].includes(task.kind) || task.clean_of) && (
              <div class="ty-mode ty-mode-hand" role="tablist">
                <span role="tab" aria-selected="true" class="on"><Icon name="pen" size={16} />Від руки</span>
                <a role="tab" href={`#/write/${encodeURIComponent(id)}?kbd=1`} onClick={(e) => { e.preventDefault(); navReplace(`#/write/${encodeURIComponent(id)}?kbd=1`); }}><Icon name="cards" size={16} />Клавіатура</a>
              </div>
            )}
            {task.tips_uk?.length > 0 && (
              <ol class="tips">{task.tips_uk.map((x) => <li>{x}</li>)}</ol>
            )}
          </div>
          <div class="write-panel">
            {reprint(task) && (
              <div class="reprint" role="status">
                <Icon name="warn" size={18} />
                <div><b>Викладач змінив завдання після друку</b><div>Надрукований бланк застарів: передрукуй його або пиши за текстом на екрані.</div></div>
                <a class="btn sm" href={blankHref} target={isPhone() ? undefined : '_blank'} rel="noopener"><Icon name="print" size={16} />Передрукувати</a>
              </div>
            )}
            {!dict && <HandTimer id={id} minutes={task.minutes || 15} stopped={pages.length > 0} />}
            <p class="panel-intro">{task.instructions_uk || HINT[task.kind] || ''}</p>
            {dict ? (
              <div class="steps">
                <div class="s"><span class="num on"><Icon name="check" size={16} width={2.6} /></span><div><b>Напиши під диктовку</b><div class="d">Зроблено.</div></div></div>
                <div class="s"><span class={`num${pages.length ? ' on' : ''}`}>{pages.length ? <Icon name="check" size={16} width={2.6} /> : '2'}</span><div><b>Сфотографуй</b><div class="d">Увесь аркуш рівно, при денному світлі.</div></div></div>
              </div>
            ) : (
            <div class="steps">
              <div class="s"><span class={`num${pages.length ? ' on' : ''}`}>{pages.length ? <Icon name="check" size={16} width={2.6} /> : '1'}</span><div><b>{diag ? 'Роздрукуй бланк D-01' : 'Візьми бланк'}</b><div class="d">{diag ? 'Текст уже надрукований зверху, під ним лінії для письма.' : 'Бланк з мітками по кутах або будь-який аркуш у лінію.'}</div></div></div>
              <div class="s"><span class={`num${pages.length ? ' on' : ''}`}>{pages.length ? <Icon name="check" size={16} width={2.6} /> : '2'}</span>{task.kind === 'sentences' ? (<div><b>Склади речення від руки</b><div class="d">Пиши номер перед кожним реченням. Зміни форму слів, додай артиклі й прийменники.</div></div>) : ['message', 'minitext'].includes(task.kind) ? (<div><b>Напиши від руки</b><div class="d">{task.words_range ? `${task.words_range[0]}–${task.words_range[1]} слів. ` : ''}Відповідай на всі пункти завдання.</div></div>) : task.kind === 'letter' ? (<div><b>Напиши лист від руки</b><div class="d">{task.words_range ? `${task.words_range[0]}–${task.words_range[1]} слів. ` : ''}Спершу розкажи вголос і накидай слова, потім пиши олівцем до кінця.</div></div>) : (<div><b>{task.kind === 'accents' ? 'Перепиши з наголосами' : 'Перепиши від руки'}</b><div class="d">Без поспіху й без таймера. Пиши кожне слово повністю{task.kind === 'accents' ? ' й одразу став наголос' : ', літера в літеру'}.</div></div>)}</div>
              <div class="s"><span class={`num${pages.length ? ' on' : ''}`}>{pages.length ? <Icon name="check" size={16} width={2.6} /> : '3'}</span><div><b>Сфотографуй</b><div class="d">Увесь аркуш рівно, при денному світлі. Можна кілька сторінок.</div></div></div>
            </div>
            )}
            {pages.length > 0 && (
              <div class="thumbs">
                {pages.map((p, i) => (
                  <div class="thumb">
                    <img src={p.url} alt={`Сторінка ${i + 1}`} />
                    <span class="n">{i + 1}</span>
                    <button class="rot" onClick={() => rotate(i)} disabled={busy} aria-label={`Повернути сторінку ${i + 1}`}><Icon name="sync" size={18} /></button>
                    <button onClick={() => remove(i)} aria-label={`Прибрати сторінку ${i + 1}`}><Icon name="trash" size={18} /></button>
                  </div>
                ))}
              </div>
            )}
            {err && <p class="error">{err}</p>}
            <input ref={input} type="file" accept="image/*" capture="environment" multiple hidden onChange={addFiles} />
            <div class="actionbar">
              {pages.length ? (
                <>
                  <button class="btn secondary" onClick={() => input.current.click()} disabled={busy}><Icon name="camera" size={18} />Ще фото</button>
                  <button class="btn" onClick={trySend} disabled={busy}><Icon name="send" size={18} />{busy ? 'Хвилинку…' : 'Надіслати'}</button>
                </>
              ) : (
                <>
                  {!dict && <a class="btn secondary" href={blankHref} target={isPhone() ? undefined : '_blank'} rel="noopener"><Icon name="print" size={18} /><span class="ph">Бланк</span><span class="pc">Роздрукувати бланк</span></a>}
                  <button class="btn" onClick={() => input.current.click()} disabled={busy}><Icon name="camera" size={18} />{busy ? 'Обробляю…' : 'Фото рукопису'}</button>
                </>
              )}
            </div>
            {ask && <HelpSheet onSend={(h) => send(h)} onBack={() => setAsk(false)} busy={busy} />}
            {!isPhone() && !pages.length && <p class="panel-note">Фото зручніше робити телефоном: відкрий це завдання там. На ПК можна вибрати готовий файл.</p>}
          </div>
        </div>
      </main>
    </>
  );
}

// Скільки слів з наголосом і які слова без нього (для підказки в «постав наголоси»)
export function accentStats(text) {
  const words = (text.normalize('NFC').match(/[\p{L}]+/gu) || []);
  const has = (w) => /[άέήίόύώΐΰΆΈΉΊΌΎΏ]/.test(w);
  const none = [...new Set(words.filter((w) => !has(w) && w.length > 1).map((w) => w.toLowerCase()))];
  return { count: words.filter(has).length, none };
}
