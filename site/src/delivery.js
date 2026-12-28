// Журнал доставки (рішення учня 24.12, макети DeliveryLog / DeliveryLogTeacher / DeliveryLogDesktop).
// Чисті функції: статус кожного запису, кроки, підсумок за 7 днів, групи за датами.
import { plural } from './plural.js';

const DAY_MS = 86400e3;
const MONTHS = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];

export const hm = (iso) => { const d = new Date(iso); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
export const dm = (iso) => { const d = new Date(iso); return `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}`; };
const day = (iso) => (iso ? `${+iso.slice(8, 10)}.${iso.slice(5, 7)}` : '');

const PUSH_ICON = { 'Час писати': 'bell', 'Відгук готовий': 'doc', 'Картки на сьогодні': 'cards', 'Оцінка викладача': 'star' };
const BLOCKED = /blocked|chat not found|deactivated|kicked|forbidden/i;

// Нагадування мені (рішення учня 27.12: лише Telegram): сервер → Telegram прийняв.
// Якщо Telegram не прийняв, сервер пробує запасний push.
export function pushItem(x) {
  const pushOk = (x.log || []).some((l) => l.st >= 200 && l.st < 300);
  const status = x.tgOk ? 'ok' : 'fail';
  const steps = [['ok', 'Сервер надіслав', hm(x.at)]];
  if (x.tg === false) steps.push(['fail', 'Telegram', '—', 'не підключено']);
  else steps.push(x.tgOk ? ['ok', 'Telegram прийняв', hm(x.tgAt || x.at)] : ['fail', 'Telegram', '—', 'не прийняв']);
  if (x.log?.length) steps.push(pushOk ? ['via', 'Запасне сповіщення на телефон', hm(x.at)] : ['fail', 'Запасне сповіщення', '—', 'не прийнято']);
  const meta = [];
  if (x.tgError) meta.push(['Причина', `Telegram: ${x.tgError}`]);
  const alert = x.tg === false ? { text: 'Telegram не підключено, нагадування не приходять.', action: 'Підключити', kind: 'tg-me' } : null;
  const test = !!x.test;
  return {
    key: x.id || x.at,
    at: x.at,
    icon: test ? 'bell' : PUSH_ICON[x.title] || 'bell',
    title: test ? 'Пробне нагадування' : x.title,
    sub: [hm(x.at), test ? x.title : x.body].filter(Boolean).join(' · '),
    status,
    steps,
    meta,
    alert,
  };
}

const T_KIND = { review: 'Погодження', remind: 'Нагадування', grade: 'Оцінка' };
const T_ICON = { review: 'approve', remind: 'clock', grade: 'star' };
const TASK_KIND = { copy: 'переписати', accents: 'наголоси', diagnostic: 'почерк', letter: 'лист', sentences: 'речення', message: 'повідомлення', minitext: 'мінітекст', dictation: 'диктант', tf: 'читання', choice: 'читання', match: 'читання', gaps: 'читання', sim: 'симуляція' };

// Повідомлення бота викладачці: бот надіслав → Telegram прийняв
export function teacherItem(x) {
  const items = x.items || [];
  const title = items.length === 1
    ? items[0].title || [TASK_KIND[items[0].kind] || 'завдання', day(items[0].date)].filter(Boolean).join(' ')
    : items.length > 1 ? `${items.length} ${plural(items.length, 'завдання', 'завдання', 'завдань')} тижня` : T_KIND[x.kind] || x.kind;
  const days = items.length > 1 ? items.map((i) => day(i.date)).filter(Boolean) : [];
  // via: 'me' — від вашого акаунту у ваш чат із викладачкою, 'bot' — від бота (рішення учня 28.12)
  const steps = x.via === 'me'
    ? [['ok', x.manual ? 'Ви надіслали самі' : 'Від вас, у ваш чат', hm(x.at)], ['ok', 'Telegram прийняв', hm(x.at)]]
    : [['ok', 'Бот надіслав', hm(x.at)], x.ok ? ['ok', 'Telegram прийняв', hm(x.at)] : ['fail', 'Telegram', '—', 'не прийняв']];
  const meta = !x.ok && x.error ? [['Відповідь', `Telegram: ${x.error}`]] : [];
  if (x.meError) meta.push(['Від вас не вдалося', `Telegram: ${x.meError}`]);
  const alert = !x.ok && BLOCKED.test(x.error || '') ? { text: 'Викладачка, схоже, зупинила бота. Надішліть нове запрошення.', action: 'Запросити', kind: 'tg-teacher' } : null;
  return {
    key: x.at,
    at: x.at,
    icon: T_ICON[x.kind] || 'bell',
    title,
    sub: [T_KIND[x.kind] || x.kind, x.via === 'me' ? 'від вас' : '', hm(x.at), days.length ? days.join(', ') : ''].filter(Boolean).join(' · '),
    status: x.ok ? 'ok' : 'fail',
    steps,
    meta,
    alert,
  };
}

export const ME_FILTERS = [['all', 'Усі'], ['ok', 'Дійшло'], ['fail', 'Не дійшло']];
export const T_FILTERS = [['all', 'Усі'], ['ok', 'Дійшло'], ['fail', 'Помилка']];
export const TAG = { ok: 'Дійшло', via: 'Через Telegram', fail: 'Не дійшло', wait: 'Чекаю', unknown: 'Невідомо' };

export const counts = (items) => {
  const c = { all: items.length, ok: 0, via: 0, fail: 0, wait: 0, unknown: 0 };
  for (const i of items) c[i.status]++;
  return c;
};

// Підсумок за 7 днів для темної картки
export function summary(items, who, now = Date.now()) {
  const week = items.filter((i) => now - new Date(i.at) < 7 * DAY_MS && i.status !== 'wait' && i.status !== 'unknown');
  const c = counts(week);
  const n = week.length;
  const unk = items.filter((i) => now - new Date(i.at) < 7 * DAY_MS && i.status === 'unknown').length;
  if (!n && unk) return { ok: null, big: 'Підтверджених записів немає', line: `за 7 днів · ${unk} без відповіді Telegram` };
  if (!n) return { ok: null, big: who === 'me' ? 'За 7 днів нагадувань не було' : 'За 7 днів повідомлень не було', line: 'журнал ведеться з 24.12' };
  if (who === 'me') {
    if (c.ok === n) return { ok: true, big: 'Усе дійшло', line: `за 7 днів · ${n} ${plural(n, 'нагадування', 'нагадування', 'нагадувань')} у Telegram` };
    return { ok: false, big: `Дійшло ${c.ok} з ${n}`, line: `за 7 днів · ${c.fail} не прийняв Telegram` };
  }
  if (c.ok === n) return { ok: true, big: 'Усе дійшло', line: `за 7 днів · ${n} ${plural(n, 'повідомлення', 'повідомлення', 'повідомлень')}` };
  return { ok: false, big: `Дійшло ${c.ok} з ${n}`, line: `за 7 днів · ${c.fail} ${plural(c.fail, 'помилка', 'помилки', 'помилок')} Telegram` };
}

// Групи за датами (нові зверху); старше 7 днів — згорнуто під «<Місяць>, раніше»
export function groups(items, now = Date.now()) {
  const sorted = [...items].sort((a, b) => new Date(b.at) - new Date(a.at));
  const recent = [];
  const older = [];
  for (const i of sorted) (now - new Date(i.at) < 7 * DAY_MS ? recent : older).push(i);
  const byDay = (list) => {
    const out = [];
    for (const i of list) {
      const d = dm(i.at);
      if (out.length && out[out.length - 1].date === d) out[out.length - 1].items.push(i);
      else out.push({ date: d, today: new Date(i.at).toDateString() === new Date(now).toDateString(), items: [i] });
    }
    return out;
  };
  const olderLabel = older.length ? `${MONTHS[new Date(older[0].at).getMonth()]}, раніше` : null;
  return { recent: byDay(recent), older: byDay(older), olderLabel, olderCount: older.length };
}

export const nRecords = (n) => `${n} ${plural(n, 'запис', 'записи', 'записів')}`;

// Короткий стан для рядка в Опціях
export function shortState(items, who, now = Date.now()) {
  const week = items.filter((i) => now - new Date(i.at) < 7 * DAY_MS);
  const bad = week.filter((i) => i.status === 'fail').length;
  const unk = week.filter((i) => i.status === 'unknown').length;
  const last = [...items].sort((a, b) => new Date(b.at) - new Date(a.at))[0];
  return {
    value: !week.length ? 'записів немає' : bad ? `${bad} не дійшло` : unk ? 'є невідомі' : 'усе дійшло',
    unknown: !bad && unk > 0,
    bad: bad > 0,
    last: last ? `останнє: «${last.title}», ${new Date(last.at).toDateString() === new Date(now).toDateString() ? hm(last.at) : `${dm(last.at)} ${hm(last.at)}`}` : null,
  };
}

// Нагадування 24.12 о 9:00 пішло до появи журналу: старий код ставив позначку «1» ще до відправки,
// тож відповідь Telegram невідома. Показуємо це чесно, а не «дійшло».
export function legacyRemind(remindToday, log, now = Date.now()) {
  if (remindToday !== '1') return null;
  const today = new Date(now).toDateString();
  if ((log || []).some((x) => x.kind === 'remind' && new Date(x.at).toDateString() === today)) return null;
  const d = new Date(now);
  d.setHours(9, 0, 0, 0);
  return {
    key: 'remind-legacy',
    at: d.toISOString(),
    icon: 'clock',
    title: 'Нагадування',
    sub: '9:00 · до появи журналу',
    status: 'unknown',
    steps: [['ok', 'Бот почав надсилання', '9:00'], ['skip', 'Telegram', '—', 'відповідь не записана']],
    meta: [['Чому', 'повідомлення пішло до появи журналу, тож чи прийняв його Telegram, невідомо']],
    alert: null,
  };
}
