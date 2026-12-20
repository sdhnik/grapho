// Розклад: дні письма й уроків, час наступної перевірки.
// Перевірка Claude іде щогодини з 8:00 до 21:00 (за часом Кіпру; телефон і ПК у тому ж поясі).
export const DEFAULT_SCHEDULE = {
  writing: { 4: '11:00', 6: '15:00', 0: '15:00' }, // чт, сб, нд
  lessons: [1, 3, 5], // пн, ср, пт
};
export const CHECK_FIRST = 8;
export const CHECK_LAST = 21;

export function schedule() {
  try {
    return JSON.parse(localStorage.getItem('grapho.schedule')) || DEFAULT_SCHEDULE;
  } catch {
    return DEFAULT_SCHEDULE;
  }
}

export const isWritingDay = (d, s = schedule()) => d.getDay() in s.writing;
export const isLessonDay = (d, s = schedule()) => s.lessons.includes(d.getDay());

// Найближча перевірка після моменту `from` (наступна повна година в межах 8–21).
export function nextCheck(from = new Date()) {
  const d = new Date(from);
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  if (d.getHours() < CHECK_FIRST) d.setHours(CHECK_FIRST);
  else if (d.getHours() > CHECK_LAST) {
    d.setDate(d.getDate() + 1);
    d.setHours(CHECK_FIRST);
  }
  return d;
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
