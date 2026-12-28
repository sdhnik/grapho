// Звук диктанту: запис голосу з уроків Volta, а коли його немає — грецький голос самого пристрою (speechSynthesis).
export const RATE = { normal: 0.9, slow: 0.65 };
const START_WAIT = 4000; // скільки чекати, поки голос почне: мережеві голоси озиваються не одразу

export const isGreek = (v) => /^el([-_]|$)/i.test(v?.lang || '');
export const greekVoice = (voices) => (voices || []).find(isGreek) || null;

// Список голосів у Chrome спершу порожній і приходить подією.
function voices() {
  const s = globalThis.speechSynthesis;
  if (!s) return Promise.resolve([]);
  const now = s.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((done) => {
    const end = () => { clearTimeout(t); s.removeEventListener?.('voiceschanged', end); done(s.getVoices()); };
    const t = setTimeout(end, 1500);
    s.addEventListener?.('voiceschanged', end);
  });
}

// 'yes' — грецький голос є; 'no' — точно немає; 'maybe' — браузер не дав списку, видно буде лише під час спроби.
export async function greekSupport() {
  if (!globalThis.speechSynthesis) return 'no';
  const list = await voices();
  return greekVoice(list) ? 'yes' : list.length ? 'no' : 'maybe';
}

// Один програвач на всі записи: після першого натискання браузер дозволяє йому грати й далі.
let player = null;
let endFile = null;
export function playFile(url) {
  stopSpeech();
  player ||= new Audio();
  return new Promise((done) => {
    endFile = (r) => {
      endFile = null;
      player.onended = player.onerror = null;
      player.pause();
      done(r);
    };
    player.onended = () => endFile?.('ok');
    player.onerror = () => endFile?.('fail');
    player.src = url;
    player.play().catch(() => endFile?.('fail'));
  });
}

let current = null; // тримаємо посилання: інакше Chrome може прибрати фразу з пам'яті, не договоривши
export function stopSpeech() {
  current = null;
  endFile?.('stopped');
  globalThis.speechSynthesis?.cancel();
}

// Вимовити фразу: 'ok' — договорено, 'stopped' — перервано, 'fail' — голос не озвався.
export function speak(text, rate = RATE.normal) {
  const s = globalThis.speechSynthesis;
  if (!s) return Promise.resolve('fail');
  stopSpeech();
  return new Promise((done) => {
    const u = new SpeechSynthesisUtterance(text);
    current = u;
    u.lang = 'el-GR';
    u.rate = rate;
    const v = greekVoice(s.getVoices());
    if (v) u.voice = v;
    const end = (r) => { clearTimeout(t); done(current === u ? r : 'stopped'); };
    const t = setTimeout(() => { end('fail'); if (current === u) stopSpeech(); }, START_WAIT);
    u.onstart = () => clearTimeout(t);
    u.onend = () => end('ok');
    u.onerror = (e) => end(['canceled', 'interrupted'].includes(e.error) ? 'stopped' : 'fail');
    s.speak(u);
  });
}
