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
// role: '1' — викладач, 'test' — перевірка учнем, 'student' — власний чат учня для нагадувань
export async function createInvite(env, test = false, role = null) {
  const code = newKey();
  const kind = role || (test ? 'test' : '1');
  await env.KV.put(`tginvite:${code}`, kind, { expirationTtl: kind === '1' ? 7 * DAY : DAY });
  return { url: `https://t.me/${await botName(env)}?start=${code}`, exp: new Date(Date.now() + 7 * DAY * 1000).toISOString() };
}

// Бот, підключений до акаунту учня (Telegram Business, рішення учня 28.12): повідомлення викладачці йдуть
// від імені учня в їхній звичайний чат. Telegram дозволяє це лише якщо вона писала учню за останні 24 год.
export const getBiz = (env) => env.KV.get('tg:biz', 'json');
const BIZ_WINDOW = 23 * 3600e3; // з запасом до 24 год
export async function bizReady(env, teacher) {
  const biz = await getBiz(env);
  if (!biz?.enabled || !biz.can_reply || !teacher) return null;
  const last = Number(await env.KV.get('tg:tIn'));
  return last && Date.now() - last < BIZ_WINDOW ? biz : null;
}

async function handleBusiness(env, upd) {
  const c = upd.business_connection;
  if (c) {
    const student = await getStudent(env);
    // Приймаємо лише підключення від акаунту учня
    if (!student || c.user?.id !== student.chat_id) return true;
    const canReply = c.rights ? !!c.rights.can_reply : !!c.can_reply;
    if (!c.is_enabled) await env.KV.delete('tg:biz');
    else await env.KV.put('tg:biz', JSON.stringify({ id: c.id, enabled: true, can_reply: canReply, at: new Date().toISOString() }));
    await tg(env, 'sendMessage', { chat_id: student.chat_id, text: !c.is_enabled ? 'Бот відключено від вашого акаунту. Повідомлення викладачці знову йдуть від бота.' : canReply ? 'Готово! Бот підключено до вашого акаунту. Якщо викладачка писала вам за останню добу, завдання й роботи йтимуть їй від вас, у ваш чат. Інакше їх надішле бот, як раніше.' : 'Бот підключено, але без права відповідати. Увімкніть для нього «Відповідати на повідомлення» в налаштуваннях Telegram → Бізнес → Чат-боти.' }).catch(() => {});
    return true;
  }
  const m = upd.business_message || upd.edited_business_message;
  if (m) {
    // Зберігаємо лише час останнього повідомлення від викладачки, без змісту; інші чати ігноруємо.
    const biz = await getBiz(env);
    const teacher = await getTeacher(env);
    if (biz && teacher && m.business_connection_id === biz.id && m.chat?.id === teacher.chat_id && m.from?.id === teacher.chat_id) await env.KV.put('tg:tIn', String(Date.now()), { expirationTtl: 2 * DAY });
    return true;
  }
  return !!(upd.deleted_business_messages);
}

// Вебхук: /start <код> з дійсного запрошення робить цей чат чатом викладача.
export async function handleUpdate(env, upd, onConnected, onTest) {
  if (upd && (await handleBusiness(env, upd))) return;
  const m = upd?.message;
  if (!m?.chat?.id || m.chat.type !== 'private') return;
  const text = (m.text || '').trim();
  const teacher = await getTeacher(env);
  const code = text.startsWith('/start') ? text.split(/\s+/)[1] : null;
  const inv = code && /^[A-Za-z0-9]{8,32}$/.test(code) ? await env.KV.get(`tginvite:${code}`) : null;
  if (inv === 'student') {
    // Чат учня: сюди приходять нагадування Γράφω (лише Telegram, 27.12). Окремо від чату викладача.
    await env.KV.delete(`tginvite:${code}`);
    await env.KV.put('tg:student', JSON.stringify({ chat_id: m.chat.id, at: new Date().toISOString() }));
    await tg(env, 'sendMessage', { chat_id: m.chat.id, text: 'Готово! Нагадування Γράφω приходитимуть сюди.' });
    return;
  }
  const student = await getStudent(env);
  if (student && student.chat_id === m.chat.id) {
    await tg(env, 'sendMessage', { chat_id: m.chat.id, text: 'Тут з’являються нагадування Γράφω.' });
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

// Від першої особи учня — коли бот пише від акаунту учня в їхній чат (рішення учня 28.12). Без «σας παρακολουθώ».
export function reviewMessageMe(items, url) {
  const lines = items.map((t) => `• ${dd(t.date)} · ${kindEl(t)}${t.resubmitted ? ' (νέα εκδοχή)' : ''}`);
  return `Γεια σας! Σας στέλνω ${items.length > 1 ? 'τις ασκήσεις' : 'την άσκηση'} για έγκριση:\n${lines.map(esc).join('\n')}\n\n${esc(url)}\n\nΑν δεν προλάβετε, δεν πειράζει, θα ${items.length > 1 ? 'τις κάνω' : 'την κάνω'} όπως είναι. Ευχαριστώ πολύ!`;
}
export function reminderMessageMe(items, url, until) {
  const lines = items.map((t) => `• ${dd(t.date)} · ${kindEl(t)}`);
  const one = items.length === 1;
  return `Καλημέρα! Αν έχετε λίγο χρόνο, μπορείτε να δείτε ${one ? 'αυτή την άσκηση' : 'αυτές τις ασκήσεις'};\n${lines.map(esc).join('\n')}\n\n${esc(url)}\n\n${until ? `Αν δεν προλάβετε μέχρι τις ${until}, θα ${one ? 'την κάνω' : 'τις κάνω'} όπως είναι.` : `Αν δεν προλάβετε, θα ${one ? 'την κάνω' : 'τις κάνω'} όπως είναι.`} Ευχαριστώ!`;
}
export function gradeMessageMe(task, url, exp) {
  const kind = KIND_EL[task?.kind] || task?.kind || 'γραπτό';
  const e = exp ? new Date(exp) : null;
  const until = e ? `${String(e.getUTCDate()).padStart(2, '0')}.${String(e.getUTCMonth() + 1).padStart(2, '0')}` : '';
  return `Γεια σας! Έγραψα αυτό το κείμενο με το χέρι:\n• ${esc(dd(task?.date))} · ${esc(kind)}\n\nΜπορείτε να το δείτε και να βάλετε βαθμό;\n${esc(url)}${until ? `\n\n(Ο σύνδεσμος ισχύει έως ${until}.)` : ''}\n\nΕυχαριστώ πολύ!`;
}
