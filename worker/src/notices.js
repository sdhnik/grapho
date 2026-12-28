// Які сповіщення надіслати зараз. Чиста функція: легко тестувати.

const TZ = 'Europe/Nicosia';
const DEFAULT_WRITING = { 4: '11:00', 6: '15:00', 0: '15:00' };
const DAILY_AT = '12:00';

// Дата, день тижня й хвилини доби за часом Кіпру.
export function nicosia(now) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(now).map((x) => [x.type, x.value]));
  const dow = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[p.weekday];
  return { date: `${p.year}-${p.month}-${p.day}`, dow, minutes: +p.hour * 60 + +p.minute };
}

const toMin = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + (m || 0);
};

// daily — короткі вправи з daily/ за id (завдання дня пн, вт, ср, пт); викладачці вони не йдуть.
export function dueNotices({ paths, tasks, daily = {}, profile, program, seenFeedback, now, window = 15 }) {
  const out = [];
  const has = new Set(paths);
  const title = (id) => (tasks[id] || daily[id])?.title_uk || 'твій текст';

  // 1. Відгук готовий (на першому запуску лише запам'ятовуємо наявні).
  if (Array.isArray(seenFeedback)) {
    const seen = new Set(seenFeedback);
    for (const p of paths) {
      const m = p.match(/^feedback\/([^/]+)\.json$/);
      if (!m || seen.has(m[1]) || /pilot|^S-/.test(m[1])) continue;
      out.push({ kind: 'feedback', once: `fb:${m[1]}`, data: { title: 'Відгук готовий', body: title(m[1]), url: `#/feedback/${encodeURIComponent(m[1])}` } });
    }
  }

  // 2. Час писати: у час із розкладу, якщо завдання на сьогодні ще не надіслане.
  const { date, dow, minutes } = nicosia(now);
  const writing = profile?.schedule?.writing || program?.writing_days || DEFAULT_WRITING;
  const at = writing[dow] ?? writing[String(dow)];
  if (at && minutes >= toMin(at) && minutes < toMin(at) + window) {
    const today = Object.values(tasks).filter((t) => t && t.date === date && !t.optional && !t.pilot && !has.has(`texts/${t.id}/text.json`));
    if (today.length) {
      const t = today.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))[0];
      // Тема симуляції відкривається лише з відліком, тож у сповіщенні її немає
      if (t.kind === 'sim') out.push({ kind: 'write', once: `write:${date}`, data: { title: 'Час писати', body: 'Симуляція іспиту', url: '#/sim' } });
      else out.push({ kind: 'write', once: `write:${date}`, data: { title: 'Час писати', body: `${t.title_uk || 'Завдання на сьогодні'}${t.minutes ? ` · ${t.minutes} хв` : ''}`, url: `#/write/${encodeURIComponent(t.id)}` } });
    }
  }

  // 3. Коротка вправа дня: у час із програми (daily.remind_at), якщо її ще не зроблено.
  // 4. Картки: о 19:00, якщо сьогодні жоден пристрій ще не відповідав на картки.
  const dailyAt = toMin(program?.daily?.remind_at || DAILY_AT);
  const dailyTime = minutes >= dailyAt && minutes < dailyAt + window;
  const evening = minutes >= 19 * 60 && minutes < 19 * 60 + window;
  const noCards = !paths.some((p) => p.startsWith('state/cards-log/') && p.endsWith(`/${date}.json`));
  const short = Object.values(daily).find((t) => t && t.date === date && !t.easy);
  const shortDone = short && (has.has(`texts/${short.id}/text.json`) || paths.some((p) => p.startsWith(`daily/results/${date}-`)));
  if (dailyTime && short && !shortDone) {
    out.push({ kind: 'write', once: `daily:${date}`, data: { title: 'Коротка вправа на сьогодні', body: `${short.title_uk} · ${short.minutes} хв${noCards ? ' і картки до 4 хв' : ''}. Втома? Обери «Сьогодні легко».`, url: short.kind === 'drill' ? `#/drill/${short.id}` : `#/write/${short.id}` } });
  }
  if (evening && noCards) {
    out.push({ kind: 'cards', once: `cards:${date}`, data: { title: 'Картки на сьогодні', body: 'До 4 хвилин: твої помилки й формули листа', url: '#/cardrun' } });
  }
  return out;
}
