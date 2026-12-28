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

// Історія переходів у межах застосунку (sessionStorage), щоб «Назад» вів на екран, з якого прийшли.
const NAV = 'grapho.nav';
const navStack = () => { try { return JSON.parse(sessionStorage.getItem(NAV)) || []; } catch { return []; } };
const saveNav = (st) => sessionStorage.setItem(NAV, JSON.stringify(st.slice(-30)));
function trackNav() {
  const h = location.hash || '#/';
  const st = navStack();
  if (st[st.length - 1] === h) return;
  if (st[st.length - 2] === h) st.pop();
  else st.push(h);
  saveNav(st);
}
trackNav();
// Перехід із заміною поточного екрана (напр. письмо → «Надіслано»): письмо не лишається в історії.
export function navReplace(hash) {
  const st = navStack();
  st[Math.max(0, st.length - 1)] = hash;
  saveNav(st);
  history.replaceState(history.state, '', hash);
  dispatchEvent(new HashChangeEvent('hashchange'));
}
// «Назад»: на попередній екран застосунку, а якщо його немає (відкрито за посиланням) — на fallback.
export function goBack(fallback = '#/') {
  if (navStack().length > 1) history.back();
  else location.hash = fallback;
}

export function useHash() {
  const [hash, setHash] = useState(location.hash || '#/');
  const [, setTick] = useState(0);
  useEffect(() => {
    const f = () => {
      trackNav();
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

// Екран не гасне під час відліку симуляції й диктанту.
export function useWakeLock(on) {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return;
    let lock = null;
    navigator.wakeLock.request('screen').then((l) => (lock = l)).catch(() => {});
    return () => lock?.release?.();
  }, [on]);
}
