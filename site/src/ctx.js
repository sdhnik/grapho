// Зведений контекст для status.js з поточних даних.
import { drillById, drillResults, drills, feedbackFor, tasks, textFor } from './data.js';
import { canEasy, easyId } from './daily.js';
import { isoDate } from './schedule.js';
import { queued, sentLocal } from './queue.js';
import { local } from './hooks.js';

// Результат короткої вправи: свій локальний (ще не синхронізований) або з репозиторію.
export const drillResult = (id) => local(`drill.${id}`, null) || drillResults().filter((r) => r.id === id).sort((a, b) => (b.at || '').localeCompare(a.at || ''))[0] || null;

// Дні, коли обрано «Сьогодні легко»: з результатів і з позначки на цьому пристрої.
export const easyDays = () => [...new Set([...drillResults().filter((r) => r.easy).map((r) => r.date), ...local('easy.days', [])])];

// Стан коротких вправ на сьогодні.
export function dailyToday(now = new Date()) {
  const today = isoDate(now);
  const days = easyDays();
  const easy = days.includes(today);
  const main = drills().find((t) => t.date === today && !t.easy) || null;
  const light = drillById(easyId(today));
  const drill = easy ? main || light : main;
  return { today, easy, drill, result: drill && drillResult(drill.id), canEasy: !!(main || light) && !easy && canEasy(days, today) };
}

export function statusCtx() {
  const d = dailyToday();
  return {
    drill: d.drill && !d.result ? d.drill : null,
    easy: d.easy,
    tasks: tasks(),
    textFor,
    feedbackFor,
    queuedIds: queued().map((q) => q.id),
    sentLocal: sentLocal(),
    seenFeedback: local('seen', {}),
  };
}
