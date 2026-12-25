// Telegram-бот для викладача: запрошення одноразовим посиланням, автоматичне надсилання завдань на погодження.
// Бот відповідає лише чату, який прийшов за запрошенням учня; усім іншим — що бот приватний.
import { newKey } from './teacher.js';

const DAY = 86400;
export const hasBot = (env) => !!env.TELEGRAM_BOT_TOKEN;

async function hex(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}
// Секрет вебхука: похідний від токена бота, той самий рахує workflow під час setWebhook.
export const hookSecret = async (env) => (await hex(`grapho-tg:${env.TELEGRAM_BOT_TOKEN}`)).slice(0, 48);

export async function tg(env, method, body) {
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description || r.status}`);
  return j.result;
}

export async function botName(env) {
  const c = await env.KV.get('tg:me');
  if (c) return c;
  const me = await tg(env, 'getMe');
  await env.KV.put('tg:me', me.username, { expirationTtl: 7 * DAY });
  return me.username;
}

export const getTeacher = (env) => env.KV.get('tg:teacher', 'json');

export const getStudent = (env) => env.KV.get('tg:student', 'json');
// role: '1' — викладач, 'test' — перевірка учнем, 'student' — власний чат учня для дубля сповіщень
export async function createInvite(env, test = false, role = null) {
  const code = newKey();
  const kind = role || (test ? 'test' : '1');
  await env.KV.put(`tginvite:${code}`, kind, { expirationTtl: kind === '1' ? 7 * DAY : DAY });
  return { url: `https://t.me/${await botName(env)}?start=${code}`, exp: new Date(Date.now() + 7 * DAY * 1000).toISOString() };
}

// Вебхук: /start <код> з дійсного запрошення робить цей чат чатом викладача.
export async function handleUpdate(env, upd, onConnected, onTest) {
  const m = upd?.message;
  if (!m?.chat?.id || m.chat.type !== 'private') return;
  const text = (m.text || '').trim();
  const teacher = await getTeacher(env);
  const code = text.startsWith('/start') ? text.split(/\s+/)[1] : null;
  const inv = code && /^[A-Za-z0-9]{8,32}$/.test(code) ? await env.KV.get(`tginvite:${code}`) : null;
  if (inv === 'student') {
    // Чат учня: сюди дублюються сповіщення, які не дійшли на телефон за 5 хв. Окремо від чату викладача.
    await env.KV.delete(`tginvite:${code}`);
    await env.KV.put('tg:student', JSON.stringify({ chat_id: m.chat.id, at: new Date().toISOString() }));
    await tg(env, 'sendMessage', { chat_id: m.chat.id, text: 'Готово! Якщо сповіщення Γράφω не дійде на телефон за 5 хвилин, я продублюю його тут.' });
    return;
  }
  const student = await getStudent(env);
  if (student && student.chat_id === m.chat.id) {
    await tg(env, 'sendMessage', { chat_id: m.chat.id, text: 'Тут з’являтимуться сповіщення Γράφω, які не дійшли на телефон.' });
    return;
  }
  if (inv === 'test') {
    // Перевірка учнем: показує, що прийде викладачці, з тестовою сторінкою; чат викладача не змінюється.
    await env.KV.delete(`tginvite:${code}`);
    await tg(env, 'sendMessage', { chat_id: m.chat.id, text: 'Γεια σας! Εδώ θα λαμβάνετε αυτόματα τις νέες ασκήσεις του μαθητή για έγκριση. Ευχαριστώ!\n\n(Δοκιμή: έτσι θα δει το μήνυμα η καθηγήτρια.)' });
    await onTest?.(m.chat.id);
    return;
  }
  if (inv) {
    await env.KV.delete(`tginvite:${code}`);
    const name = [m.from?.first_name, m.from?.last_name].filter(Boolean).join(' ') || m.from?.username || '';
    await env.KV.put('tg:teacher', JSON.stringify({ chat_id: m.chat.id, name, at: new Date().toISOString() }));
    await tg(env, 'sendMessage', { chat_id: m.chat.id, text: 'Γεια σας! Εδώ θα λαμβάνετε αυτόματα τις νέες ασκήσεις του μαθητή για έγκριση. Ευχαριστώ!' });
    await onConnected?.();
    return;
  }
  if (teacher && teacher.chat_id === m.chat.id) {
    await tg(env, 'sendMessage', { chat_id: m.chat.id, text: 'Οι νέες ασκήσεις έρχονται εδώ αυτόματα. Για να εγκρίνετε, ανοίξτε τον σύνδεσμο του τελευταίου μηνύματος.' });
    return;
  }
  await tg(env, 'sendMessage', { chat_id: m.chat.id, text: 'Αυτό το bot είναι ιδιωτικό.' });
}

const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const DAYS_EL = ['Κυρ', 'Δευ', 'Τρί', 'Τετ', 'Πέμ', 'Παρ', 'Σάβ'];
const dd = (iso) => {
  if (!iso) return '';
  const d = new Date(`${iso}T12:00:00Z`);
  return `${DAYS_EL[d.getUTCDay()]} ${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const KIND_EL = { copy: 'αντιγραφή', accents: 'τονισμός', sentences: 'προτάσεις', message: 'μήνυμα', minitext: 'μικρό κείμενο', letter: 'γράμμα', letter_b: 'Θέμα Β', reading: 'ανάγνωση', sim: 'προσομοίωση, γραπτό' };
const kindEl = (t) => (t.reading ? (t.sim ? 'προσομοίωση, ανάγνωση' : KIND_EL.reading) : KIND_EL[t.kind] || t.kind);

export function reviewMessage(items, url, resent) {
  const lines = items.map((t) => `• ${dd(t.date)} · ${kindEl(t)}${t.resubmitted ? ' (νέα εκδοχή)' : ''}`);
  return `📋 <b>ΕΓΚΡΙΣΗ · ασκήσεις που δεν έχουν γίνει ακόμα</b>\n${resent ? 'Ασκήσεις για έγκριση' : 'Νέες ασκήσεις για έγκριση'}:\n${lines.map(esc).join('\n')}\n\n${esc(url)}\n\nΑν δεν προλάβετε, η άσκηση θα ανοίξει στον μαθητή την ημέρα της χωρίς έγκριση.`;
}

// Ввічливе нагадування о 9:00 в день межі (чт — четвергове, пт — вихідні): лише завдання без відповіді. Нейтрально, без згадки учня (рішення учня 24.12).
export function reminderMessage(items, url, until) {
  const lines = items.map((t) => `• ${dd(t.date)} · ${kindEl(t)}`);
  const note = `<blockquote>${items.length > 1 ? 'Οι ασκήσεις δεν έχουν γίνει ακόμα. Παρακαλούμε δείτε αν είναι κατάλληλες' : 'Η άσκηση δεν έχει γίνει ακόμα. Παρακαλούμε δείτε αν είναι κατάλληλη'} ή αν πρέπει να αλλάξει κάτι. Ευχαριστούμε πολύ!</blockquote>`;
  const end = until ? `Αν δεν προλάβετε μέχρι τις ${until}, θα χρησιμοποιηθεί ${items.length > 1 ? 'ό,τι υπάρχει τώρα' : 'η άσκηση όπως είναι'}.` : 'Αν δεν προλάβετε, δεν πειράζει: θα χρησιμοποιηθεί η άσκηση όπως είναι.';
  return `📋 <b>ΕΓΚΡΙΣΗ · ${items.length > 1 ? 'ασκήσεις' : 'άσκηση'} χωρίς απάντηση ακόμα</b>\n${lines.map(esc).join('\n')}\n\n${note}\n\n${esc(url)}\n\n${end}`;
}

// Βαθμολόγηση: γραπτό, που έχει ήδη γραφτεί (рішення учня 24.12: з першого погляду відрізнялося від погодження).
export function gradeMessage(task, url, exp) {
  const kind = KIND_EL[task?.kind] || task?.kind || 'γραπτό';
  const e = exp ? new Date(exp) : null;
  const until = e ? `${String(e.getUTCDate()).padStart(2, '0')}.${String(e.getUTCMonth() + 1).padStart(2, '0')}` : '';
  return `📝 <b>ΒΑΘΜΟΛΟΓΗΣΗ · κείμενο που έχει ήδη γραφτεί</b>\n• ${esc(dd(task?.date))} · ${esc(kind)}\n\n<blockquote>Ο μαθητής έγραψε αυτό το κείμενο με το χέρι. Δείτε τη φωτογραφία και βάλτε βαθμό. Ευχαριστούμε πολύ!</blockquote>\n\n${esc(url)}${until ? `\n\nΟ σύνδεσμος ισχύει έως ${until}.` : ''}`;
}
