// Сервер Γράφω на Cloudflare (worker/): нагадування в Telegram, викладач, журнал доставки.
import { DEVICE, getGh } from './gh.js';
import { local, setLocal } from './hooks.js';

// Адреса воркера; порожня, поки сервер не розгорнуто.
export const WORKER = typeof __WORKER__ !== 'undefined' ? __WORKER__ : '';
export const pushReady = () => !!WORKER;

async function call(path, body) {
  const r = await fetch(WORKER + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${getGh().token || ''}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`Сервер: ${r.status}`);
  return r.json();
}

// Push прибрано (рішення учня 27.12, на Android не спрацьовував): переносимо вибір нагадувань на сервер
// і знімаємо стару підписку з цього телефона. Раз на пристрій.
export async function dropPush() {
  if (!pushReady() || !getGh().token || local('pushDropped', false)) return;
  await call('/prefs', { prefs: local('reminders', { write: true, cards: true, feedback: true }) });
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.ready : null;
    const sub = reg && 'pushManager' in reg ? await reg.pushManager.getSubscription() : null;
    if (sub) { await sub.unsubscribe(); await call('/unsubscribe', { device: DEVICE }); }
  } catch {}
  setLocal('pushDropped', true);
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
