import { useEffect, useState } from 'preact/hooks';
import { Header, fmtDay, fmtTime, taskMeta, taskTitle } from './ui.jsx';
import { Icon } from '../icons.jsx';
import { local, setLocal, useStore } from '../hooks.js';
import { feedbackFor, pagesOf, taskById } from '../data.js';
import { blobImage } from '../gh.js';
import { groupKind, marks } from '../marks.js';

const CLS = { accent: 'm-accent', vocab: 'm-vocab', grammar: 'm-grammar', spelling: 'm-spelling', unsure: 'm-unsure' };
const NAMES = { accent: 'наголос', spelling: 'правопис', grammar: 'граматика', vocab: 'лексика' };
const DOT = { accent: '#E0A21B', spelling: '#1D5FA8', grammar: '#C4302B', vocab: '#7A3FB0' };

// Розшифровка з підсвіткою правок. Текст виводиться як текст, не як HTML.
function Transcript({ fb }) {
  const parts = marks(fb.transcript || '', fb.corrections || [], (fb.uncertain || []).map((u) => u.word));
  return (
    <div class="transcript" lang="el">
      {parts.map((p) => (p.kind ? <mark class={CLS[p.kind]} title={p.title}>{p.text}</mark> : p.text))}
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

function ScoreCard({ fb, counts }) {
  const s = fb.score || {};
  const big = s.percent !== undefined ? <>{s.percent}<small>%</small></> : s.points !== undefined ? <>{s.points}<small>/{s.max}</small></> : '—';
  return (
    <div class="scorecard">
      <div>
        <div class="big">{big}</div>
        <div class="cap">{s.percent !== undefined ? 'слів правильно' : 'бал'}</div>
      </div>
      <div class="rows">
        {s.total_words !== undefined && <div><span>Слів без помилок</span><span>{s.correct_words} з {s.total_words}</span></div>}
        {Object.entries(counts).map(([k, n]) => <div><span>{NAMES[k][0].toUpperCase() + NAMES[k].slice(1)}</span><span>{n} {n === 1 ? 'помилка' : n < 5 ? 'помилки' : 'помилок'}</span></div>)}
        {!Object.keys(counts).length && <div><span>Помилок</span><span>немає</span></div>}
      </div>
      {fb.summary_uk && <p>{fb.summary_uk}</p>}
    </div>
  );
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
  const counts = {};
  for (const c of fb.corrections || []) {
    const k = groupKind(c.group);
    counts[k] = (counts[k] || 0) + 1;
  }
  return (
    <>
      <Header title={`Відгук: ${taskTitle(task).replace(/^./, (c) => c.toLowerCase())}`} meta={`${taskMeta(task || {})}${fb.checked_at ? ` · ${fmtDay(fb.checked_at)} · ${fmtTime(fb.checked_at)}` : ''}`} back="#/" />
      <main class="main">
        <ScoreCard fb={fb} counts={counts} />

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
            {Object.entries(counts).map(([k, n]) => <span><i style={{ background: DOT[k] }} />{NAMES[k]} {n}</span>)}
            {(fb.uncertain || []).length > 0 && <span><i style={{ background: '#9AA3A6' }} />нерозбірливо {fb.uncertain.length}</span>}
          </div>
        </div>

        {(fb.cards || []).length > 0 && (
          <div class="card">
            <h2>Головне виправити</h2>
            {fb.cards.map((c) => (
              <div class="fix">
                <div class="group">{c.group[0].toUpperCase() + c.group.slice(1)}</div>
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
