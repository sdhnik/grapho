// Сповіщення на телефоні через сервер Γράφω на Cloudflare (worker/).
import { DEVICE, getGh, isPhone } from './gh.js';
import { local } from './hooks.js';

// Адреса воркера; порожня, поки сервер не розгорнуто.
export const WORKER = typeof __WORKER__ !== 'undefined' ? __WORKER__ : '';
export const pushReady = () => !!WORKER && typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window;

const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

async function call(path, body) {
  const r = await fetch(WORKER + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${getGh().token || ''}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`Сервер: ${r.status}`);
  return r.json();
}

// Підписати цей телефон (або оновити вибір нагадувань). Мовчки нічого не робить на ПК і без дозволу.
export async function syncPush() {
  if (!pushReady() || !isPhone() || Notification.permission !== 'granted' || !getGh().token) return false;
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { key } = await call('/vapid');
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(key) });
  }
  const prefs = local('reminders', { write: true, cards: true, feedback: true });
  await call('/subscribe', { device: DEVICE, sub: sub.toJSON(), prefs });
  return true;
}

export const testPush = (samples) => call('/test', { device: DEVICE, samples });
// Які нагадування надсилати (Telegram, рішення учня 27.12)
export const savePrefs = (prefs) => call('/prefs', { prefs });

// Посилання для викладача на один текст (14 днів). revoke — ключ попереднього, щоб його скасувати.
export const shareText = (id, revoke, tg = false) => call('/share', { id, revoke, tg });
export const revokeShare = (key) => call('/revoke', { key });

// Посилання для викладача на погодження кількох завдань (21 день).
export const reviewLink = (ids) => call('/review', { ids });

// Telegram-бот для викладача: стан, одноразове запрошення, відключення, надіслати зараз.
export const tgStatus = () => call('/tg/status');
export const pushLog = () => call('/push/log');
export const tgMe = () => call('/tg/me');
export const tgMeLink = () => call('/tg/me', {});
export async function tgMeForget() {
  const r = await fetch(WORKER + '/tg/me', { method: 'DELETE', headers: { authorization: `Bearer ${getGh().token || ''}` } });
  if (!r.ok) throw new Error(`Сервер: ${r.status}`);
}
export const tgInvite = () => call('/tg/invite', {});
export const tgTestInvite = () => call('/tg/invite?test=1', {});
export const tgForget = () => call('/tg/forget', {});
export const tgSend = () => call('/tg/send', {});
