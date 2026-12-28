// Диктант: телефон вимовляє речення, учень пише від руки. Без звуку: «Подивись, закрий, напиши».
// Макет GDictation. Після останнього речення екран письма просить фото.
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../icons.jsx';
import { local, setLocal, useWakeLock } from '../hooks.js';
import { LOOK_SECONDS, PAUSE_MS, counted, dictLines, heard, runOf } from '../dictation.js';
import { RATE, greekSupport, speak, stopSpeech } from '../speech.js';
import { stopTimer, timerOf } from './help.jsx';
import { Header, taskMeta, taskTitle } from './ui.jsx';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const dictRun = (t) => runOf(local(`dict.${t.id}`, null), dictLines(t).length);

export function Dictation({ task, onDone }) {
  const lines = dictLines(task);
  const [run, setRun] = useState(() => dictRun(task));
  const [voice, setVoice] = useState('maybe');
  const [playing, setPlaying] = useState(false);
  const [left, setLeft] = useState(0); // скільки секунд речення ще видно
  const live = useRef(run);
  const turn = useRef(0); // номер прослуховування: старе не продовжується після «Далі» чи «Стоп»
  useWakeLock(true);

  const save = (v) => { live.current = v; setLocal(`dict.${task.id}`, v); setRun(v); };
  const stop = () => { turn.current++; stopSpeech(); setPlaying(false); };
  const noVoice = () => { stop(); setVoice('no'); save({ ...live.current, mode: 'look' }); };

  useEffect(() => {
    let on = true;
    greekSupport().then((v) => { if (!on) return; if (v === 'no') noVoice(); else setVoice(v); });
    return () => { on = false; turn.current++; stopSpeech(); };
  }, []);
  useEffect(() => {
    if (!left) return;
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  if (!lines.length) return <><Header title={taskTitle(task)} back="#/" /><main class="main"><div class="card muted">У цьому диктанті ще немає речень.</div></main></>;

  const startClock = () => { if (!timerOf(task.id)) setLocal(`timer.${task.id}`, { start: new Date().toISOString() }); };

  async function play(rates) {
    stop();
    const my = turn.current;
    const text = lines[run.i].el;
    startClock();
    setPlaying(true);
    for (const [k, rate] of rates.entries()) {
      if (k) await wait(PAUSE_MS);
      if (my !== turn.current) return;
      const r = await speak(text, rate);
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
              <button class={`dict-play${playing ? ' on' : ''}`} onClick={() => (playing ? stop() : play([RATE.normal, RATE.slow]))} aria-label={playing ? 'Зупинити' : 'Прослухати'}>
                <svg width="40" height="40" viewBox="0 0 24 24" aria-hidden="true"><path d={playing ? 'M7 6h10v12H7z' : 'M8 5v14l11-7z'} fill="currentColor" /></svg>
              </button>
              <p>Слухай і пиши від руки в зошиті, з номером речення. Воно прозвучить двічі, вдруге повільніше.</p>
              <button class="btn outline" onClick={() => play([RATE.slow])} disabled={playing || !ready}>Ще раз повільніше</button>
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
          <div class="dict-note"><b>Грецького голосу тут немає.</b> Тому речення показуються на {LOOK_SECONDS} секунд. Щоб слухати, відкрий диктант на телефоні або додай грецьку в налаштуваннях синтезу мовлення.</div>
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
