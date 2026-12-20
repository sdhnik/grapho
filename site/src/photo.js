// Стискання фото рукопису: поворот за EXIF, довга сторона до 2000 px, JPEG ~300–500 КБ.
// На фото з пілоту 2000 px і якість 0.85 дають ~410 КБ, наголоси читаються.
export const MAX_SIDE = 2000;

export function fitSize(w, h, max = MAX_SIDE) {
  const k = Math.min(1, max / Math.max(w, h));
  return [Math.round(w * k), Math.round(h * k)];
}

export async function compress(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const [w, h] = fitSize(bmp.width, bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const toBlob = (q) => new Promise((res) => canvas.toBlob(res, 'image/jpeg', q));
  let blob = await toBlob(0.85);
  if (blob.size > 700 * 1024) blob = await toBlob(0.75);
  return blob;
}
