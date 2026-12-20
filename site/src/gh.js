// GitHub API для приватного репозиторію з даними: токен, читання дерева й файлів, атомарний запис.
export const REPO = 'sdhnik/grapho-data';
const API = `https://api.github.com/repos/${REPO}`;
export const BUILD = typeof __BUILD__ !== 'undefined' ? __BUILD__ : 'dev';

// ---- пристрій ----
export const isPhone = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
export const DEVICE = (() => {
  try {
    let d = localStorage.getItem('grapho.device');
    if (!d) localStorage.setItem('grapho.device', (d = `${isPhone() ? 'phone' : 'pc'}-${Math.random().toString(36).slice(2, 8)}`));
    return d;
  } catch {
    return 'unknown';
  }
})();

// ---- токен ----
// grapho.gh = { token, expires: 'YYYY-MM-DD' | null, ok: <час перевірки> }
const listeners = new Set();
export const onToken = (fn) => (listeners.add(fn), () => listeners.delete(fn));
export function getGh() {
  try {
    return JSON.parse(localStorage.getItem('grapho.gh')) || {};
  } catch {
    return {};
  }
}
function setGh(v) {
  if (v) localStorage.setItem('grapho.gh', JSON.stringify(v));
  else localStorage.removeItem('grapho.gh');
  listeners.forEach((l) => l());
}
export const hasToken = () => !!getGh().token;
export const forgetToken = () => setGh(null);

function inYear() {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function tokenDaysLeft() {
  const e = getGh().expires;
  if (!e) return null;
  return Math.ceil((new Date(`${e}T23:59:59`) - new Date()) / 86400000);
}

export class GhError extends Error {
  constructor(status, msg) {
    super(msg || `GitHub ${status}`);
    this.status = status;
    this.kind = status === 401 || status === 403 ? 'token' : status === 0 ? 'net' : 'other';
  }
}

async function call(path, opts = {}, token = getGh().token) {
  let r;
  try {
    r = await fetch(API + path, {
      ...opts,
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
        ...(opts.headers || {}),
      },
    });
  } catch {
    throw new GhError(0, 'Немає звʼязку з GitHub');
  }
  return r;
}

async function json(path, opts, token) {
  const r = await call(path, opts, token);
  if (!r.ok) throw new GhError(r.status);
  return r.json();
}

// Перевірка токена без запису: PUT з навмисно хибним sha.
// Є право на запис → 409/422 (sha не збігся); немає → 403/404.
export async function verifyToken(token, expires) {
  token = (token || '').trim();
  if (!token) throw new Error('Встав токен');
  let r = await call('', {}, token);
  if (r.status === 401) throw new Error('Токен недійсний або прострочений');
  if (r.status === 404) throw new Error('Токен не бачить grapho-data: вибери цей репозиторій у Repository access');
  if (!r.ok) throw new Error(`GitHub відповів ${r.status}`);
  r = await call(
    '/contents/README.md',
    { method: 'PUT', body: JSON.stringify({ message: 'grapho: перевірка токена', content: 'eA==', sha: '0'.repeat(40) }) },
    token
  );
  if (r.status === 401) throw new Error('Токен недійсний або прострочений');
  if (r.status === 403 || r.status === 404) throw new Error('Токен не має права на запис: потрібен Contents → Read and write');
  if (r.status !== 409 && r.status !== 422) throw new Error(`Не вдалося перевірити запис: ${r.status}`);
  // Термін дії: з заголовка GitHub, якщо браузер його бачить, інакше рік мінус день (так радимо створювати).
  const h = r.headers.get('github-authentication-token-expiration');
  const fromHeader = h && /^\d{4}-\d{2}-\d{2}/.test(h) ? h.slice(0, 10) : null;
  setGh({ token, expires: expires || fromHeader || inYear(), ok: new Date().toISOString() });
  return true;
}

// Усе дерево main одним запитом: { path: sha } лише для файлів.
export async function readTree() {
  const j = await json('/git/trees/main?recursive=1');
  const out = {};
  for (const e of j.tree || []) if (e.type === 'blob') out[e.path] = e.sha;
  return out;
}

const fromB64 = (b64) => Uint8Array.from(atob(b64.replace(/\n/g, '')), (c) => c.charCodeAt(0));

export async function blobJson(sha) {
  const j = await json(`/git/blobs/${sha}`);
  return JSON.parse(new TextDecoder().decode(fromB64(j.content)));
}

export async function blobImage(sha) {
  const r = await call(`/git/blobs/${sha}`, { headers: { Accept: 'application/vnd.github.raw' } });
  if (!r.ok) throw new GhError(r.status);
  return r.blob();
}

export const toB64 = (bytes) => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
export const textB64 = (s) => toB64(new TextEncoder().encode(s));

// Кілька файлів одним комітом у main (фото й text.json з'являються разом, перевірка не побачить половину).
// files: [{ path, b64 }]. Якщо main за цей час зсунувся (Claude закомітив), повторюємо від нового main.
export async function commitFiles(files, message, tries = 4) {
  const blobs = [];
  for (const f of files) {
    const b = await json('/git/blobs', { method: 'POST', body: JSON.stringify({ content: f.b64, encoding: 'base64' }) });
    blobs.push({ path: f.path, mode: '100644', type: 'blob', sha: b.sha });
  }
  for (let i = 0; i < tries; i++) {
    const ref = await json('/git/ref/heads/main');
    const head = ref.object.sha;
    const commit = await json(`/git/commits/${head}`);
    const tree = await json('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: commit.tree.sha, tree: blobs }) });
    const c = await json('/git/commits', { method: 'POST', body: JSON.stringify({ message, tree: tree.sha, parents: [head] }) });
    const r = await call('/git/refs/heads/main', { method: 'PATCH', body: JSON.stringify({ sha: c.sha, force: false }) });
    if (r.ok) return c.sha;
    if (r.status !== 422 && r.status !== 409) throw new GhError(r.status);
  }
  throw new GhError(409, 'Не вдалося записати: репозиторій постійно змінюється, спробую пізніше');
}

export const writeJson = (path, data, message) => commitFiles([{ path, b64: textB64(JSON.stringify(data, null, 1) + '\n') }], message);
