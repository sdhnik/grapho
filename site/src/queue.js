// Черга надсилання: текст і фото чекають в IndexedDB, поки є інтернет і токен.
// Один запис = один коміт (усі сторінки й text.json разом).
import { commitFiles, textB64, toB64 } from './gh.js';
import { queueAll, queueDel, queuePut } from './idb.js';
import { refresh } from './data.js';

const listeners = new Set();
export const onQueue = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const emit = () => listeners.forEach((l) => l());

let items = [];
let state = { error: null, at: null };
export const queued = () => items;
export const queueState = () => state;

// Надіслані з цього пристрою: id → час (щоб показати «Надіслано» ще до того, як дерево оновиться)
export function sentLocal() {
  try {
    return JSON.parse(localStorage.getItem('grapho.sent')) || {};
  } catch {
    return {};
  }
}
function markSent(id, at) {
  localStorage.setItem('grapho.sent', JSON.stringify({ ...sentLocal(), [id]: at }));
}

export async function loadQueue() {
  try {
    items = await queueAll();
  } catch {
    items = [];
  }
  emit();
}

// item: { id, message, text (обʼєкт text.json), pages: [Blob] }
export async function enqueue(item) {
  const rec = { ...item, queuedAt: new Date().toISOString() };
  await queuePut(rec);
  markSent(item.id, rec.queuedAt);
  await loadQueue();
  flush();
}

let running = null;
export function flush() {
  if (running) return running;
  running = (async () => {
    await null;
    try {
      // while, а не копія списку: запис, доданий під час надсилання (бланк Б симуляції), іде одразу за попереднім
      while (items.length) {
        const it = items[0];
        if (!navigator.onLine) throw Object.assign(new Error('Немає інтернету'), { kind: 'net' });
        const files = [];
        for (let i = 0; i < (it.pages || []).length; i++) {
          const bytes = new Uint8Array(await it.pages[i].arrayBuffer());
          files.push({ path: `texts/${it.id}/page-${i + 1}.jpg`, b64: toB64(bytes) });
        }
        files.push({ path: `texts/${it.id}/text.json`, b64: textB64(JSON.stringify(it.text, null, 1) + '\n') });
        await commitFiles(files, it.message);
        await queueDel(it.id);
        items = items.filter((x) => x.id !== it.id);
        emit();
      }
      state = { error: null, at: new Date().toISOString() };
      refresh();
    } catch (e) {
      console.warn('черга', e);
      state = { error: { kind: e.kind || 'other', msg: e.message }, at: state.at };
    } finally {
      running = null;
      emit();
    }
  })();
  return running;
}
