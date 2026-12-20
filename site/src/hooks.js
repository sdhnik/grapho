import { useEffect, useState } from 'preact/hooks';
import { onData } from './data.js';
import { onQueue } from './queue.js';
import { onToken } from './gh.js';

// Перемалювати компонент, коли змінились дані, черга чи токен.
export function useStore() {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set((n) => n + 1);
    const offs = [onData(f), onQueue(f), onToken(f)];
    return () => offs.forEach((o) => o());
  }, []);
}

export function useHash() {
  const [hash, setHash] = useState(location.hash || '#/');
  const [, setTick] = useState(0);
  useEffect(() => {
    const f = () => {
      setHash(location.hash || '#/');
      setTick((n) => n + 1); // перемалювати й тоді, коли адреса та сама (кінець першого запуску)
      scrollTo(0, 0);
    };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return hash;
}

// Локальні позначки, які не йдуть у репозиторій (переглянуті відгуки тощо)
export function local(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(`grapho.${key}`)) ?? fallback;
  } catch {
    return fallback;
  }
}
export const setLocal = (key, v) => localStorage.setItem(`grapho.${key}`, JSON.stringify(v));
