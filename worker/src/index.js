// Сервер Γράφω на Cloudflare: сповіщення на телефон (і далі — сторінка викладача).
// Дані читає з приватного grapho-data токеном GRAPHO_DATA_TOKEN (секрет воркера).
import { sendPush, vapidKeys } from './push.js';
import { dueNotices } from './notices.js';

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
      const st = await sendPush(s.sub, { title: 'Γράφω', body: 'Сповіщення працюють.', url: '#/options' }, await vapidKeys(env.KV));
      return json(req, { status: st });
    }
    return new Response('Γράφω', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  },

  async scheduled(event, env, ctx) {
    if (!env.GRAPHO_DATA_TOKEN) return;
    ctx.waitUntil(tick(env));
  },
};
