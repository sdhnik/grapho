// Дані з grapho-data: дерево, завдання, відгуки, тексти. Знімок лежить в IndexedDB, тож застосунок
// відкривається й без мережі. JSON кешуються за sha і не завантажуються вдруге.
import { blobJson, getGh, readTree } from './gh.js';
import { kvGet, kvSet } from './idb.js';
import { correctedText } from './marks.js';
import { setReviewSource } from './status.js';
import { lockTime } from './schedule.js';

const WANT = /^(program\.json|state\/profile\.json|tasks\/[^/]+\.json|feedback\/[^/]+\.json|teacher\/[^/]+\.json|texts\/[^/]+\/text\.json|reading\/(tasks|results)\/[^/]+\.json|state\/cards-(?:new|archive)\.json|challenges\/[^/]+\.json|daily\/(?:results\/)?[^/]+\.json|daily\/audio\/[^/]+\/index\.json|sims\/[^/]+\.json|sims\/results\/[^/]+\.json|review\/[^/]+\.json|state\/cards-log\/[^/]+\/[^/]+\.json)$/;

let snap = { tree: {}, files: {}, at: null, error: null };
const listeners = new Set();
export const onData = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const emit = () => listeners.forEach((l) => l());
export const data = () => snap;

let loaded = null;
export function loadSnapshot() {
  if (!loaded)
    loaded = kvGet('snapshot')
      .then((s) => {
        if (s) snap = { ...s, error: null };
        emit();
      })
      .catch(() => {});
  return loaded;
}

let running = null;
export function refresh() {
  if (running) return running;
  running = (async () => {
    await loadSnapshot();
    if (!getGh().token) return;
    try {
      const tree = await readTree();
      const files = {};
      const jobs = [];
      for (const [path, sha] of Object.entries(tree)) {
        if (!WANT.test(path)) continue;
        const old = snap.files[path];
        if (old && old.sha === sha) files[path] = old;
        else jobs.push(blobJson(sha).then((d) => (files[path] = { sha, data: d })).catch((e) => console.warn(path, e)));
      }
      await Promise.all(jobs);
      snap = { tree, files, at: new Date().toISOString(), error: null };
      const sch = files['state/profile.json']?.data?.schedule;
      if (sch && sch.writing) localStorage.setItem('grapho.schedule', JSON.stringify(sch));
      kvSet('snapshot', snap).catch(() => {});
    } catch (e) {
      console.warn('оновлення', e);
      snap = { ...snap, error: { kind: e.kind || 'other', msg: e.message, at: new Date().toISOString() } };
    } finally {
      running = null;
      emit();
    }
  })();
  return running;
}

// ---- вибірки ----
const fileData = (path) => snap.files[path]?.data || null;
export const program = () => fileData('program.json');
export const profile = () => fileData('state/profile.json');
export const feedbackFor = (id) => fileData(`feedback/${id}.json`);
export const teacherFor = (id) => fileData(`teacher/${id}.json`);
export const textFor = (id) => fileData(`texts/${id}/text.json`);
// Чим користувався учень: з text.json (питає застосунок) або з відгуку (уточнено пізніше).
export const helpOf = (id) => feedbackFor(id)?.help?.kind || textFor(id)?.help || null;
export const pagesOf = (id) =>
  Object.keys(snap.tree)
    .filter((p) => p.startsWith(`texts/${id}/page-`))
    .sort((a, b) => parseInt(a.match(/page-(\d+)/)[1]) - parseInt(b.match(/page-(\d+)/)[1]))
    .map((p) => ({ path: p, sha: snap.tree[p] }));

// Завдання за порядком id (дата + номер); пілотні не показуємо.
// Правки викладача з погодження (review/<id>.json → edited) замінюють текст завдання.
export const reviewFor = (id) => fileData(`review/${id}.json`);
// Правка, збережена вже після межі змін (пт 15:00 для вихідних, час письма для інших днів), не застосовується.
const withReview = (t) => {
  const r = t && reviewFor(t.id);
  const e = r?.edited;
  if (!e) return t;
  const lock = lockTime(t);
  if (lock && r.saved_at && new Date(r.saved_at) > lock) return t;
  return { ...t, ...e, edited_by_teacher: true, edited_at: r.saved_at || null };
};
// Вівторкове завдання від руки лежить у daily/ (викладачці не йде), але далі це звичайний текст із відгуком.
export function tasks() {
  return Object.entries(snap.files)
    .filter(([p, f]) => p.startsWith('tasks/') || (/^daily\/[^/]+\.json$/.test(p) && f.data?.kind !== 'drill'))
    .map(([, f]) => withReview(f.data))
    .filter((t) => t && t.id && !t.pilot && t.kind !== 'sim')
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id));
}
// «Дописати й переписати»: чистовик — віртуальне завдання <id>-c на основі завдання з відгуком
const CLEAN_KINDS = ['message', 'minitext', 'letter'];
export const canClean = (t) => !!t && CLEAN_KINDS.includes(t.kind) && !t.clean_of;
export const cleanId = (id) => `${id}-c`;
export function taskById(id) {
  const t = withReview(fileData(`tasks/${id}.json`)) || fileData(`daily/${id}.json`);
  if (t || !id || !id.endsWith('-c')) return t;
  const base = fileData(`tasks/${id.slice(0, -2)}.json`) || fileData(`daily/${id.slice(0, -2)}.json`);
  if (!canClean(base)) return null;
  const { date, ...rest } = base;
  return {
    ...rest,
    id,
    code: `${base.code || base.id}-C`,
    clean_of: base.id,
    optional: true,
    title_uk: base.title_uk ? `Чистовик: ${base.title_uk}` : 'Чистовик',
    prefill: correctedText(feedbackFor(base.id)),
  };
}
// Короткі вправи (drill) і легкі дні; результати кожен пристрій пише у свій файл.
export const drills = () =>
  Object.entries(snap.files)
    .filter(([p]) => /^daily\/[^/]+\.json$/.test(p))
    .map(([, f]) => f.data)
    .filter((t) => t?.id && t.kind === 'drill')
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
export const drillById = (id) => fileData(`daily/${id}.json`);
export const drillResults = () =>
  Object.entries(snap.files)
    .filter(([p]) => p.startsWith('daily/results/'))
    .map(([, f]) => f.data)
    .filter((r) => r?.id);
// Озвучка диктанту: голос уроків Volta, записи готує GitHub Action у grapho-data.
export const dictAudio = (id) => fileData(`daily/audio/${id}/index.json`);
export const treeSha = (path) => snap.tree[path] || null;
export const diagnostic = () => tasks().find((t) => t.kind === 'diagnostic') || null;

// Читання
export const readingTasks = () =>
  Object.entries(snap.files)
    .filter(([p]) => p.startsWith('reading/tasks/'))
    .map(([, f]) => withReview(f.data))
    .filter((t) => t && t.id && !t.sim)
    .sort((a, b) => (a.date || '').localeCompare(b.date || '') || a.id.localeCompare(b.id));
export const readingTask = (id) => withReview(fileData(`reading/tasks/${id}.json`));
export const readingResults = (id) =>
  Object.entries(snap.files)
    .filter(([p]) => p.startsWith(`reading/results/${id}-`))
    .map(([, f]) => f.data)
    .filter(Boolean);

// ---- картки ----
// Симуляції: sims/<id>.json (дата, частини), письмо — tasks/<id>-A|B.json (kind sim), читання — reading/tasks/<id>-R1..4.
export const sims = () =>
  Object.entries(snap.files)
    .filter(([p]) => /^sims\/[^/]+\.json$/.test(p))
    .map(([, f]) => f.data)
    .filter((x) => x && x.id)
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
export const simById = (id) => fileData(`sims/${id}.json`);
export const simResults = (id) =>
  Object.entries(snap.files)
    .filter(([p]) => p.startsWith(`sims/results/${id}-`))
    .map(([, f]) => f.data)
    .filter(Boolean);
export const challengeFor = (week) => fileData(`challenges/${week}.json`);
export const cardsNew = () => fileData('state/cards-new.json') || [];
export const cardsArchive = () => fileData('state/cards-archive.json') || [];
// Журнали відповідей усіх пристроїв: state/cards-log/<пристрій>/<дата>.json → { device, date, answers }
export const cardLogs = () =>
  Object.entries(snap.files)
    .filter(([p]) => p.startsWith('state/cards-log/'))
    .map(([p, f]) => ({ path: p, ...(f.data || {}) }));
export const allFeedback = () =>
  Object.entries(snap.files)
    .filter(([p]) => /^feedback\/[^/]+\.json$/.test(p))
    .map(([, f]) => f.data)
    .filter(Boolean);

setReviewSource({ review: (id) => reviewFor(id), program: () => program() });
