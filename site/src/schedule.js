import { lockDay } from './holidays.js';
// Розклад: дні письма й уроків, час наступної перевірки.
// Перевірка Claude (час Кіпру): у дні письма щогодини о :05 з 8:05 до 21:05, в інші дні о 8:05 і 20:05.
// Дні письма для перевірки зафіксовано в запланованих завданнях (чт, сб, нд), тому тут окрема константа.
export const DEFAULT_SCHEDULE = {
  writing: { 4: '11:00', 6: '15:00', 0: '15:00' }, // чт, сб, нд
  lessons: [1, 3, 5], // пн, ср, пт
  notes: { 4: 'в офісі', 0: 'довше заняття' },
};
export const CHECK_MINUTE = 5;
export const CHECK_FIRST = 8;
export const CHECK_LAST = 21;
export const CHECK_DAYS_HOURLY = [4, 6, 0];
export const CHECK_HOURS_OTHER = [8, 20];

export function schedule() {
  try {
    const s = JSON.parse(localStorage.getItem('grapho.schedule'));
    return s && s.writing ? { ...DEFAULT_SCHEDULE, ...s } : DEFAULT_SCHEDULE;
  } catch {
    return DEFAULT_SCHEDULE;
  }
}
// Розклад спільний для ПК і телефона: лежить у state/profile.json, локально копія.
export function setSchedule(s) {
  try {
    localStorage.setItem('grapho.schedule', JSON.stringify(s));
  } catch {}
}

export const isWritingDay = (d, s = schedule()) => d.getDay() in s.writing;
export const isLessonDay = (d, s = schedule()) => s.lessons.includes(d.getDay());

// Найближча перевірка після моменту `from`.
export function checkHours(d) {
  if (CHECK_DAYS_HOURLY.includes(d.getDay())) return Array.from({ length: CHECK_LAST - CHECK_FIRST + 1 }, (_, i) => CHECK_FIRST + i);
  return CHECK_HOURS_OTHER;
}
export function nextCheck(from = new Date()) {
  const base = new Date(from);
  for (let add = 0; add < 8; add++) {
    const day = new Date(base);
    day.setDate(base.getDate() + add);
    for (const h of checkHours(day)) {
      const t = new Date(day);
      t.setHours(h, CHECK_MINUTE, 0, 0);
      if (t > base) return t;
    }
  }
  return null;
}

export const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

// Тиждень пн–нд, що містить дату
export function weekOf(d) {
  const start = new Date(d);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(start);
    x.setDate(start.getDate() + i);
    return x;
  });
}

export function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 12 ? 'Καλημέρα' : h < 18 ? 'Γεια σου' : 'Καλησπέρα';
}

// Межа змін завдання (рішення учня 24.12): після неї завдання вже не змінюється, навіть якщо викладач відповість пізніше.
// Сб і нд — пт 15:00 або попередній робочий день (тоді друкуються бланки на вихідні); інші дні — час письма з розкладу; читання — кінець дня.
export function lockTime(t, s = schedule()) {
  if (!t?.date) return null;
  const l = lockDay(t.date);
  const d = new Date(`${l.date}T12:00:00`);
  if (l.weekend) {
    d.setHours(15, 0, 0, 0);
    return d;
  }
  const dow = d.getDay();
  const at = !t.reading && (s.writing[dow] ?? s.writing[String(dow)]);
  if (at) {
    const [h, m] = at.split(':').map(Number);
    d.setHours(h, m || 0, 0, 0);
  } else d.setHours(23, 59, 59, 0);
  return d;
}
