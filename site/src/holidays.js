// Офіційні вихідні Кіпру (рішення учня 24.12: у ці дні викладачці нічого не надсилаємо, повідомлення
// переносяться на попередній робочий день). Лише загальні вихідні, без днів тільки для держслужби (24.12, Великий вівторок).
// Православний Великдень 2027 — 2 травня. Копія: worker/src/holidays.js (тест перевіряє, що вони однакові).
export const HOLIDAYS = [
  '2026-12-25', '2026-12-26',
  '2027-01-01', '2027-01-06', '2027-03-15', '2027-03-25', '2027-04-01', '2027-04-30', '2027-05-01', '2027-05-03',
  '2027-06-21', '2027-08-15', '2027-10-01', '2027-10-28', '2027-12-25', '2027-12-26',
];
// Разово (рішення учня 24.12): пт 25.12.2026 вихідний, але повідомлення йдуть як у звичайну пʼятницю.
export const WORK_ANYWAY = ['2026-12-25'];
const sh = (iso, d) => { const x = new Date(`${iso}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
export const dowOf = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();
export const isWorkday = (iso) => dowOf(iso) >= 1 && dowOf(iso) <= 5 && (!HOLIDAYS.includes(iso) || WORK_ANYWAY.includes(iso));
// Той самий день, якщо робочий, інакше найближчий попередній робочий
export function workdayOnOrBefore(iso) {
  let d = iso;
  while (!isWorkday(d)) d = sh(d, -1);
  return d;
}
// Межа змін завдання: сб і нд — пт 15:00 (або попередній робочий день); інші дні — час письма в сам день.
export function lockDay(iso) {
  const dow = dowOf(iso);
  if (dow === 6 || dow === 0) return { date: workdayOnOrBefore(sh(iso, dow === 6 ? -1 : -2)), weekend: true };
  return { date: iso, weekend: false };
}
export const shiftDate = sh;
