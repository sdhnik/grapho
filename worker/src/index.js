// Сервер Γράφω на Cloudflare: сповіщення на телефон (і далі — сторінка викладача).
// Дані читає з приватного grapho-data токеном GRAPHO_DATA_TOKEN (секрет воркера).
import { isWorkday, lockDay, workdayOnOrBefore } from './holidays.js';
import { sendPush, vapidKeys } from './push.js';
import { dueNotices } from './notices.js';
import { createShare, getShare, gone, newKey, page, scaleFor } from './teacher.js';
import { DEMO, createReview, editableField, getReview, needsReview, reviewPage, studentTitle } from './review.js';
import { botName, createInvite, getStudent, getTeacher, gradeMessage, handleUpdate, hasBot, hookSecret, reminderMessage, reviewMessage, tg } from './tg.js';
import { nicosia } from './notices.js';

const ORIGIN = 'https://grapho.sdhnik.workers.dev';

const REPO = 'sdhnik/grapho-data';
const ORIGINS = ['https://sdhnik.github.io', 'http://localhost:4173', 'http://localhost:5173'];

const cors = (req) => {
  const o = req.headers.get('origin');
  return ORIGINS.includes(o) ? { 'access-control-allow-origin': o, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS', vary: 'origin' } : {};
};
const json = (req, data, status = 200) => Response.json(data, { status, headers: cors(req) });

export async function gh(env, path, token = env.GRAPHO_DATA_TOKEN) {
  const r = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'grapho-worker' },
  });
  if (!r.ok) throw new Error(`GitHub ${r.status} ${path}`);
  return r.json();
}

// Хто кличе сервер: власник застосунку з чинним токеном до grapho-data (перевірка кешується на добу).
async function authorized(req, env) {
  const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!t) return false;
  const h = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))).map((b) => b.toString(16).padStart(2, '0')).join('');
  if (await env.KV.get(`auth:${h}`)) return true;
  try {
    await gh(env, '', t);
    await env.KV.put(`auth:${h}`, '1', { expirationTtl: 86400 });
    return true;
  } catch {
    return false;
  }
}

async function subscribers(env) {
  const out = [];
  let cursor;
  do {
    const page = await env.KV.list({ prefix: 'sub:', cursor });
    for (const k of page.keys) {
      const v = await env.KV.get(k.name, 'json');
      if (v) out.push({ key: k.name, ...v });
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return out;
}

// Надіслати всім пристроям, у яких увімкнено цей тип сповіщень.
const APP = 'https://sdhnik.github.io/grapho/';
// Дубль у Telegram учня, якщо телефон не підтвердить отримання за 5 хв (рішення учня 24.12)
async function withAck(env, data) {
  // ack-номер є завжди (для журналу «телефон підтвердив»); у чергу дубля — лише якщо підключено Telegram учня
  const d = { ...data, ack: newKey() };
  const student = hasBot(env) ? await getStudent(env) : null;
  if (!student) return { ...d, noTg: true };
  // Кожне сповіщення — окремий ключ: спільний масив губив записи, коли кілька запусків писали його одночасно,
  // а підтвердження з телефона приходило в інший вузол Cloudflare раніше, ніж туди доходив новий запис (26.12).
  await env.KV.put(`pend:${d.ack}`, JSON.stringify({ id: d.ack, t: Date.now(), title: d.title, body: d.body, url: d.url }), { expirationTtl: 3600 });
  // Позначка «є що перевірити»: щохвилинний запуск читає лише її, а list робить тільки коли настав час.
  // Без неї list ішов щохвилини (1440 на добу) і впирався в безкоштовний ліміт 1000 list на добу (27.12).
  await env.KV.put('pendnext', String(Date.now() + 5 * 60e3), { expirationTtl: 7200 });
  return d;
}

// Журнал сповіщень учня (рішення 24.12): надіслано сервером → телефон підтвердив → дубль у Telegram.
async function pushLogAdd(env, entry) {
  const hist = ((await env.KV.get('push:log', 'json')) || []).slice(-59);
  hist.push(entry);
  await env.KV.put('push:log', JSON.stringify(hist));
}
async function pushLogPatch(env, id, patch) {
  const hist = (await env.KV.get('push:log', 'json')) || [];
  const e = hist.find((x) => x.id === id);
  if (!e) return;
  Object.assign(e, patch);
  await env.KV.put('push:log', JSON.stringify(hist));
}

async function broadcast(env, kind, data) {
  const keys = await vapidKeys(env.KV);
  let sent = 0;
  const log = [];
  data = await withAck(env, data);
  for (const s of await subscribers(env)) {
    if (s.prefs && s.prefs[kind] === false) continue;
    const st = await sendPush(s.sub, data, keys).catch(() => 0);
    if (st === 404 || st === 410) await env.KV.delete(s.key);
    else if (st >= 200 && st < 300) sent++;
    log.push({ dev: s.key.slice(4, 12), st });
  }
  // Журнал останніх сповіщень: коли сервер справді надіслав і що відповів сервіс сповіщень
  await pushLogAdd(env, { id: data.ack, at: new Date().toISOString(), title: data.title, body: data.body || null, tg: !data.noTg, log });
  // Сервіс сповіщень не прийняв жодного — дубль у Telegram одразу, без 5 хв очікування
  if (!sent && !data.noTg) {
    await env.KV.delete(`pend:${data.ack}`);
    await tgFallback(env, { id: data.ack, title: data.title, body: data.body, url: data.url });
  }
  return sent;
}

// Запис JSON у grapho-data (створює або оновлює файл).
async function putJson(env, path, data, message) {
  let sha;
  try {
    sha = (await gh(env, `/contents/${path}`)).sha;
  } catch {}
  const bytes = new TextEncoder().encode(JSON.stringify(data, null, 1) + '\n');
  const content = btoa(String.fromCharCode(...bytes));
  const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${env.GRAPHO_DATA_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'grapho-worker', 'content-type': 'application/json' },
    body: JSON.stringify({ message, content, sha }),
  });
  if (!r.ok) throw new Error(`GitHub PUT ${r.status}`);
}

const tryRead = (env, path) => readFile(env, path).catch(() => null);

async function teacher(req, env, url) {
  const [, , key, sub, n] = url.pathname.split('/');
  const share = await getShare(env.KV, key);
  if (!share) return gone();
  const id = share.id;
  if (sub === 'p') {
    const tree = await gh(env, '/git/trees/main?recursive=1');
    const pg = tree.tree.find((t) => t.path === `texts/${id}/page-${+n}.jpg`);
    if (!pg) return new Response('', { status: 404 });
    const blob = await gh(env, `/git/blobs/${pg.sha}`);
    const bytes = Uint8Array.from(atob(blob.content.replace(/\n/g, '')), (c) => c.charCodeAt(0));
    return new Response(bytes, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=3600' } });
  }
  const task = await tryRead(env, `tasks/${id}.json`);
  if (req.method === 'POST') {
    const b = await req.json().catch(() => ({}));
    const sc = scaleFor(task || {});
    const score = Number(b.score);
    if (!(score >= 0 && score <= sc.max)) return Response.json({ error: 'score' }, { status: 400 });
    const wrong = Array.isArray(b.wrong) ? b.wrong.filter((x) => Number.isInteger(x)).slice(0, 50) : [];
    const at = new Date().toISOString();
    const prev = await tryRead(env, `teacher/${id}.json`);
    const comment = String(b.comment || '').slice(0, 2000);
    await putJson(env, `teacher/${id}.json`, { id, score, max: sc.max, comment, wrong_corrections: wrong, saved_at: at }, `Оцінка викладача: ${id}`);
    if (wrong.length) await putJson(env, `fixes/${id}-teacher-${at.replace(/[:.]/g, '-')}.json`, { id, kind: 'teacher_wrong', at, wrong_corrections: wrong }, `Викладач: хибні правки в ${id}`);
    // Сповіщення учню: викладач поставив або змінив оцінку (той самий перемикач, що й «Відгук готовий»).
    if (!prev || prev.score !== score || (prev.comment || '') !== comment) {
      const title = task?.title_uk || 'твій текст';
      await broadcast(env, 'feedback', { title: 'Оцінка викладача', body: `${score} / ${sc.max} · ${title}`, url: `#/feedback/${encodeURIComponent(id)}`, tag: `teacher-${id}` }).catch(() => 0);
    }
    return Response.json({ ok: true });
  }
  const tree = await gh(env, '/git/trees/main?recursive=1');
  const pages = tree.tree.filter((t) => t.path.startsWith(`texts/${id}/page-`) && t.path.endsWith('.jpg')).sort((a, b) => parseInt(a.path.split('page-')[1]) - parseInt(b.path.split('page-')[1]));
  const html = page({ key, share, task, fb: await tryRead(env, `feedback/${id}.json`), text: await tryRead(env, `texts/${id}/text.json`), pages, saved: await tryRead(env, `teacher/${id}.json`) });
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' } });
}

// Сторінка погодження завдань: GET — список завдань, POST — відповідь викладача на одне завдання.
async function reviewRoute(req, env, url) {
  const key = url.pathname.split('/')[2];
  if (key === 'demo') {
    if (req.method === 'POST') return Response.json({ ok: true, demo: true });
    return new Response(reviewPage({ key, ...DEMO, demo: true }), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
  }
  const review = await getReview(env.KV, key);
  if (!review) return gone();
  const load = async (id) => (await tryRead(env, `tasks/${id}.json`)) || (await tryRead(env, `reading/tasks/${id}.json`).then((t) => (t ? { ...t, reading: true } : null)));
  if (req.method === 'POST') {
    const b = await req.json().catch(() => ({}));
    if (!review.ids.includes(b.id) || !['approved', 'changes'].includes(b.status)) return Response.json({ error: 'bad' }, { status: 400 });
    const t = await load(b.id);
    if (!t) return Response.json({ error: 'gone' }, { status: 404 });
    // після години письма завдання вже використано як є (рішення учня 24.12)
    const [program, profile] = await Promise.all([tryRead(env, 'program.json'), tryRead(env, 'state/profile.json')]);
    if (taskStarted(t, new Date(), profile, program)) return Response.json({ error: 'started' }, { status: 409 });
    const f = editableField(t);
    const edited = f && typeof b.edited === 'string' && b.edited.trim() && b.edited.trim() !== String(t[f]).trim() ? { [f]: b.edited.trim().slice(0, 4000) } : null;
    // Правки викладача — це погодження з правками; «інше завдання» лише з поясненням і без правок.
    if (b.status === 'changes' && (edited || !String(b.comment || '').trim())) return Response.json({ error: edited ? 'edited' : 'reason' }, { status: 400 });
    const at = new Date().toISOString();
    await putJson(env, `review/${b.id}.json`, { id: b.id, status: b.status, comment: String(b.comment || '').slice(0, 2000), ...(edited ? { edited } : {}), saved_at: at }, `Викладач: ${b.status === 'approved' ? 'погоджено' : 'потрібні зміни'} ${b.id}`);
    const title = studentTitle(t) || b.id;
    await broadcast(env, 'feedback', { title: b.status === 'approved' ? 'Викладач погодив завдання' : 'Викладач просить змінити завдання', body: title, url: '#/practice', tag: `review-${b.id}` }).catch(() => 0);
    return Response.json({ ok: true });
  }
  const tasks = {};
  const saved = {};
  const started = {};
  const [program, profile] = await Promise.all([tryRead(env, 'program.json'), tryRead(env, 'state/profile.json')]);
  for (const id of review.ids) {
    tasks[id] = await load(id);
    saved[id] = await tryRead(env, `review/${id}.json`);
    started[id] = taskStarted(tasks[id], new Date(), profile, program);
  }
  return new Response(reviewPage({ key, review, tasks, saved, started }), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' } });
}

async function readFile(env, path) {
  const f = await gh(env, `/contents/${path}`);
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(f.content.replace(/\n/g, '')), (c) => c.charCodeAt(0))));
}

// Рішення учня 24.12: якщо до межі викладач не відповів, використовується наше завдання без змін, і після межі воно
// вже не змінюється. Межа: для чт — час письма (11:00); для сб і нд — пт 15:00 (тоді учень друкує бланки на вихідні);
// для інших днів — час письма з розкладу, а читання без години — кінець дня.
const HOLIDAY = (iso) => !isWorkday(iso) && dowOf2(iso) >= 1 && dowOf2(iso) <= 5;
const dowOf2 = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const hhmm = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
const shift = (iso, d) => { const x = new Date(`${iso}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
export const PRINT_AT = 15 * 60;
// четвер тижня (пн–нд) дати: з нього учень друкує бланки тижня
const thursdayIso = (iso) => shift(iso, 3 - ((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));
export function writingAt(t, profile, program) {
  if (!t?.date || t.reading) return null;
  const w = profile?.schedule?.writing || program?.writing_days || { 4: '11:00', 6: '15:00', 0: '15:00' };
  const dow = new Date(`${t.date}T12:00:00Z`).getUTCDay();
  const at = w[dow] ?? w[String(dow)];
  return at ? hhmm(at) : null;
}
export function lockAt(t, profile, program) {
  if (!t?.date) return null;
  const l = lockDay(t.date);
  if (l.weekend) return { date: l.date, minutes: PRINT_AT, weekend: true };
  const at = writingAt(t, profile, program);
  return { date: t.date, minutes: at ?? 24 * 60 };
}
// День нагадування викладачці: день межі, а якщо це вихідний — попередній робочий
export const remindDay = (t, profile, program) => { const l = lockAt(t, profile, program); return l && workdayOnOrBefore(l.date); };
export function taskStarted(t, now, profile, program) {
  const l = lockAt(t, profile, program);
  if (!l) return false;
  const nz = nicosia(now);
  return nz.date > l.date || (nz.date === l.date && nz.minutes >= l.minutes);
}

// Завдання, які чекають погодження викладача (найближчі, ще не виконані й не погоджені).
async function pendingReview(env, paths, read, tasks, program, now, profile) {
  const tr = program?.teacher_review;
  if (!tr?.from) return [];
  const today = nicosia(now).date;
  const readingPaths = paths.filter((p) => /^reading\/tasks\/[^/]+\.json$/.test(p));
  const reading = (await Promise.all(readingPaths.map((p) => read(p)))).filter(Boolean).map((t) => ({ ...t, reading: true }));
  const all = [...Object.values(tasks).filter(Boolean), ...reading].filter((t) => t.id && needsReview(t, tr) && (!t.date || t.date >= today));
  const done = (t) => (t.reading ? paths.some((p) => p.startsWith(`reading/results/${t.id}-`)) : paths.includes(`texts/${t.id}/text.json`));
  const out = [];
  for (const t of all) {
    if (done(t) || taskStarted(t, now, profile, program)) continue;
    const r = paths.includes(`review/${t.id}.json`) ? await read(`review/${t.id}.json`) : null;
    if (r?.status === 'approved' || r?.status === 'changes') continue;
    out.push({ ...t, resubmitted: r?.status === 'resubmitted', ver: r?.resubmitted_at || 'v1' });
  }
  return out.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
}

// Журнал повідомлень викладачці (рішення учня 24.12): що й коли бот надіслав і чи прийняв Telegram.
// Telegram не каже, чи повідомлення прочитано, тож журнал цього не обіцяє.
async function teacherSend(env, chat, kind, items, text) {
  const entry = { at: new Date().toISOString(), kind, items: (items || []).map((t) => ({ date: t.date || null, kind: t.kind || null, title: studentTitle(t) })) };
  try {
    await tg(env, 'sendMessage', { chat_id: chat, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
    entry.ok = true;
  } catch (e) {
    entry.ok = false;
    entry.error = String(e.message || e).slice(0, 200);
  }
  const log = (await env.KV.get('tg:log', 'json')) || [];
  log.unshift(entry);
  await env.KV.put('tg:log', JSON.stringify(log.slice(0, 60)));
  if (!entry.ok) throw new Error(entry.error);
}

// Надіслати викладачу в Telegram нові завдання на погодження (одне посилання на всі, що чекають).
// Перевірка учнем: те саме повідомлення, але з тестовою сторінкою /r/demo; нічого не позначає й не зберігає.
async function testReview(env, ctx, chat) {
  const { paths, read, tasks, program, now, profile } = ctx;
  const pending = await pendingReview(env, paths, read, tasks, program, now, profile);
  const items = pending.length ? pending : [{ date: null, kind: 'copy', id: 'demo' }];
  await tg(env, 'sendMessage', { chat_id: chat, text: reviewMessage(items, `${ORIGIN}/r/demo`, false) + '\n\n(Δοκιμή: ο σύνδεσμος ανοίγει δοκιμαστική σελίδα.)', parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
}

export async function autoReview(env, ctx, force = false) {
  if (!hasBot(env)) return 0;
  const teacher = await getTeacher(env);
  if (!teacher) return 0;
  const { paths, read, tasks, program, now, profile } = ctx;
  // Тижневий ритм (рішення учня 23.12): завдання тижня (пн–нд) ідуть викладачці одним повідомленням у понеділок
  // з 8:00; перероблені й пізно створені на поточний тиждень — одразу. Уночі (22–8) нічого не надсилаємо.
  const nz = nicosia(now);
  if (!force && (nz.minutes < 8 * 60 || nz.minutes >= 22 * 60 || HOLIDAY(nz.date))) return 0;
  const sun = new Date(`${nz.date}T12:00:00Z`);
  sun.setUTCDate(sun.getUTCDate() + ((7 - nz.dow) % 7));
  let weekEnd = sun.toISOString().slice(0, 10);
  // понеділок наступного тижня — офіційний вихідний: завдання того тижня йдуть сьогодні, у попередній робочий день
  const nextMon = shift(weekEnd, 1);
  if (!isWorkday(nextMon) && workdayOnOrBefore(nextMon) === nz.date) weekEnd = shift(weekEnd, 7);
  const pending = (await pendingReview(env, paths, read, tasks, program, now, profile)).filter((t) => t.resubmitted || !t.date || t.date <= weekEnd);
  const fresh = [];
  for (const t of pending) if (force || !(await env.KV.get(`rvsent:${t.id}:${t.ver}`))) fresh.push(t);
  if (!fresh.length) return 0;
  const { key } = await createReview(env.KV, pending.map((t) => t.id));
  await teacherSend(env, teacher.chat_id, 'review', pending, reviewMessage(pending, `${ORIGIN}/r/${key}`, fresh.length < pending.length));
  for (const t of fresh) await env.KV.put(`rvsent:${t.id}:${t.ver}`, '1', { expirationTtl: 60 * 86400 });
  await env.KV.put('tg:last', JSON.stringify({ at: now.toISOString(), ids: pending.map((t) => t.id) }));
  return fresh.length;
}

// Нагадування викладачці (рішення учня 24.12, замість середи): у понеділок вона отримує завдання тижня, а якщо
// завдання досі без відповіді — одне нагадування о 9:00 у день його межі: чт — про четвергове, пт — про суботнє й недільне.
export async function remindReview(env, ctx) {
  if (!hasBot(env)) return 0;
  const { paths, read, tasks, program, now, profile } = ctx;
  const nz = nicosia(now);
  if (nz.minutes < 9 * 60 || nz.minutes >= 22 * 60 || !isWorkday(nz.date)) return 0;
  if (await env.KV.get(`tgremind:${nz.date}`)) return 0;
  const teacher = await getTeacher(env);
  if (!teacher) return 0;
  const pending = (await pendingReview(env, paths, read, tasks, program, now, profile)).filter((t) => remindDay(t, profile, program) === nz.date && !taskStarted(t, now, profile, program));
  if (!pending.length) return 0;
  await env.KV.put(`tgremind:${nz.date}`, 'sent', { expirationTtl: 8 * 86400 });
  const first = pending.map((t) => lockAt(t, profile, program)).sort((a, b) => a.date.localeCompare(b.date) || a.minutes - b.minutes)[0];
  const DAY_EL = ['την Κυριακή', 'τη Δευτέρα', 'την Τρίτη', 'την Τετάρτη', 'την Πέμπτη', 'την Παρασκευή', 'το Σάββατο'];
  const hm = first.minutes < 24 * 60 ? `${Math.floor(first.minutes / 60)}:${String(first.minutes % 60).padStart(2, '0')}` : null;
  const until = hm && (first.date === nz.date ? hm : `${DAY_EL[new Date(`${first.date}T12:00:00Z`).getUTCDay()]} ${hm}`);
  const { key } = await createReview(env.KV, pending.map((t) => t.id));
  await teacherSend(env, teacher.chat_id, 'remind', pending, reminderMessage(pending, `${ORIGIN}/r/${key}`, until));
  return pending.length;
}

// Пт 15:00 (рішення учня 24.12): завдання вихідних більше не змінюються — сповіщення учню, що час друкувати бланки,
// якщо хоч одне з них викладачка не погодила або відповіла вже з четверга (надрукований у чт бланк міг застаріти).
export async function printNotice(env, ctx) {
  const { paths, read, tasks, now } = ctx;
  const nz = nicosia(now);
  if (nz.minutes < PRINT_AT || nz.minutes >= PRINT_AT + 60) return 0;
  if (await env.KV.get(`once:print:${nz.date}`)) return 0;
  const hand = Object.values(tasks).filter((t) => t && t.date > nz.date && lockDay(t.date).weekend && lockDay(t.date).date === nz.date && !t.pilot && !t.sample && (t.mode || 'hand') !== 'keyboard' && !paths.includes(`texts/${t.id}/text.json`));
  const thu = `${thursdayIso(hand[0]?.date || nz.date)}T00:00:00+02:00`;
  const need = [];
  for (const t of hand) {
    const r = paths.includes(`review/${t.id}.json`) ? await read(`review/${t.id}.json`) : null;
    if (r?.status !== 'approved' || (r.saved_at && r.saved_at >= new Date(thu).toISOString())) need.push(t);
  }
  await env.KV.put(`once:print:${nz.date}`, '1', { expirationTtl: 3 * 86400 });
  if (!need.length) return 0;
  const names = hand.sort((a, b) => a.date.localeCompare(b.date)).map((t) => studentTitle(t) || t.id).join(', ');
  await broadcast(env, 'write', { title: 'Час друкувати бланки', body: `На вихідні: ${names}. Завдання вже не зміняться.`, url: '#/practice', tag: `print-${nz.date}` });
  return need.length;
}

// Дубль сповіщення в Telegram учня з позначкою в журналі.
async function tgFallback(env, x) {
  const student = await getStudent(env);
  if (!student) return;
  const esc = (v) => String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const err = await tg(env, 'sendMessage', { chat_id: student.chat_id, text: `🔔 <b>${esc(x.title)}</b>\n${esc(x.body)}\n\n${esc(APP + (x.url || '#/'))}`, parse_mode: 'HTML', link_preview_options: { is_disabled: true } }).then(() => null, (e) => String(e.message || e).slice(0, 200));
  await pushLogPatch(env, x.id, err ? { tgAt: new Date().toISOString(), tgOk: false, tgError: err } : { tgAt: new Date().toISOString(), tgOk: true });
}

// Щохвилини: непідтверджені сповіщення старші за 5 хв → у Telegram учня.
async function pendFallback(env) {
  const next = Number(await env.KV.get('pendnext'));
  if (!next || Date.now() < next) return;
  const { keys } = await env.KV.list({ prefix: 'pend:' });
  let later = 0;
  for (const k of keys) {
    const x = await env.KV.get(k.name, 'json');
    if (!x) continue;
    if (Date.now() - x.t < 5 * 60e3) { later = later ? Math.min(later, x.t + 5 * 60e3) : x.t + 5 * 60e3; continue; }
    await env.KV.delete(k.name);
    if (await env.KV.get(`ack:${x.id}`)) continue;
    await tgFallback(env, x);
  }
  // Ще є молодші за 5 хв — наступна перевірка в їхній час; інакше позначку прибираємо (нове сповіщення поставить її знову)
  if (later) await env.KV.put('pendnext', String(later), { expirationTtl: 7200 });
  else if (Number(await env.KV.get('pendnext')) === next) await env.KV.delete('pendnext');
}

async function sendLater(env) {
  const p = await env.KV.get('pushlater', 'json');
  if (!p || p.due > Date.now()) return;
  await env.KV.delete('pushlater');
  const s = await env.KV.get(`sub:${p.device}`, 'json');
  if (!s) return;
  const keys = await vapidKeys(env.KV);
  for (const [i, x] of p.list.entries()) {
    const d = await withAck(env, { ...x, tag: `later-${i}` });
    const st = await sendPush(s.sub, d, keys).catch(() => 0);
    await pushLogAdd(env, { id: d.ack, at: new Date().toISOString(), title: d.title, body: d.body || null, tg: !d.noTg, test: true, log: [{ dev: p.device.slice(0, 8), st }] });
  }
}

async function dataCtx(env, now = new Date()) {
  const tree = await gh(env, '/git/trees/main?recursive=1');
  const paths = tree.tree.filter((t) => t.type === 'blob').map((t) => t.path);
  const read = (p) => (paths.includes(p) ? readFile(env, p).catch(() => null) : null);
  const taskPaths = paths.filter((p) => /^tasks\/[^/]+\.json$/.test(p));
  const tasks = Object.fromEntries(await Promise.all(taskPaths.map(async (p) => [p.slice(6, -5), await read(p)])));
  return { paths, read, tasks, program: await read('program.json'), profile: await read('state/profile.json'), now };
}

// Раз на 15 хв: відгук готовий, час писати.
export async function tick(env, now = new Date()) {
  const ctx = await dataCtx(env, now);
  const { paths, tasks, program, profile } = ctx;
  const seen = await env.KV.get('seen-feedback', 'json');
  const notices = dueNotices({ paths, tasks, profile, program, seenFeedback: seen, now });
  for (const n of notices) {
    if (n.once && (await env.KV.get(`once:${n.once}`))) continue;
    await broadcast(env, n.kind, n.data);
    if (n.once) await env.KV.put(`once:${n.once}`, '1', { expirationTtl: 3 * 86400 });
  }
  const fbIds = paths.filter((p) => /^feedback\/[^/]+\.json$/.test(p)).map((p) => p.slice(9, -5));
  // Пишемо лише коли список змінився: безкоштовний ліміт — 1000 записів на добу
  if (JSON.stringify(fbIds) !== JSON.stringify(seen)) await env.KV.put('seen-feedback', JSON.stringify(fbIds));
  await autoReview(env, ctx).catch((e) => console.warn('autoReview', e.message));
  await remindReview(env, ctx).catch((e) => console.warn('remindReview', e.message));
  await printNotice(env, ctx).catch((e) => console.warn('printNotice', e.message));
  return notices.length;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors(req) });
    if (url.pathname === '/health') return json(req, { ok: true, version: 3, data: !!env.GRAPHO_DATA_TOKEN, bot: hasBot(env) });
    if (url.pathname === '/vapid') return json(req, { key: (await vapidKeys(env.KV)).pub });

    if (url.pathname === '/subscribe' && req.method === 'POST') {
      if (!(await authorized(req, env))) return json(req, { error: 'auth' }, 401);
      const b = await req.json();
      if (!b.device || !b.sub?.endpoint || !b.sub?.keys) return json(req, { error: 'bad' }, 400);
      await env.KV.put(`sub:${b.device}`, JSON.stringify({ sub: b.sub, prefs: b.prefs || {}, at: new Date().toISOString() }));
      return json(req, { ok: true });
    }
    if (url.pathname === '/unsubscribe' && req.method === 'POST') {
      if (!(await authorized(req, env))) return json(req, { error: 'auth' }, 401);
      const b = await req.json();
      await env.KV.delete(`sub:${b.device}`);
      return json(req, { ok: true });
    }
    if (url.pathname === '/ack' && req.method === 'POST') {
      // Телефон підтверджує отримання (з service worker; id випадковий і живе до години)
      const b = await req.json().catch(() => ({}));
      if (!b.id || !/^[A-Za-z0-9]{8,32}$/.test(b.id)) return json(req, { ok: false }, 400);
      // Окремий ключ: запис у журналі в цьому вузлі може бути ще не видно, а ключ точно дійде до перевірки через 5 хв
      const at = new Date().toISOString();
      await env.KV.put(`ack:${b.id}`, at, { expirationTtl: 2 * 86400 });
      await pushLogPatch(env, b.id, { ackAt: at });
      return json(req, { ok: true });
    }
    if (url.pathname === '/tg/me') {
      if (!(await authorized(req, env))) return json(req, { error: 'auth' }, 401);
      if (req.method === 'DELETE') { await env.KV.delete('tg:student'); return json(req, { ok: true }); }
      if (req.method === 'POST') return json(req, await createInvite(env, false, 'student'));
      return json(req, { linked: !!(await getStudent(env)) });
    }
    if (url.pathname === '/push/log') {
      if (!(await authorized(req, env))) return json(req, { error: 'auth' }, 401);
      const log = (await env.KV.get('push:log', 'json')) || [];
      for (const e of log) if (e.id && !e.ackAt && Date.now() - new Date(e.at) < 2 * 86400e3) e.ackAt = (await env.KV.get(`ack:${e.id}`)) || undefined;
      return json(req, { log });
    }
    if (url.pathname === '/test' && req.method === 'POST') {
      if (!(await authorized(req, env))) return json(req, { error: 'auth' }, 401);
      const b = await req.json();
      const s = await env.KV.get(`sub:${b.device}`, 'json');
      if (!s) return json(req, { error: 'no-sub' }, 404);
      // Пробні сповіщення з тими самими заголовками, що й справжні («Час писати», «Відгук готовий»).
      const ALLOWED = ['Час писати', 'Відгук готовий', 'Оцінка викладача'];
      const list = (Array.isArray(b.samples) ? b.samples : [])
        .filter((x) => x && ALLOWED.includes(x.title))
        .slice(0, 3)
        .map((x) => ({ title: x.title, body: String(x.body || '').slice(0, 120), url: /^#\/[\w/.%-]*$/.test(x.url || '') ? x.url : '#/' }));
      if (!list.length) list.push({ title: 'Γράφω', body: 'Сповіщення працюють.', url: '#/options' });
      // Відкладене пробне: щоб перевірити доставку, коли застосунок закритий і телефон спить
      if (b.delay) {
        await env.KV.put('pushlater', JSON.stringify({ device: b.device, due: Date.now() + 120000, list: list.slice(0, 1) }), { expirationTtl: 3600 });
        return json(req, { status: 202, later: true });
      }
      const keys = await vapidKeys(env.KV);
      let st = 0;
      for (const [i, x] of list.entries()) {
        if (i) await new Promise((r) => setTimeout(r, 1500));
        st = await sendPush(s.sub, { ...x, tag: `test-${i}` }, keys);
      }
      return json(req, { status: st, sent: list.length });
    }
    if (url.pathname === '/share' && req.method === 'POST') {
      if (!(await authorized(req, env))) return json(req, { error: 'auth' }, 401);
      const b = await req.json();
      if (!b.id || !/^[\w.-]+$/.test(b.id)) return json(req, { error: 'bad' }, 400);
      if (b.revoke) await env.KV.delete(`share:${b.revoke}`);
      const s = await createShare(env.KV, b.id);
      const link = `${url.origin}/t/${s.key}`;
      let tgSent = null;
      if (b.tg) {
        const teacher = hasBot(env) ? await getTeacher(env) : null;
        if (!teacher) tgSent = 'no-teacher';
        else {
          const task = await readFile(env, `tasks/${b.id}.json`).catch(() => null);
          tgSent = await teacherSend(env, teacher.chat_id, 'grade', [task || { id: b.id }], gradeMessage(task || { id: b.id }, link, s.exp)).then(() => 'sent', () => 'error');
        }
      }
      return json(req, { ...s, url: link, tg: tgSent });
    }
    if (url.pathname === '/revoke' && req.method === 'POST') {
      if (!(await authorized(req, env))) return json(req, { error: 'auth' }, 401);
      const b = await req.json();
      if (b.key) await env.KV.delete(`share:${b.key}`);
      return json(req, { ok: true });
    }
    if (url.pathname === '/review' && req.method === 'POST') {
      if (!(await authorized(req, env))) return json(req, { error: 'auth' }, 401);
      const b = await req.json();
      const ids = (Array.isArray(b.ids) ? b.ids : []).filter((x) => typeof x === 'string' && /^[\w.-]+$/.test(x)).slice(0, 40);
      if (!ids.length) return json(req, { error: 'bad' }, 400);
      const r = await createReview(env.KV, ids);
      return json(req, { ...r, url: `${url.origin}/r/${r.key}` });
    }
    if (url.pathname === '/tg/hook' && req.method === 'POST') {
      if (!hasBot(env) || req.headers.get('x-telegram-bot-api-secret-token') !== (await hookSecret(env))) return new Response('', { status: 403 });
      const upd = await req.json().catch(() => null);
      await handleUpdate(env, upd, async () => autoReview(env, await dataCtx(env), true), async (chat) => testReview(env, await dataCtx(env), chat)).catch((e) => console.warn('tg', e.message));
      return new Response('ok');
    }
    if (url.pathname === '/tg/status') {
      if (!(await authorized(req, env))) return json(req, { error: 'auth' }, 401);
      if (!hasBot(env)) return json(req, { bot: false });
      const t = await getTeacher(env);
      return json(req, { bot: true, username: await botName(env).catch(() => null), teacher: t ? { name: t.name, at: t.at } : null, last: await env.KV.get('tg:last', 'json'), log: (await env.KV.get('tg:log', 'json')) || [], remindToday: await env.KV.get(`tgremind:${nicosia(new Date()).date}`) });
    }
    if (url.pathname === '/tg/invite' && req.method === 'POST') {
      if (!(await authorized(req, env))) return json(req, { error: 'auth' }, 401);
      if (!hasBot(env)) return json(req, { error: 'no-bot' }, 409);
      return json(req, await createInvite(env, url.searchParams.get("test") === "1"));
    }
    if (url.pathname === '/tg/forget' && req.method === 'POST') {
      if (!(await authorized(req, env))) return json(req, { error: 'auth' }, 401);
      await env.KV.delete('tg:teacher');
      return json(req, { ok: true });
    }
    if (url.pathname === '/tg/send' && req.method === 'POST') {
      if (!(await authorized(req, env))) return json(req, { error: 'auth' }, 401);
      return json(req, { sent: await autoReview(env, await dataCtx(env), true) });
    }
    if (url.pathname.startsWith('/r/')) return reviewRoute(req, env, url).catch(() => new Response('Σφάλμα. Δοκιμάστε ξανά.', { status: 502 }));
    if (url.pathname.startsWith('/t/')) return teacher(req, env, url).catch(() => new Response('Σφάλμα. Δοκιμάστε ξανά.', { status: 502 }));
    return new Response('Γράφω', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(sendLater(env));
    ctx.waitUntil(pendFallback(env));
    const d = new Date(event.scheduledTime || Date.now());
    if (!env.GRAPHO_DATA_TOKEN || d.getUTCMinutes() % 15 || d.getUTCHours() < 6 || d.getUTCHours() > 20) return;
    ctx.waitUntil(tick(env));
  },
};
