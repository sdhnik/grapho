// Сторінка викладача (грецькою): фото рукопису, розпізнаний текст, бал і коментар.
// Посилання відкриває лише один текст і діє 14 днів. Застосунок тут називається «εφαρμογή».

const DAY = 86400;
export const SHARE_DAYS = 14;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const GROUP_EL = { наголос: 'τόνος', правопис: 'ορθογραφία', граматика: 'γραμματική', лексика: 'λεξιλόγιο', пунктуація: 'στίξη', регістр: 'ύφος' };
const groupEl = (g = '') => GROUP_EL[Object.keys(GROUP_EL).find((k) => g.toLowerCase().startsWith(k))] || g;
const DAYS_EL = ['Κυριακή', 'Δευτέρα', 'Τρίτη', 'Τετάρτη', 'Πέμπτη', 'Παρασκευή', 'Σάββατο'];
const ddmm = (d) => `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

// Шкала оцінки викладача за типом завдання.
export function scaleFor(task = {}) {
  if (task.part === 'B' || task.kind === 'letter_b') return { max: 13, label: 'Θέμα Β: 13 μονάδες. Όριο επιτυχίας περίπου 8.', title: 'Θέμα Β' };
  if (task.kind === 'letter' || task.part === 'A') return { max: 12, label: 'Θέμα Α: 12 μονάδες. Όριο επιτυχίας περίπου 7.', title: 'Θέμα Α' };
  if (['message', 'minitext'].includes(task.kind) && task.step >= 4) return { max: 6, label: 'Σύντομο μήνυμα: 6 μονάδες.', title: 'Σύντομο μήνυμα' };
  return { max: 10, label: 'Άσκηση: βαθμός από 0 έως 10.', title: 'Άσκηση' };
}

export function newKey() {
  const a = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(a, (b) => 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 56]).join('');
}

export async function createShare(kv, id, now = Date.now()) {
  const key = newKey();
  const exp = new Date(now + SHARE_DAYS * DAY * 1000).toISOString();
  await kv.put(`share:${key}`, JSON.stringify({ id, exp }), { expirationTtl: SHARE_DAYS * DAY });
  return { key, exp };
}

export async function getShare(kv, key) {
  if (!/^[A-Za-z0-9]{8,32}$/.test(key)) return null;
  const s = await kv.get(`share:${key}`, 'json');
  if (!s || new Date(s.exp) < new Date()) return null;
  return s;
}

export function page({ key, share, task, fb, text, pages, saved }) {
  const sc = scaleFor(task);
  const when = text?.submitted_at ? new Date(text.submitted_at) : null;
  const words = fb?.score?.total_words || (fb?.transcript || '').split(/\s+/).filter(Boolean).length;
  const meta = ['Επίπεδο A2', when ? `${DAYS_EL[when.getUTCDay()]} ${ddmm(when)}` : '', words ? `${words} λέξεις` : '', task?.prompt_el || ''].filter(Boolean).join(' · ');
  const corr = fb?.corrections || [];
  const transcript = esc(fb?.transcript || '');
  // Той самий текст із позначеними словами, які виправила εφαρμογή.
  const bareW = (w) => w.normalize('NFC').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  const used = new Set();
  const toks = (fb?.transcript || '').split(/(\s+)/);
  for (const c of corr) {
    const i = toks.findIndex((t, j) => !used.has(j) && bareW(t) === bareW(c.wrote || ''));
    if (i >= 0) used.add(i);
  }
  const marked = toks.map((t, j) => (used.has(j) ? `<mark>${esc(t)}</mark>` : esc(t))).join('');
  return `<!DOCTYPE html>
<html lang="el"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Γράφω — αξιολόγηση γραπτού</title>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@500;600;700;800&display=swap"><style>
*{box-sizing:border-box}body{margin:0;background:#fff;color:#16191B;font:15px/1.5 Manrope,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:#0B7A70;text-decoration:none}a:hover{color:#075E56}button{font-family:inherit;cursor:pointer;border:0}
.wrap{max-width:1240px;margin:0 auto;padding:24px 24px 40px}
.top{display:flex;align-items:center;gap:12px;margin-bottom:22px}.logo{width:36px;height:36px;border-radius:10px;background:#16191B;display:flex;align-items:center;justify-content:center;gap:3px}
.logo i{display:block;border-radius:50%}.brand{font-weight:800;font-size:20px;flex:1}.note{font-size:12px;color:#5B6468;font-weight:600}
h1{font-size:28px;line-height:1.2;margin:0 0 6px}.meta{color:#5B6468;font-size:14px;margin:0 0 22px}
.grid{display:grid;grid-template-columns:1fr 1fr 320px;gap:20px;align-items:start}
.lbl{font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#5B6468;margin:0 0 8px}
.photo{display:block;width:100%;border-radius:18px;border:1px solid #E6EAEA;background:#F2F0EA;overflow:hidden}.photo img{display:block;width:100%}
.full{display:inline-block;margin-top:8px;font-size:13px;font-weight:700}
[hidden]{display:none!important}.text{border:1px solid #E6EAEA;border-radius:18px;padding:16px 18px;font-size:17px;line-height:1.75;white-space:pre-wrap;font-weight:600}
mark{background:#FFF0D1;color:inherit;border-radius:4px;padding:0 2px}
.sw{display:flex;align-items:center;gap:10px;margin:14px 0 8px;font-size:13px;font-weight:700;color:#3E474B;cursor:pointer}
.sw input{appearance:none;width:40px;height:24px;border-radius:999px;background:#CBD2D3;position:relative;margin:0;cursor:pointer;transition:background .15s}
.sw input::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:left .15s}
.sw input:checked{background:#1BB5A5}.sw input:checked::after{left:19px}
.corr{border:1px solid #E6EAEA;border-radius:18px;padding:4px 14px}.corr[hidden]{display:none}
.row{display:flex;align-items:center;gap:10px;padding:8px 0;border-top:1px solid #E6EAEA}.row:first-child{border-top:0}
.row .w{flex:1}.row s{color:#5B6468}.row b{font-weight:800}.row small{display:block;color:#5B6468;font-size:12px}
.row button{height:34px;padding:0 12px;border-radius:999px;border:1.5px solid #CBD2D3;background:#fff;font-size:13px;font-weight:700;color:#16191B}
.row button:hover{background:#F2F4F4}.row button[aria-pressed=true]{background:#FBE4E3;border-color:#B02A30;color:#B02A30}
.side{background:#F2F4F4;border-radius:24px;padding:20px}.side .lbl{color:#0B4F48}
.score{display:flex;align-items:center;gap:12px;margin-bottom:8px}.score input{width:88px;height:56px;border:2px solid #1BB5A5;border-radius:14px;text-align:center;font:800 24px inherit;font-family:inherit;background:#fff}
.score span{font-size:20px;font-weight:800;color:#5B6468}.hint{font-size:12px;color:#5B6468;margin:0 0 16px}
textarea{width:100%;min-height:110px;border:1px solid #E6EAEA;border-radius:14px;padding:10px 12px;font:15px/1.45 inherit;font-family:inherit;resize:vertical;background:#fff}
.save{width:100%;height:50px;border-radius:999px;background:#1BB5A5;color:#0E1416;font-size:15px;font-weight:800;margin:14px 0 10px}.save:hover{background:#17A394}.save:disabled{opacity:.5}
.ok{font-size:13px;font-weight:700;color:#0B7A70;min-height:20px}.err{color:#B02A30}
.fine{font-size:12px;color:#5B6468;margin:0}
.lb{position:fixed;inset:0;background:rgba(0,0,0,.92);display:none;align-items:center;justify-content:center;z-index:9}.lb.on{display:flex}.lb img{max-width:100%;max-height:100%}
.lb button{position:absolute;top:14px;right:14px;width:44px;height:44px;border-radius:50%;background:#fff;font-size:20px}
@media(max-width:1000px){.grid{grid-template-columns:1fr}.wrap{padding:16px}h1{font-size:22px}}
.kindb{display:inline-block;background:#E8EEFF;color:#2D4BB3;border-radius:999px;padding:5px 12px;font-weight:800;font-size:13px;margin:0 0 8px}</style></head><body><div class="wrap">
<div class="top"><span class="logo" aria-hidden="true"><i style="width:5px;height:5px;background:#6B7478"></i><i style="width:7px;height:7px;background:#C9D0D2"></i><i style="width:10px;height:10px;background:#1BB5A5"></i></span><span class="brand">Γράφω</span><span class="note">Ο σύνδεσμος δείχνει μόνο αυτό το κείμενο · λήγει ${ddmm(new Date(share.exp))}</span></div>
<p class="kindb">📝 Βαθμολόγηση · το κείμενο έχει ήδη γραφτεί</p><h1>Αξιολόγηση γραπτού · ${esc(sc.title)}</h1>
<p class="meta">${esc(meta)}</p>
<div class="grid">
<section><p class="lbl">Χειρόγραφο</p>${pages.map((pg, i) => `<a class="photo" href="#" data-i="${i}" data-v="${String(pg.sha).slice(0, 8)}"><img src="/t/${key}/p/${i + 1}?v=${String(pg.sha).slice(0, 8)}" alt="Σελίδα ${i + 1}" loading="lazy"></a>`).join('<div style="height:10px"></div>') || '<p class="hint">Δεν υπάρχει φωτογραφία.</p>'}
${pages.length ? '<a class="full" href="#" data-i="0">Άνοιγμα σε πλήρη οθόνη</a>' : ''}</section>
<section><p class="lbl">Κείμενο από αναγνώριση</p><div class="text" id="tx">${transcript}</div><div class="text" id="txm" hidden>${marked}</div>
${corr.length ? `<label class="sw"><input type="checkbox" id="showc"> Εμφάνιση διορθώσεων στο κείμενο</label>
<div class="corr" id="corr" hidden><p class="lbl" style="margin:10px 0 2px">Διορθώσεις της εφαρμογής · σωστές;</p>${corr.map((c, i) => `<div class="row"><div class="w"><s>${esc(c.wrote)}</s> → <b>${esc(c.correct)}</b><small>${esc(groupEl(c.group))}</small></div><button type="button" data-w="${i}" aria-pressed="${saved?.wrong_corrections?.includes(i) ? 'true' : 'false'}">Λάθος διόρθωση</button></div>`).join('')}</div>` : ''}</section>
<aside class="side"><p class="lbl">Ο βαθμός σας</p>
<div class="score"><input id="sc" type="number" inputmode="decimal" min="0" max="${sc.max}" step="0.5" value="${saved?.score ?? ''}" aria-label="Βαθμός"><span>/ ${sc.max}</span></div>
<p class="hint">${esc(sc.label)}</p>
<p class="lbl">Σχόλιο (προαιρετικό)</p><textarea id="cm" placeholder="Τι πήγε καλά, τι να προσέξει…">${esc(saved?.comment || '')}</textarea>
<button class="save" id="sv">Αποθήκευση</button><div class="ok" id="ok" role="status">${saved ? 'Αποθηκεύτηκε.' : ''}</div>
<p class="fine">Ο βαθμός και το σχόλιο θα εμφανιστούν στην εφαρμογή του μαθητή. Μπορείτε να τα αλλάξετε μέχρι να λήξει ο σύνδεσμος.</p></aside>
</div></div>
<div class="lb" id="lb"><img id="lbi" alt=""><button type="button" id="lbx" aria-label="Κλείσιμο">×</button></div>
<script>
const sc=document.getElementById('showc');if(sc)sc.onchange=()=>{document.getElementById('corr').hidden=!sc.checked;document.getElementById('tx').hidden=sc.checked;document.getElementById('txm').hidden=!sc.checked};
document.querySelectorAll('[data-w]').forEach(b=>b.onclick=()=>b.setAttribute('aria-pressed',b.getAttribute('aria-pressed')==='true'?'false':'true'));
document.querySelectorAll('[data-i]').forEach(a=>a.onclick=e=>{e.preventDefault();document.getElementById('lbi').src='/t/${key}/p/'+(+a.dataset.i+1)+'?v='+(document.querySelector('.photo[data-i="'+a.dataset.i+'"]')?.dataset.v||'');document.getElementById('lb').classList.add('on')});
document.getElementById('lbx').onclick=()=>document.getElementById('lb').classList.remove('on');
document.getElementById('sv').onclick=async()=>{const ok=document.getElementById('ok');const v=parseFloat(document.getElementById('sc').value.replace(',','.'));if(isNaN(v)||v<0||v>${sc.max}){ok.className='ok err';ok.textContent='Βάλτε βαθμό από 0 έως ${sc.max}.';return}
const b=document.getElementById('sv');b.disabled=true;ok.className='ok';ok.textContent='Αποθήκευση…';
try{const r=await fetch(location.pathname,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({score:v,comment:document.getElementById('cm').value,wrong:[...document.querySelectorAll('[data-w][aria-pressed=true]')].map(x=>+x.dataset.w)})});if(!r.ok)throw 0;ok.textContent='Αποθηκεύτηκε. Ευχαριστούμε!'}catch{ok.className='ok err';ok.textContent='Δεν αποθηκεύτηκε. Δοκιμάστε ξανά.'}b.disabled=false};
</script></body></html>`;
}

export const gone = () =>
  new Response('<!DOCTYPE html><html lang="el"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Γράφω</title><body style="font:16px system-ui;padding:40px;color:#16191B"><h1 style="font-size:22px">Ο σύνδεσμος έληξε ή ακυρώθηκε</h1><p>Ζητήστε από τον μαθητή νέο σύνδεσμο.</p></body></html>', { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
