// Сервер Γράφω на Cloudflare: сповіщення на телефон (і далі — сторінка викладача).
// Дані читає з приватного grapho-data токеном GRAPHO_DATA_TOKEN (секрет воркера).
import { sendPush, vapidKeys } from './push.js';
import { dueNotices } from './notices.js';
import { createShare, getShare, gone, page, scaleFor } from './teacher.js';
import { createReview, editableField, getReview, reviewPage } from './review.js';

const REPO = 'sdhnik/grapho-data';
const ORIGINS = ['https://sdhnik.github.io', 'http://localhost:4173', 'http://localhost:5173'];

const cors = (req) => {
  const o = req.headers.get('origin');
  return ORIGINS.includes(o) ? { 'access-control-allow-origin': o, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS', vary: 'origin' } : {};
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
async function broadcast(env, kind, data) {
  const keys = await vapidKeys(env.KV);
  let sent = 0;
  for (const s of await subscribers(env)) {
    if (s.prefs && s.prefs[kind] === false) continue;
    const st = await sendPush(s.sub, data, keys).catch(() => 0);
    if (st === 404 || st === 410) await env.KV.delete(s.key);
    else if (st >= 200 && st < 300) sent++;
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
  const review = await getReview(env.KV, key);
  if (!review) return gone();
  const load = async (id) => (await tryRead(env, `tasks/${id}.json`)) || (await tryRead(env, `reading/tasks/${id}.json`).then((t) => (t ? { ...t, reading: true } : null)));
  if (req.method === 'POST') {
    const b = await req.json().catch(() => ({}));
    if (!review.ids.includes(b.id) || !['approved', 'changes'].includes(b.status)) return Response.json({ error: 'bad' }, { status: 400 });
    const t = await load(b.id);
    if (!t) return Response.json({ error: 'gone' }, { status: 404 });
    const f = editableField(t);
    const edited = f && typeof b.edited === 'string' && b.edited.trim() && b.edited.trim() !== String(t[f]).trim() ? { [f]: b.edited.trim().slice(0, 4000) } : null;
    const at = new Date().toISOString();
    await putJson(env, `review/${b.id}.json`, { id: b.id, status: b.status, comment: String(b.comment || '').slice(0, 2000), ...(edited ? { edited } : {}), saved_at: at }, `Викладач: ${b.status === 'approved' ? 'погоджено' : 'потрібні зміни'} ${b.id}`);
    const title = t.title_uk || b.id;
    await broadcast(env, 'feedback', { title: b.status === 'approved' ? 'Викладач погодив завдання' : 'Викладач просить змінити завдання', body: title, url: '#/practice', tag: `review-${b.id}` }).catch(() => 0);
    return Response.json({ ok: true });
  }
  const tasks = {};
  const saved = {};
  for (const id of review.ids) {
    tasks[id] = await load(id);
    saved[id] = await tryRead(env, `review/${id}.json`);
  }
  return new Response(reviewPage({ key, review, tasks, saved }), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' } });
}

async function readFile(env, path) {
  const f = await gh(env, `/contents/${path}`);
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(f.content.replace(/\n/g, '')), (c) => c.charCodeAt(0))));
}

// Раз на 15 хв: відгук готовий, час писати.
export async function tick(env, now = new Date()) {
  const tree = await gh(env, '/git/trees/main?recursive=1');
  const paths = tree.tree.filter((t) => t.type === 'blob').map((t) => t.path);
  const read = (p) => (paths.includes(p) ? readFile(env, p).catch(() => null) : null);
  const taskPaths = paths.filter((p) => /^tasks\/[^/]+\.json$/.test(p));
  const tasks = Object.fromEntries(await Promise.all(taskPaths.map(async (p) => [p.slice(6, -5), await read(p)])));
  const seen = await env.KV.get('seen-feedback', 'json');
  const notices = dueNotices({ paths, tasks, profile: await read('state/profile.json'), program: await read('program.json'), seenFeedback: seen, now });
  for (const n of notices) {
    if (n.once && (await env.KV.get(`once:${n.once}`))) continue;
    await broadcast(env, n.kind, n.data);
    if (n.once) await env.KV.put(`once:${n.once}`, '1', { expirationTtl: 3 * 86400 });
  }
  const fbIds = paths.filter((p) => /^feedback\/[^/]+\.json$/.test(p)).map((p) => p.slice(9, -5));
  await env.KV.put('seen-feedback', JSON.stringify(fbIds));
  return notices.length;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors(req) });
    if (url.pathname === '/health') return json(req, { ok: true, version: 2, data: !!env.GRAPHO_DATA_TOKEN });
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
      return json(req, { ...s, url: `${url.origin}/t/${s.key}` });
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
    if (url.pathname.startsWith('/r/')) return reviewRoute(req, env, url).catch(() => new Response('Σφάλμα. Δοκιμάστε ξανά.', { status: 502 }));
    if (url.pathname.startsWith('/t/')) return teacher(req, env, url).catch(() => new Response('Σφάλμα. Δοκιμάστε ξανά.', { status: 502 }));
    return new Response('Γράφω', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  },

  async scheduled(event, env, ctx) {
    if (!env.GRAPHO_DATA_TOKEN) return;
    ctx.waitUntil(tick(env));
  },
};
