// Стискання фото рукопису: поворот за EXIF і за рядками тексту, обрізання по мітках бланка, довга сторона до 2000 px, JPEG ~300–500 КБ.
// На фото з пілоту 2000 px і якість 0.85 дають ~410 КБ, наголоси читаються.
export const MAX_SIDE = 2000;

export function fitSize(w, h, max = MAX_SIDE) {
  const k = Math.min(1, max / Math.max(w, h));
  return [Math.round(w * k), Math.round(h * k)];
}

// extra — додатковий поворот (кнопка «Повернути»); auto — визначити поворот за рядками тексту.
export async function compress(file, { extra = 0, auto = true, crop = auto } = {}) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  let rot = 0;
  if (auto) {
    try {
      const [sw, sh] = fitSize(bmp.width, bmp.height, 320);
      const c = document.createElement('canvas');
      c.width = sw;
      c.height = sh;
      const cx = c.getContext('2d', { willReadFrequently: true });
      cx.drawImage(bmp, 0, 0, sw, sh);
      const px = cx.getImageData(0, 0, sw, sh).data;
      const gray = new Uint8Array(sw * sh);
      for (let i = 0; i < gray.length; i++) gray[i] = (px[i * 4] * 299 + px[i * 4 + 1] * 587 + px[i * 4 + 2] * 114) / 1000;
      rot = detectRotation(gray, sw, sh);
    } catch (e) {
      console.warn('автоповорот', e);
    }
  }
  rot = (rot + extra) % 360;
  const [w, h] = fitSize(bmp.width, bmp.height);
  const side = rot === 90 || rot === 270;
  const canvas = document.createElement('canvas');
  canvas.width = side ? h : w;
  canvas.height = side ? w : h;
  const ctx = canvas.getContext('2d');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.drawImage(bmp, -w / 2, -h / 2, w, h);
  bmp.close?.();
  let out = canvas;
  if (crop) {
    try {
      const [sw, sh] = fitSize(canvas.width, canvas.height, 640);
      const c = document.createElement('canvas');
      c.width = sw;
      c.height = sh;
      const cx = c.getContext('2d', { willReadFrequently: true });
      cx.drawImage(canvas, 0, 0, sw, sh);
      const px = cx.getImageData(0, 0, sw, sh).data;
      const gray = new Uint8Array(sw * sh);
      for (let i = 0; i < gray.length; i++) gray[i] = (px[i * 4] * 299 + px[i * 4 + 1] * 587 + px[i * 4 + 2] * 114) / 1000;
      const r = findBlankCrop(gray, sw, sh);
      if (r) {
        const x = Math.round(r.x * canvas.width), y = Math.round(r.y * canvas.height);
        out = document.createElement('canvas');
        out.width = Math.round(r.w * canvas.width);
        out.height = Math.round(r.h * canvas.height);
        out.getContext('2d').drawImage(canvas, x, y, out.width, out.height, 0, 0, out.width, out.height);
      }
    } catch (e) {
      console.warn('обрізання', e);
    }
  }
  const toBlob = (q) => new Promise((res) => out.toBlob(res, 'image/jpeg', q));
  let blob = await toBlob(0.85);
  if (blob.size > 700 * 1024) blob = await toBlob(0.75);
  return blob;
}

// Автоповорот: рядки тексту мають бути горизонтальні, а текст — у верхній частині аркуша
// (на бланку зверху шапка й зразок, у зошиті пишуть згори). Повертає 0, 90, 180 або 270 —
// на скільки градусів за годинниковою стрілкою повернути фото. Коли ознаки слабкі, 0.
// gray — яскравість 0–255 зменшеного фото (довга сторона ~320 px).
export function detectRotation(gray, w, h) {
  // чорнило: темніше за локальний фон (середнє у квадраті 2r+1) на 25%+
  const r = Math.max(4, Math.round(Math.max(w, h) / 40));
  const integ = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += gray[y * w + x];
      integ[(y + 1) * (w + 1) + x + 1] = integ[y * (w + 1) + x + 1] + row;
    }
  }
  const rows = new Float64Array(h);
  const cols = new Float64Array(w);
  let total = 0;
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const s = integ[y1 * (w + 1) + x1] - integ[y0 * (w + 1) + x1] - integ[y1 * (w + 1) + x0] + integ[y0 * (w + 1) + x0];
      const mean = s / ((y1 - y0) * (x1 - x0));
      if (gray[y * w + x] < mean * 0.75 && mean > 60) {
        rows[y]++;
        cols[x]++;
        total++;
      }
    }
  }
  if (total < w * h * 0.003) return 0;
  // «смугастість» профілю: середня різниця сусідніх значень щодо середнього
  const stripes = (p) => {
    const m = p.reduce((a, b) => a + b, 0) / p.length || 1;
    let d = 0;
    for (let i = 2; i < p.length; i++) d += Math.abs(p[i] - p[i - 2]);
    return d / (p.length * m);
  };
  const sr = stripes(rows), sc = stripes(cols);
  const half = (p) => {
    const n = p.length, a = Math.floor(n * 0.08), b = Math.ceil(n * 0.92), mid = Math.floor(n / 2);
    let s1 = 0, s2 = 0;
    for (let i = a; i < mid; i++) s1 += p[i];
    for (let i = mid; i < b; i++) s2 += p[i];
    return [s1, s2];
  };
  if (sr > sc * 1.25) {
    const [top, bottom] = half(rows);
    return bottom > top * 1.4 ? 180 : 0;
  }
  if (sc > sr * 1.25) {
    const [left, right] = half(cols);
    if (left > right * 1.4) return 90;
    if (right > left * 1.4) return 270;
  }
  return 0;
}

// Обрізання по кутових мітках бланка (L-подібні, 11 мм, товщина 2,4 мм, 7 мм від краю A4).
// gray — яскравість фото, вже поверненого текстом догори. Повертає { x, y, w, h } у частках
// від розміру фото або null, якщо не знайдено всіх чотирьох міток у правильному положенні.
export function findBlankCrop(gray, w, h) {
  // поріг темного: значно темніше за типовий папір
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  let acc = 0, median = 128;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= gray.length / 2) { median = v; break; } }
  const thr = Math.min(110, median * 0.5);
  const lab = new Int32Array(w * h).fill(-1);
  const comps = [];
  const stack = [];
  for (let s = 0; s < w * h; s++) {
    if (lab[s] !== -1 || gray[s] >= thr) continue;
    const id = comps.length;
    const c = { x0: w, y0: h, x1: 0, y1: 0, n: 0 };
    lab[s] = id;
    stack.push(s);
    while (stack.length) {
      const p = stack.pop();
      const x = p % w, y = (p - x) / w;
      c.n++;
      if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
      for (const q of nb) if (q >= 0 && lab[q] === -1 && gray[q] < thr) { lab[q] = id; stack.push(q); }
    }
    comps.push(c);
  }
  const minS = Math.min(w, h);
  const filled = (c, qx, qy) => {
    // частка темних пікселів у чверті рамки (qx, qy — 0 ліва/верхня, 1 права/нижня)
    const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1;
    const xa = c.x0 + (qx ? Math.floor(bw / 2) : 0), ya = c.y0 + (qy ? Math.floor(bh / 2) : 0);
    let d = 0, t = 0;
    for (let y = ya; y < ya + Math.ceil(bh / 2); y++) for (let x = xa; x < xa + Math.ceil(bw / 2); x++) { t++; if (gray[y * w + x] < thr) d++; }
    return t ? d / t : 0;
  };
  const marks = { tl: null, tr: null, bl: null, br: null };
  const corner = { tl: [0, 0], tr: [w, 0], bl: [0, h], br: [w, h] };
  for (const c of comps) {
    const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1;
    if (bw < minS * 0.02 || bh < minS * 0.02 || bw > minS * 0.14 || bh > minS * 0.14) continue;
    if (bw / bh < 0.6 || bw / bh > 1.6) continue;
    const fill = c.n / (bw * bh);
    if (fill < 0.22 || fill > 0.7) continue;
    const q = [filled(c, 0, 0), filled(c, 1, 0), filled(c, 0, 1), filled(c, 1, 1)];
    // у L одна чверть (протилежна до кута) майже порожня, а кутова — найповніша
    const types = { tl: [0, 3], tr: [1, 2], bl: [2, 1], br: [3, 0] };
    for (const [k, [full, empty]] of Object.entries(types)) {
      if (q[empty] > 0.15 || q[full] < 0.5) continue;
      const cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2;
      const d = Math.hypot(cx - corner[k][0], cy - corner[k][1]);
      if (d > Math.hypot(w, h) * 0.45) continue;
      if (!marks[k] || d < marks[k].d) marks[k] = { ...c, d };
    }
  }
  const { tl, tr, bl, br } = marks;
  if (!tl || !tr || !bl || !br) return null;
  const left = Math.min(tl.x0, bl.x0), right = Math.max(tr.x1, br.x1);
  const top = Math.min(tl.y0, tr.y0), bottom = Math.max(bl.y1, br.y1);
  const tol = minS * 0.08;
  if (Math.abs(tl.x0 - bl.x0) > tol || Math.abs(tr.x1 - br.x1) > tol || Math.abs(tl.y0 - tr.y0) > tol || Math.abs(bl.y1 - br.y1) > tol) return null;
  const ratio = (bottom - top) / (right - left);
  if (ratio < 1.2 || ratio > 1.7) return null; // мітки бланка: 283 × 196 мм ≈ 1,44
  if ((right - left) * (bottom - top) < w * h * 0.3) return null;
  // невеликий запас назовні, щоб мітки лишилися видні
  const m = (right - left) * 0.015;
  const x0 = Math.max(0, left - m), y0 = Math.max(0, top - m);
  const x1 = Math.min(w, right + 1 + m), y1 = Math.min(h, bottom + 1 + m);
  return { x: x0 / w, y: y0 / h, w: (x1 - x0) / w, h: (y1 - y0) / h };
}
