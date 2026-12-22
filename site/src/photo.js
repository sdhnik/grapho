// Стискання фото рукопису: поворот за EXIF і за рядками тексту, довга сторона до 2000 px, JPEG ~300–500 КБ.
// На фото з пілоту 2000 px і якість 0.85 дають ~410 КБ, наголоси читаються.
export const MAX_SIDE = 2000;

export function fitSize(w, h, max = MAX_SIDE) {
  const k = Math.min(1, max / Math.max(w, h));
  return [Math.round(w * k), Math.round(h * k)];
}

// extra — додатковий поворот (кнопка «Повернути»); auto — визначити поворот за рядками тексту.
export async function compress(file, { extra = 0, auto = true } = {}) {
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
  const toBlob = (q) => new Promise((res) => canvas.toBlob(res, 'image/jpeg', q));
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
