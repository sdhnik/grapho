// Погодження завдань із викладачем (рішення учня 2026-12-23): кожне нове завдання спершу бачить викладач.
// Сторінка грецькою; учень надсилає одне посилання на кілька завдань, воно діє 21 день.
// Відповідь викладача: review/<id>.json — status approved | changes, comment, edited (виправлений текст).
import { newKey } from './teacher.js';

const DAY = 86400;
export const REVIEW_DAYS = 21;
const countWords = (s) => (String(s || '').normalize('NFC').match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu) || []).length;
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

function taskBody(t, saved) {
  if (t.reading) return readingBody(t);
  const f = editableField(t);
  const val = saved?.edited?.[f] ?? t[f];
  const pts = t.points_el?.length ? `<ul class="pts">${t.points_el.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : '';
  const items = t.items?.length ? `<ol class="items">${t.items.map((it) => `<li>${esc(Array.isArray(it) ? it.join(' / ') : it.prompt || it.words || it)}</li>`).join('')}</ol>` : '';
  const meta = [t.words_range ? `${t.words_range[0]}–${t.words_range[1]} λέξεις` : t.words ? `${t.words} λέξεις` : ''].filter(Boolean).join('');
  const field = f
    ? `<div class="fld"><div class="lbl">${f === 'prompt_el' ? 'Εκφώνηση' : 'Κείμενο της άσκησης'}<span>${saved?.edited ? 'διορθωμένο από εσάς' : 'μπορείτε να το διορθώσετε'}</span></div><textarea name="edited" rows="${Math.min(16, Math.max(3, Math.ceil(String(val).length / 34) + 1))}" lang="el">${esc(val)}</textarea>${!pts && t.words_range ? `<div class="hint">${esc(meta)}</div>` : !pts ? `<div class="hint wc">${countWords(val)} λέξεις</div>` : ''}</div>`
    : '';
  const ptsBlock = pts ? `<div class="fld"><div class="lbl">Σημεία που πρέπει να καλύψει</div>${pts}${meta ? `<div class="hint">${esc(meta)}</div>` : ''}</div>` : '';
  return `${field}${ptsBlock}${items}`;
}

export function reviewPage({ key, review, tasks, saved, demo = false }) {
  const blocks = review.ids
    .map((id) => {
      const t = tasks[id];
      if (!t) return '';
      const s = saved[id];
      const kind = t.reading ? `${KIND_EL.reading} · ${RTYPE_EL[t.rtype] || ''}` : KIND_EL[t.kind] || t.kind;
      const state = s ? `<span class="st ${s.status}">${s.status === 'approved' ? '✓ Εγκρίθηκε' : 'Ζητήθηκαν αλλαγές'}</span>` : '';
      return `<form class="task" data-id="${esc(id)}">
<div class="th"><div><div class="k">${esc(kind)}</div><div class="d">${esc(dayEl(t.date))}${t.minutes ? ` · ${esc(t.minutes)}′` : ''}</div></div>${state}</div>
${taskBody(t, s)}
<div class="fld cmt"><div class="lbl">Σχόλιο<span>προαιρετικό</span></div><textarea name="comment" rows="2" placeholder="Π.χ. τι να αλλάξει">${esc(s?.comment || '')}</textarea></div>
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
.demo{background:#FDF0D5;color:#8A5A00;border-radius:12px;padding:8px 12px;font-weight:700;font-size:13px;margin:0 0 14px}.fld{display:flex;flex-direction:column;gap:6px}.lbl{font-size:12px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:#3A4245;display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}.lbl span{font-weight:600;text-transform:none;letter-spacing:0;color:#5C6669}.fld.cmt{border-top:1px solid #DDE3E3;padding-top:12px;margin-top:4px}.msg{margin:0;font-size:13px;font-weight:700;color:#0B7A70;min-height:1em}
</style></head><body><main>
${demo ? '<p class="demo">Δοκιμαστική σελίδα: τίποτα δεν αποθηκεύεται.</p>' : ''}<h1>Έγκριση ασκήσεων</h1>
<p class="sub">Επίπεδο A2. Η εφαρμογή θα δώσει στον μαθητή μόνο τις ασκήσεις που εγκρίνετε. Μπορείτε να διορθώσετε το κείμενο πριν την έγκριση.</p>
${blocks || '<p>Δεν υπάρχουν ασκήσεις.</p>'}
</main><script>
document.querySelectorAll('textarea[name=edited]').forEach(function(t){t.style.height=t.scrollHeight+4+'px';var wc=t.parentNode.querySelector('.wc');if(!wc)return;
t.addEventListener('input',function(){var m=t.value.normalize('NFC').match(/[\\p{L}\\p{N}]+(?:['’][\\p{L}]+)?/gu);wc.textContent=(m?m.length:0)+' λέξεις';t.style.height='auto';t.style.height=t.scrollHeight+4+'px'})});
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

// Тестова сторінка /r/demo: вигадані завдання в різних станах, відповіді не зберігаються.
export const DEMO = {
  review: { ids: ['demo-1', 'demo-2', 'demo-3', 'demo-4', 'demo-5'] },
  tasks: {
    'demo-1': { id: 'demo-1', kind: 'copy', date: '2027-01-07', minutes: 15, words: 24, title_uk: 'Тест: переписати', source_text: 'Το πρωί πίνω καφέ στο μπαλκόνι. Μετά πηγαίνω με τα πόδια στη δουλειά, γιατί δεν είναι μακριά.' },
    'demo-2': { id: 'demo-2', kind: 'accents', date: '2027-01-09', minutes: 15, words: 20, title_uk: 'Тест: наголоси', source_text: 'Το Σάββατο πήγαμε στη θάλασσα με τους φίλους μας. Φάγαμε ψάρι σε μια ταβέρνα.' },
    'demo-3': { id: 'demo-3', kind: 'message', date: '2027-01-10', minutes: 20, words_range: [30, 50], title_uk: 'Тест: повідомлення', prompt_el: 'Η φίλη σας η Ελένη σας κάλεσε στο πάρτι της. Γράψτε της ένα μήνυμα.', points_el: ['Ευχαριστήστε την', 'Πείτε αν μπορείτε να έρθετε', 'Ρωτήστε τι να φέρετε'] },
    'demo-4': { id: 'demo-4', kind: 'sentences', date: '2027-01-14', minutes: 20, title_uk: 'Тест: речення', source_text: 'εγώ / ξυπνάω / επτά\nη Μαρία / πίνει / καφές / κάθε πρωί\nεμείς / πηγαίνω / σινεμά / Σάββατο' },
    'demo-5': { id: 'demo-5', reading: true, rtype: 'tf', date: '2027-01-16', minutes: 5, title_uk: 'Тест: читання', instruction_el: 'Διαβάστε το κείμενο και σημειώστε Σωστό (Σ) ή Λάθος (Λ). Το 0 είναι παράδειγμα.',
      texts: [{ label: 'Βιβλιοθήκη · Ανακοίνωση', body: 'Η βιβλιοθήκη είναι ανοιχτή από Δευτέρα μέχρι Παρασκευή, 9:00–17:00. Το Σάββατο είναι ανοιχτή μόνο το πρωί.' }],
      items: [{ example: true, q: 'Η βιβλιοθήκη είναι ανοιχτή την Τρίτη.', a: 'Σ' }, { q: 'Το Σάββατο η βιβλιοθήκη κλείνει στις 17:00.', a: 'Λ' }, { q: 'Την Κυριακή η βιβλιοθήκη είναι κλειστή.', a: 'Σ' }] },
  },
  saved: {
    'demo-2': { status: 'approved', comment: '' },
    'demo-3': { status: 'approved', comment: 'Άλλαξα λίγο την εκφώνηση.', edited: { prompt_el: 'Η φίλη σας η Ελένη σας κάλεσε στα γενέθλιά της το Σάββατο. Γράψτε της ένα μήνυμα.' } },
    'demo-4': { status: 'changes', comment: 'Βάλτε πιο εύκολες λέξεις, χωρίς «σινεμά».' },
  },
};
