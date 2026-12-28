// Невеликі записи в grapho-data (спроби «Виправ сам», «Не погоджуюсь», «Прочитано не так»).
// Чекають у localStorage, поки є інтернет і токен.
import { commitFiles, textB64 } from './gh.js';

const KEY = 'grapho.outbox';
const read = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || [];
  } catch {
    return [];
  }
};
const write = (v) => localStorage.setItem(KEY, JSON.stringify(v));

// Той самий шлях замінює попередній запис (журнал спроб пишеться цілим файлом).
export function putOut(path, data, message) {
  write([...read().filter((x) => x.path !== path), { path, data, message }]);
  flushOut();
}

let running = null;
export function flushOut() {
  if (running) return running;
  running = (async () => {
    await null;
    try {
      // Цикл: відповідь, записана під час надсилання, іде наступним комітом, а не чекає нового відкриття застосунку
      for (;;) {
        const items = read();
        if (!items.length || !navigator.onLine) return;
        await commitFiles(items.map((x) => ({ path: x.path, b64: textB64(JSON.stringify(x.data, null, 1) + '\n') })), items.length === 1 ? items[0].message : `Відгук: ${items.length} записи`);
        const done = new Set(items.map((x) => x.path + JSON.stringify(x.data)));
        write(read().filter((x) => !done.has(x.path + JSON.stringify(x.data))));
      }
    } catch (e) {
      console.warn('outbox', e);
    } finally {
      running = null;
    }
  })();
  return running;
}
