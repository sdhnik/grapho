import { useEffect, useState } from 'preact/hooks';
import { Header, taskTitle } from './ui.jsx';
import { Icon } from '../icons.jsx';
import { local, setLocal, useStore } from '../hooks.js';
import { feedbackFor, pagesOf, taskById } from '../data.js';
import { blobImage } from '../gh.js';
import { marks } from '../marks.js';

const CLS = { accent: 'm-accent', vocab: 'm-vocab', grammar: 'm-grammar' };

// Розшифровка з підсвіткою правок. Текст виводиться як текст, не як HTML.
function Transcript({ fb }) {
  const parts = marks(fb.transcript || '', fb.corrections || [], (fb.uncertain || []).map((u) => u.word));
  return (
    <div class="transcript" lang="el">
      {parts.map((p) => (p.kind ? <span class={p.kind === 'unsure' ? 'm-unsure' : CLS[p.kind]} title={p.title}>{p.text}</span> : p.text))}
    </div>
  );
}

function Photo({ page, i }) {
  const [url, setUrl] = useState(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    let u;
    blobImage(page.sha)
      .then((b) => setUrl((u = URL.createObjectURL(b))))
      .catch(() => {});
    return () => u && URL.revokeObjectURL(u);
  }, [page.sha]);
  if (!url) return <div class="thumb" />;
  return (
    <>
      <button class="thumb" style={{ border: 0, padding: 0, cursor: 'zoom-in' }} onClick={() => setFull(true)} aria-label={`Фото сторінки ${i + 1} на весь екран`}>
        <img src={url} alt="" />
      </button>
      {full && (
        <div class="photo-full" role="dialog" aria-label="Фото рукопису">
          <img src={url} alt={`Сторінка ${i + 1}`} />
          <button class="icon-btn" onClick={() => setFull(false)} aria-label="Закрити"><Icon name="cross" /></button>
        </div>
      )}
    </>
  );
}

function Score({ s }) {
  if (!s) return null;
  if (s.percent !== undefined)
    return (
      <div class="score"><b>{s.percent}%</b><span>правильних слів · {s.correct_words} з {s.total_words}</span></div>
    );
  if (s.points !== undefined)
    return <div class="score"><b>{s.points}</b><span>з {s.max}</span></div>;
  return null;
}

export function Feedback({ id }) {
  useStore();
  const fb = feedbackFor(id);
  const task = taskById(id);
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
  const pages = pagesOf(id);
  const diag = task?.kind === 'diagnostic';
  const cc = fb.content_card;
  return (
    <>
      <Header title={taskTitle(task)} back="#/" />
      <main class="main">
        <div class="hero">
          <div class="kicker">{diag ? 'Діагностика' : 'Відгук'}</div>
          <Score s={fb.score} />
          {fb.summary_uk && <p style={{ marginTop: '10px' }}>{fb.summary_uk}</p>}
        </div>

        {cc && (cc.length || cc.note || cc.missing_points?.length > 0) && (
          <div class="card">
            <h2>Зміст</h2>
            {cc.missing_points?.length > 0 && <p class="sub">Пропущено: {cc.missing_points.join('; ')}</p>}
            {cc.length && <p class="sub">{cc.length}</p>}
            {cc.note && <p class="sub">{cc.note}</p>}
          </div>
        )}

        <div class="card">
          <div class="row" style={{ justifyContent: 'space-between' }}>
            <h2>{pages.length ? 'Як прочитано рукопис' : 'Твій текст'}</h2>
          </div>
          {pages.length > 0 && <div class="thumbs">{pages.map((p, i) => <Photo page={p} i={i} />)}</div>}
          <Transcript fb={fb} />
          <div class="legend">
            <span class="m-grammar">граматика й правопис</span>
            <span class="m-accent">наголос</span>
            <span class="m-vocab">лексика</span>
            {(fb.uncertain || []).length > 0 && <span class="m-unsure">нерозбірливо</span>}
          </div>
        </div>

        {(fb.cards || []).length > 0 && (
          <div class="card">
            <h2>Головне виправити</h2>
            {fb.cards.map((c) => (
              <div class="fix">
                <div class="group">{c.group}</div>
                <div class="pair" lang="el"><s>{c.wrote}</s> → <ins>{c.correct}</ins></div>
                {c.rule_uk && <div class="sub small">{c.rule_uk}</div>}
              </div>
            ))}
          </div>
        )}

        {(fb.corrections || []).length > (fb.cards || []).length && (
          <div class="card">
            <h2>Усі виправлення</h2>
            {fb.corrections.map((c) => (
              <div class="fix">
                <div class="pair" lang="el" style={{ fontSize: '16px' }}><s>{c.wrote}</s> → <ins>{c.correct}</ins> <span class="group">· {c.group}</span></div>
              </div>
            ))}
          </div>
        )}

        {fb.model_text && (
          <div class="card">
            <h2>{diag || task?.kind === 'copy' || task?.kind === 'accents' ? 'Як має бути' : 'Зразок'}</h2>
            <div class="source" lang="el" style={{ fontSize: '18px' }}>{fb.model_text}</div>
          </div>
        )}
      </main>
    </>
  );
}
