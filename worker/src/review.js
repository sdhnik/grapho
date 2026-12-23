// Погодження завдань із викладачем (рішення учня 2026-12-23): кожне нове завдання спершу бачить викладач.
// Сторінка грецькою; учень надсилає одне посилання на кілька завдань, воно діє 21 день.
// Відповідь викладача: review/<id>.json — status approved | changes, comment, edited (виправлений текст).
import { newKey } from './teacher.js';

const DAY = 86400;
export const REVIEW_DAYS = 21;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const DAYS_EL = ['Κυριακή', 'Δευτέρα', 'Τρίτη', 'Τετάρτη', 'Πέμπτη', 'Παρασκευή', 'Σάββατο'];
const dayEl = (iso) => {
  if (!iso) return '';
  const d = new Date(`${iso}T12:00:00Z`);
  return `${DAYS_EL[d.getUTCDay()]} ${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const KIND_EL = {
  copy: 'Αντιγραφή κειμένου με το χέρι',
  accents: 'Τονισμός: ο μαθητής παίρνει το κείμενο χωρίς τόνους και βάζει τους τόνους',
  sentences: 'Προτάσεις από λέξεις-κλειδιά',
  message: 'Σύντομο μήνυμα',
  minitext: 'Μικρό κείμενο',
  letter: 'Γράμμα (Θέμα Α)',
  letter_b: 'Θέμα Β',
  reading: 'Κατανόηση γραπτού λόγου',
};
const RTYPE_EL = { tf: 'Σωστό / Λάθος', endings: 'Ολοκλήρωση προτάσεων', choice: 'Πολλαπλή επιλογή', gaps: 'Συμπλήρωση κενών', match: 'Αντιστοίχιση' };

export async function createReview(kv, ids, now = Date.now()) {
  const key = newKey();
  const exp = new Date(now + REVIEW_DAYS * DAY * 1000).toISOString();
  await kv.put(`review:${key}`, JSON.stringify({ ids, exp }), { expirationTtl: REVIEW_DAYS * DAY });
  return { key, exp };
}

export async function getReview(kv, key) {
  if (!/^[A-Za-z0-9]{8,32}$/.test(key || '')) return null;
  const s = await kv.get(`review:${key}`, 'json');
  if (!s || new Date(s.exp) < new Date()) return null;
  return s;
}

// Який текст завдання викладач може виправити прямо на сторінці.
export const editableField = (t = {}) => (t.source_text != null ? 'source_text' : t.prompt_el != null ? 'prompt_el' : null);

function readingBody(t) {
  const texts = (t.texts || []).map((x) => `<div class="rtext">${x.label ? `<b>${esc(x.label)}</b><br>` : ''}${esc(x.body)}</div>`).join('');
  const L = 'αβγδεζ';
  const ansOf = (it) => (t.rtype === 'choice' && Number.isInteger(it.a) ? `${L[it.a]}) ${it.options?.[it.a] ?? ''}` : t.rtype === 'match' ? `${it.a} ${(t.endings || []).find((e) => e.k === it.a)?.t || ''}` : Array.isArray(it.a) ? it.a.join(', ') : it.a ?? '');
  const items = (t.items || [])
    .map((it) => {
      const dlg = it.dialog?.length ? `<div class="opts">${it.dialog.map((l) => `— ${esc(l)}`).join('<br>')}</div>` : '';
      const opts = it.options ? `<div class="opts">${it.options.map((o, j) => `${L[j] || j + 1}) ${esc(o)}`).join(' · ')}</div>` : '';
      return `<li${it.example ? ' class="ex"' : ''}>${it.example ? '<i>Παράδειγμα.</i> ' : ''}${dlg}${esc(it.q || it.text || it.start || '')}${opts}<span class="ans">Απάντηση: <b>${esc(ansOf(it))}</b></span></li>`;
    })
    .join('');
  const bank = t.bank?.length ? `<p class="hint">Λέξεις: ${t.bank.map(esc).join(', ')}</p>` : '';
  const ends = t.endings?.length ? `<p class="hint">Καταλήξεις: ${t.endings.map((e) => `${esc(e.k ?? '')}) ${esc(e.t ?? e)}`).join(' · ')}</p>` : '';
  return `${t.instruction_el ? `<p class="instr">${esc(t.instruction_el)}</p>` : ''}${texts}${bank}${ends}<ol class="items">${items}</ol>`;
}

function taskBody(t) {
  if (t.reading) return readingBody(t);
  const f = editableField(t);
  const pts = t.points_el?.length ? `<ul class="pts">${t.points_el.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : '';
  const items = t.items?.length ? `<ol class="items">${t.items.map((it) => `<li>${esc(Array.isArray(it) ? it.join(' / ') : it.prompt || it.words || it)}</li>`).join('')}</ol>` : '';
  const range = t.words_range ? `<p class="hint">${t.words_range[0]}–${t.words_range[1]} λέξεις</p>` : t.words ? `<p class="hint">${esc(t.words)} λέξεις</p>` : '';
  return `${f ? `<textarea name="edited" rows="${Math.min(16, Math.max(4, Math.ceil(String(t[f]).length / 34) + 1))}" lang="el">${esc(t[f])}</textarea><p class="hint">Μπορείτε να διορθώσετε το κείμενο εδώ.</p>` : ''}${pts}${items}${range}`;
}

export function reviewPage({ key, review, tasks, saved }) {
  const blocks = review.ids
    .map((id) => {
      const t = tasks[id];
      if (!t) return '';
      const s = saved[id];
      const kind = t.reading ? `${KIND_EL.reading} · ${RTYPE_EL[t.rtype] || ''}` : KIND_EL[t.kind] || t.kind;
      const state = s ? `<span class="st ${s.status}">${s.status === 'approved' ? '✓ Εγκρίθηκε' : 'Ζητήθηκαν αλλαγές'}</span>` : '';
      return `<form class="task" data-id="${esc(id)}">
<div class="th"><div><div class="k">${esc(kind)}</div><div class="d">${esc(dayEl(t.date))}${t.minutes ? ` · ${esc(t.minutes)}′` : ''}</div></div>${state}</div>
${taskBody(t)}
<textarea name="comment" rows="2" placeholder="Σχόλιο (προαιρετικό)">${esc(s?.comment || '')}</textarea>
<div class="btns"><button type="submit" name="status" value="approved" class="ok">Εγκρίνω</button><button type="submit" name="status" value="changes" class="ch">Θέλει αλλαγές</button></div>
<p class="msg" aria-live="polite"></p>
</form>`;
    })
    .join('');
  return `<!DOCTYPE html>
<html lang="el"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Γράφω — έγκριση ασκήσεων</title>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@500;600;700;800&display=swap"><style>
*{box-sizing:border-box}body{margin:0;background:#fff;color:#16191B;font:15px/1.5 Manrope,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:760px;margin:0 auto;padding:22px 16px 60px}h1{font-size:24px;margin:0 0 4px;line-height:1.2}.sub{color:#5C6669;margin:0 0 18px}
.task{background:#F2F4F4;border-radius:22px;padding:16px;margin:0 0 16px;display:flex;flex-direction:column;gap:10px}
.th{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}.k{font-weight:800}.d{font-size:13px;color:#5C6669}
.st{font-size:12px;font-weight:800;border-radius:999px;padding:4px 10px;white-space:nowrap}.st.approved{background:#D8F3EF;color:#0B7A70}.st.changes{background:#FDF0D5;color:#8A5A00}
textarea{width:100%;border:1.5px solid #D5DBDC;border-radius:14px;padding:10px 12px;font:inherit;font-size:16px;line-height:1.6;background:#fff;resize:vertical}
textarea:focus{outline:none;border-color:#1BB5A5}.hint{font-size:13px;color:#5C6669;margin:0}.instr{margin:0;font-weight:600}
.rtext{background:#fff;border-radius:14px;padding:10px 12px;line-height:1.6}.items{margin:0;padding-left:22px}.items li{margin:0 0 6px}.items li.ex{color:#5C6669}
.ans{display:block;font-size:13px;color:#0B7A70}.opts{font-size:14px;color:#3A4245}.pts{margin:0;padding-left:20px}
.btns{display:flex;gap:10px}.btns button{flex:1;height:46px;border-radius:999px;border:0;font:inherit;font-weight:800;cursor:pointer}
.ok{background:#1BB5A5;color:#fff}.ok:hover{background:#159A8C}.ch{background:#fff;color:#16191B;border:1.5px solid #D5DBDC!important}.ch:hover{background:#F7F9F9}
.msg{margin:0;font-size:13px;font-weight:700;color:#0B7A70;min-height:1em}
</style></head><body><main>
<h1>Έγκριση ασκήσεων</h1>
<p class="sub">Επίπεδο A2. Η εφαρμογή θα δώσει στον μαθητή μόνο τις ασκήσεις που εγκρίνετε. Μπορείτε να διορθώσετε το κείμενο πριν την έγκριση.</p>
${blocks || '<p>Δεν υπάρχουν ασκήσεις.</p>'}
</main><script>
document.querySelectorAll('textarea[name=edited]').forEach(function(t){t.style.height=t.scrollHeight+4+'px'});
document.querySelectorAll('form.task').forEach(function(f){f.addEventListener('submit',function(e){e.preventDefault();var b=e.submitter,m=f.querySelector('.msg');
var body={id:f.dataset.id,status:b.value,comment:f.comment.value};if(f.edited)body.edited=f.edited.value;m.textContent='Αποθήκευση…';
fetch(location.pathname,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}).then(function(r){if(!r.ok)throw 0;m.textContent=b.value==='approved'?'Εγκρίθηκε. Ευχαριστώ!':'Αποθηκεύτηκε. Θα ετοιμαστεί νέα εκδοχή.';
var th=f.querySelector('.th'),st=th.querySelector('.st');if(!st){st=document.createElement('span');th.appendChild(st)}st.className='st '+b.value;st.textContent=b.value==='approved'?'✓ Εγκρίθηκε':'Ζητήθηκαν αλλαγές'}).catch(function(){m.textContent='Σφάλμα. Δοκιμάστε ξανά.'})})});
</script></body></html>`;
}

// Чи потребує завдання погодження (те саме правило, що в застосунку, status.js → needsReview).
export function needsReview(t, tr) {
  if (!tr?.from || !t) return false;
  if (t.sample || t.pilot || t.clean_of || t.sim || t.kind === 'diagnostic' || t.source === 'teacher') return false;
  return (t.date || '9999-12-31') >= tr.from;
}
