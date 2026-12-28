// Диктант: речення звучить голосом уроків Volta (або голосом телефона), учень пише від руки. Без звуку: «Подивись, закрий, напиши».
// Макет GDictation. Після останнього речення екран письма просить фото.
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../icons.jsx';
import { local, setLocal, useWakeLock } from '../hooks.js';
import { LOOK_SECONDS, PAUSE_MS, audioPaths, counted, dictLines, heard, runOf } from '../dictation.js';
import { dictAudio, treeSha } from '../data.js';
import { blobImage } from '../gh.js';
import { RATE, greekSupport, playFile, speak, stopSpeech } from '../speech.js';
import { stopTimer, timerOf } from './help.jsx';
import { Header, taskMeta, taskTitle } from './ui.jsx';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const dictRun = (t) => runOf(local(`dict.${t.id}`, null), dictLines(t).length);

const LOAD_WAIT = 8000; // довше на запис не чекаємо: далі голос телефона

// Записи всіх речень одразу, щоб між реченнями не чекати мережі. { ready, files: [{ normal, slow } | null] }
function useVoice(task) {
  const paths = audioPaths(task, dictAudio(task.id), treeSha);
  const key = paths.map((p) => (p ? treeSha(p.normal) + treeSha(p.slow) : '-')).join();
  const [state, setState] = useState({ ready: false, files: [] });
  useEffect(() => {
    let on = true;
    const urls = [];
    const load = async (path) => {
      const b = await blobImage(treeSha(path));
      const u = URL.createObjectURL(new Blob([b], { type: 'audio/mpeg' }));
      if (on) urls.push(u); else URL.revokeObjectURL(u);
      return u;
    };
    const files = paths.map(() => null);
    const all = Promise.all(paths.map(async (p, j) => { if (p) { const [normal, slow] = await Promise.all([load(p.normal), load(p.slow)]); files[j] = { normal, slow }; } }).map((x) => x.catch(() => {})));
    Promise.race([all, wait(LOAD_WAIT)]).then(() => on && setState({ ready: true, files }));
    return () => { on = false; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [key]);
  return state;
}

export function Dictation({ task, onDone }) {
  const lines = dictLines(task);
  const [run, setRun] = useState(() => dictRun(task));
  const [voice, setVoice] = useState('maybe');
  const [playing, setPlaying] = useState(false);
  const [left, setLeft] = useState(0); // скільки секунд речення ще видно
  const live = useRef(run);
  const turn = useRef(0); // номер прослуховування: старе не продовжується після «Далі» чи «Стоп»
  useWakeLock(true);
  const rec = useVoice(task);

  const save = (v) => { live.current = v; setLocal(`dict.${task.id}`, v); setRun(v); };
  const stop = () => { turn.current++; stopSpeech(); setPlaying(false); };
  const noVoice = () => { stop(); setVoice('no'); save({ ...live.current, mode: 'look' }); };

  // Голос телефона потрібен лише реченням без запису
  useEffect(() => {
    if (!rec.ready) return;
    if (rec.files.every(Boolean)) return setVoice('yes');
    let on = true;
    greekSupport().then((v) => { if (!on) return; if (v === 'no' && !rec.files.some(Boolean)) noVoice(); else setVoice(v === 'no' ? 'maybe' : v); });
    return () => { on = false; };
  }, [rec]);
  useEffect(() => () => { turn.current++; stopSpeech(); }, []);
  useEffect(() => {
    if (!left) return;
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  if (!lines.length) return <><Header title={taskTitle(task)} back="#/" /><main class="main"><div class="card muted">У цьому диктанті ще немає речень.</div></main></>;

  const startClock = () => { if (!timerOf(task.id)) setLocal(`timer.${task.id}`, { start: new Date().toISOString() }); };

  async function play(speeds) {
    stop();
    const my = turn.current;
    const text = lines[run.i].el;
    const file = rec.files[run.i];
    startClock();
    setPlaying(true);
    for (const [k, speed] of speeds.entries()) {
      if (k) await wait(PAUSE_MS);
      if (my !== turn.current) return;
      let r = file ? await playFile(file[speed]) : 'fail';
      if (my !== turn.current) return;
      if (r === 'fail') r = await speak(text, RATE[speed]);
      if (my !== turn.current) return;
      if (r === 'fail') return noVoice();
      if (r === 'stopped') break;
      save(counted(live.current, 'plays'));
    }
    setPlaying(false);
  }
  const look = () => { startClock(); save(counted(live.current, 'looks')); setLeft(LOOK_SECONDS); };
  const setMode = (mode) => { stop(); setLeft(0); save({ ...live.current, mode }); };
  const go = (i) => {
    stop();
    setLeft(0);
    if (i < lines.length) return save({ ...live.current, i });
    stopTimer(task.id);
    save({ ...live.current, done: true });
    onDone();
  };

  const audio = run.mode === 'audio';
  const ready = heard(run);
  return (
    <>
      <Header title={taskTitle(task)} meta={taskMeta(task)} back="#/" />
      <main class="main dict">
        <div class="dict-seg" aria-hidden="true">{lines.map((_, j) => <i class={j < run.i ? 'done' : j === run.i ? 'cur' : ''} />)}</div>
        <div class="dict-n">Речення {run.i + 1} з {lines.length}</div>
        <div class="dict-mid">
          {audio ? (
            <>
              <button class={`dict-play${playing ? ' on' : ''}`} onClick={() => (playing ? stop() : play(['normal', 'slow']))} disabled={!rec.ready} aria-label={playing ? 'Зупинити' : 'Прослухати'}>
                <svg width="40" height="40" viewBox="0 0 24 24" aria-hidden="true"><path d={playing ? 'M7 6h10v12H7z' : 'M8 5v14l11-7z'} fill="currentColor" /></svg>
              </button>
              <p>Слухай і пиши від руки в зошиті, з номером речення. Воно прозвучить двічі, вдруге повільніше.</p>
              <button class="btn outline" onClick={() => play(['slow'])} disabled={playing || !ready}>Ще раз повільніше</button>
            </>
          ) : (
            <>
              <div class={`dict-look${left ? ' open' : ''}`} lang={left ? 'el' : undefined} role="status">{left ? lines[run.i].el : ready ? 'Тепер напиши з пам’яті' : 'Речення сховане'}</div>
              <p>{left ? `Сховається за ${left} с` : `Подивись ${LOOK_SECONDS} секунд, запам’ятай, а тоді напиши від руки в зошиті, з номером речення.`}</p>
              <button class={`btn ${ready ? 'outline' : 'dark'}`} onClick={look} disabled={left > 0}>{ready ? 'Показати ще раз' : 'Показати речення'}</button>
            </>
          )}
        </div>
        {voice === 'no' ? (
          <div class="dict-note"><b>Звуку зараз немає.</b> Запис не завантажився, а грецького голосу на цьому пристрої немає. Тому речення показуються на {LOOK_SECONDS} секунд.</div>
        ) : audio ? (
          <div class="dict-note"><b>Без звуку?</b> Речення можна побачити на {LOOK_SECONDS} секунд, а потім написати з пам’яті. <button class="dict-link" onClick={() => setMode('look')}>Подивись, закрий, напиши</button></div>
        ) : (
          <div class="dict-note"><b>Можеш слухати?</b> <button class="dict-link" onClick={() => setMode('audio')}>Повернутися до диктанту зі звуком</button></div>
        )}
        <div class="actionbar dict-bar">
          {run.i > 0 && <button class="btn secondary" onClick={() => go(run.i - 1)}><Icon name="back" size={18} />Попереднє</button>}
          <button class="btn" onClick={() => go(run.i + 1)} disabled={!ready || left > 0}>{run.i + 1 < lines.length ? 'Наступне речення' : 'Готово, до фото'}</button>
        </div>
      </main>
    </>
  );
}
