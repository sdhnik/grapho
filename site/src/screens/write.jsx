import { useEffect, useRef, useState } from 'preact/hooks';
import { Header, SyncNote, taskTitle } from './ui.jsx';
import { Icon } from '../icons.jsx';
import { useStore } from '../hooks.js';
import { taskById } from '../data.js';
import { enqueue } from '../queue.js';
import { compress } from '../photo.js';
import { DEVICE, BUILD, isPhone } from '../gh.js';
import { statusCtx } from '../ctx.js';
import { taskState } from '../status.js';
import { stripAccents } from '../greek.js';

// Текст, який учень бачить: для «постав наголоси» без наголосів
const shown = (t) => (t.kind === 'accents' ? stripAccents(t.source_text) : t.source_text);

const HINT = {
  copy: 'Перепиши текст від руки, літера в літеру, з усіма наголосами.',
  accents: 'Тут наголоси прибрано. Перепиши текст від руки й постав наголоси там, де вони потрібні.',
  diagnostic: 'Роздрукуй бланк D-01 (текст уже на ньому), перепиши текст від руки під ним і сфотографуй увесь аркуш.',
};

export function Write({ id }) {
  useStore();
  const task = taskById(id);
  const [pages, setPages] = useState([]); // [{ blob, url }]
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [showTr, setShowTr] = useState(false);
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

  const diag = task.kind === 'diagnostic';
  const blankHref = diag ? `#/blank?code=${encodeURIComponent(task.code || task.id)}` : '#/blank';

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
      setPages((p) => [...p, ...out]);
    } catch (x) {
      console.warn(x);
      setErr('Не вдалося обробити фото. Спробуй ще раз.');
    } finally {
      setBusy(false);
    }
  }

  function remove(i) {
    URL.revokeObjectURL(pages[i].url);
    setPages((p) => p.filter((_, j) => j !== i));
  }

  async function send() {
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
          pages: pages.map((_, i) => `page-${i + 1}.jpg`),
          started_at: started.current,
          submitted_at: now,
          device: DEVICE,
          app: BUILD,
        },
      });
      location.hash = `#/sent/${id}`;
    } catch (x) {
      console.warn(x);
      setErr('Не вдалося зберегти. Спробуй ще раз.');
      setBusy(false);
    }
  }

  return (
    <>
      <Header title={taskTitle(task)} back="#/" />
      <main class="main">
        <SyncNote />
        <div class="write-grid">
          <div>
            <div class="card">
              <div class="row" style={{ justifyContent: 'space-between' }}>
                <span class="pill">Крок {task.step ?? 1} · від руки</span>
                {task.translation_uk && (
                  <button class="btn ghost" onClick={() => setShowTr(!showTr)} aria-expanded={showTr}>
                    <Icon name="translate" size={20} /> Переклад
                  </button>
                )}
              </div>
              <p class="sub">{task.instructions_uk || HINT[task.kind] || ''}</p>
              <div class="source" lang="el">{shown(task)}</div>
              {showTr && <p class="sub" style={{ marginTop: '12px' }}>{task.translation_uk}</p>}
            </div>
          </div>
          <div>
            <div class="card">
              <div class="steps3">
                <div><b>1</b>{diag ? 'Бланк D-01' : 'Бланк або аркуш у лінію'}</div>
                <div><b>2</b>Пишеш від руки</div>
                <div><b>3</b>Фото всього аркуша</div>
              </div>
              <div class="row">
                <a class="btn secondary" href={blankHref} target={isPhone() ? undefined : '_blank'} rel="noopener">
                  <Icon name="print" size={20} /> Бланк
                </a>
                <button class="btn secondary" onClick={() => input.current.click()} disabled={busy}>
                  <Icon name="camera" size={20} /> {pages.length ? 'Ще сторінка' : 'Фото рукопису'}
                </button>
                <input ref={input} type="file" accept="image/*" capture="environment" multiple hidden onChange={addFiles} />
              </div>
              <p class="muted">Фотографуй при денному світлі, аркуш рівно й повністю в кадрі. Можна кілька сторінок.</p>
              {pages.length > 0 && (
                <div class="thumbs">
                  {pages.map((p, i) => (
                    <div class="thumb">
                      <img src={p.url} alt={`Сторінка ${i + 1}`} />
                      <span class="n">{i + 1}</span>
                      <button onClick={() => remove(i)} aria-label={`Прибрати сторінку ${i + 1}`}><Icon name="trash" size={18} /></button>
                    </div>
                  ))}
                </div>
              )}
              {err && <p class="error">{err}</p>}
              <button class="btn block" onClick={send} disabled={busy || !pages.length}>
                <Icon name="send" size={20} /> {busy ? 'Хвилинку…' : 'Надіслати на перевірку'}
              </button>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
