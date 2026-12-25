import { useEffect, useState } from 'preact/hooks';
import { fmtDay, fmtTime, nDays } from './ui.jsx';
import { Icon } from '../icons.jsx';
import { local, setLocal, useStore } from '../hooks.js';
import { BUILD, forgetToken, getGh, isPhone, tokenDaysLeft } from '../gh.js';
import { data, profile, refresh, tasks, textFor } from '../data.js';
import { DAY_MAX } from '../cards.js';
import { flush, queued, queueState } from '../queue.js';
import { isoDate, schedule, setSchedule } from '../schedule.js';
import { pushLog, pushReady, tgMe, tgMeForget, tgMeLink, syncPush, testPush, tgForget, tgInvite, tgSend, tgStatus, tgTestInvite } from '../push.js';
import { PhoneQr, Gender, saveProfile } from './firstrun.jsx';
import { legacyRemind, pushItem, shortState, teacherItem } from '../delivery.js';

// Опції за макетами Options / OptionsScrolled / OptionsDesktop.
const DAY = { 1: 'Понеділок', 2: 'Вівторок', 3: 'Середа', 4: 'Четвер', 5: 'Пʼятниця', 6: 'Субота', 0: 'Неділя' };
const order = (d) => (+d + 6) % 7;
const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const longDate = (iso) => {
  const d = new Date(`${iso}T12:00:00`);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};
const dmy = (iso) => iso.split('-').reverse().join('.');
const daysTo = (iso) => Math.max(0, Math.ceil((new Date(`${iso}T09:00:00`) - new Date()) / 86400000));

export function Section({ title, right, order, id, children }) {
  return (
    <section class="osec" id={id} style={order ? { order } : undefined}>
      <div class="osec-head">
        <h2>{title}</h2>
        {right && <span class="osec-right">{right}</span>}
      </div>
      {children}
    </section>
  );
}

function Row({ title, sub, value, valueCls, pill, onClick, href, open, last, lineAfter, children }) {
  const Tag = href ? 'a' : onClick ? 'button' : 'div';
  return (
    <>
      <Tag class={`orow${last && !open ? ' last' : ''}${open ? ' open' : ''}${href ? ' orow-link' : ''}`} href={href} onClick={onClick} aria-expanded={onClick && !href ? !!open : undefined}>
        <div class="orow-text">
          <div class="orow-title">{title}</div>
          {sub && <div class="orow-sub">{sub}</div>}
        </div>
        {pill && <span class="tpill">{pill}</span>}
        {value && <span class={`orow-value${valueCls ? ' ' + valueCls : ''}`}>{value}</span>}
        {(onClick || href) && <span class={`chev${open && !href ? ' open' : ''}`}><Icon name="chev" size={18} /></span>}
      </Tag>
      {open && <div class={`orow-panel${last && !lineAfter ? ' last' : ''}`}>{children}</div>}
    </>
  );
}

function Toggle({ title, sub, on, onChange }) {
  return (
    <label class="orow toggle-row">
      <div class="orow-text">
        <div class="orow-title">{title}</div>
        <div class="orow-sub">{sub}</div>
      </div>
      <input type="checkbox" class="toggle" checked={on} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function Banner({ icon, title, sub, tone = 'ok', children }) {
  return (
    <div class={`obanner ${tone}`}>
      <div class="obanner-row">
        <Icon name={icon} size={18} />
        <div style={{ flex: '1' }}>
          <div class="obanner-title">{title}</div>
          {sub && <div class="obanner-sub">{sub}</div>}
        </div>
      </div>
      {children}
    </div>
  );
}

// ---- Розклад письма ----
function Schedule() {
  const s = schedule();
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState(null);
  const [, force] = useState(0);
  const days = Object.keys(s.writing).sort((a, b) => order(a) - order(b));
  async function save(next) {
    setSchedule(next);
    force((x) => x + 1);
    setErr(null);
    try {
      await saveProfile({ schedule: next }, 'Розклад письма');
    } catch {
      setErr('Збережено на цьому пристрої. У репозиторій запишу пізніше.');
    }
  }
  const setTime = (d, t) => t && save({ ...s, writing: { ...s.writing, [d]: t } });
  const remove = (d) => {
    const w = { ...s.writing };
    delete w[d];
    setOpen(null);
    save({ ...s, writing: w });
  };
  const add = (d) => {
    setAdding(false);
    setOpen(String(d));
    save({ ...s, writing: { ...s.writing, [d]: '15:00' } });
  };
  const free = [1, 2, 3, 4, 5, 6, 0].filter((d) => !(d in s.writing));
  return (
    <Section title="Розклад письма" right="пн, ср, пт — уроки" order={1}>
      {days.map((d) => (
        <Row title={DAY[d]} sub={s.notes?.[d]} pill={s.writing[d]} open={open === d} onClick={() => setOpen(open === d ? null : d)}>
          <div class="orow-edit">
            <label class="time-field">
              <span>Початок</span>
              <input type="time" value={s.writing[d]} onChange={(e) => setTime(d, e.target.value)} />
            </label>
            {days.length > 1 && <button class="btn outline sm" onClick={() => remove(d)}>Прибрати день</button>}
          </div>
        </Row>
      ))}
      {adding ? (
        <div class="orow-panel last">
          <div class="chips-row">
            {free.map((d) => (
              <button class="btn outline sm" onClick={() => add(d)}>{DAY[d]}</button>
            ))}
            <button class="btn outline sm" onClick={() => setAdding(false)}>Скасувати</button>
          </div>
        </div>
      ) : (
        free.length > 0 && (
          <button class="olink" onClick={() => setAdding(true)}>
            <Icon name="plus" size={18} />
            Додати день
          </button>
        )
      )}
      {err && <p class="ofoot">{err}</p>}
    </Section>
  );
}

// ---- Нагадування ----
function Reminders() {
  const phone = isPhone();
  const perm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
  const [, force] = useState(0);
  const r = local('reminders', { write: true, cards: true, feedback: true });
  const [msg, setMsg] = useState(null);
  const set = (k, v) => {
    setLocal('reminders', { ...r, [k]: v });
    force((x) => x + 1);
    syncPush().catch(() => setMsg('Не вдалося зберегти вибір на сервері. Спробую ще раз пізніше.'));
  };
  async function ask() {
    try {
      await Notification.requestPermission();
      await syncPush();
    } catch {}
    force((x) => x + 1);
  }
  async function testLater() {
    setMsg('Надсилаю…');
    try {
      await syncPush();
      const r = await testPush([{ title: 'Час писати', body: 'Пробне: сповіщення доходять, навіть коли Γράφω закритий.', url: '#/options' }], true);
      setMsg(r.later ? 'Сповіщення прийде приблизно за 2–3 хвилини. Закрий Γράφω й заблокуй екран.' : 'Не вдалося запланувати.');
    } catch (e) {
      setMsg(e.message);
    }
  }
  async function test() {
    setMsg('Надсилаю…');
    try {
      await syncPush();
      // ті самі тексти, що приходитимуть: найближче завдання й відгук на пробний текст
      const now = isoDate(new Date());
      const next = tasks().find((t) => !t.optional && t.date && t.date >= now && !textFor(t.id)) || tasks().find((t) => !t.optional);
      const sample = tasks().find((t) => t.sample);
      const r = await testPush([
        { title: 'Час писати', body: next ? `${next.title_uk || 'Завдання на сьогодні'}${next.minutes ? ` · ${next.minutes} хв` : ''}` : 'Завдання на сьогодні', url: next ? `#/write/${next.id}` : '#/' },
        { title: 'Відгук готовий', body: sample?.title_uk || 'твій текст', url: sample ? `#/feedback/${sample.id}` : '#/practice' },
        { title: 'Оцінка викладача', body: `8 / 10 · ${sample?.title_uk || 'твій текст'}`, url: sample ? `#/feedback/${sample.id}` : '#/practice' },
      ]);
      setMsg(r.status >= 200 && r.status < 300 ? 'Надіслано три пробні: «Час писати», «Відгук готовий» і «Оцінка викладача». Мають з’явитися за кілька секунд.' : `Сервер сповіщень відповів ${r.status}.`);
    } catch (e) {
      setMsg(e.message);
    }
  }
  let banner;
  if (!phone) banner = <Banner icon="bell" title="Лише на телефоні" sub="на ПК сповіщення не приходять" />;
  else if (perm === 'granted') banner = <Banner icon="bell" title="Дозволено на телефоні" sub="на ПК сповіщення не приходять" />;
  else
    banner = (
      <Banner tone="warn" icon="bell" title="Сповіщення не дозволено" sub={perm === 'denied' ? 'дозволь у налаштуваннях Chrome для цього сайту' : 'без дозволу нагадування не прийдуть'}>
        {perm === 'default' && <button class="btn sm obanner-btn" onClick={ask}>Дозволити сповіщення</button>}
      </Banner>
    );
  return (
    <Section title="Нагадування" order={2}>
      {banner}
      <Toggle title="Час писати" sub="у день письма, якщо текст ще не почато" on={r.write} onChange={(v) => set('write', v)} />
      <Toggle title="Картки на сьогодні" sub="о 19:00, якщо не пройдені" on={r.cards} onChange={(v) => set('cards', v)} />
      <Toggle title="Відгук готовий" sub="після перевірки й коли викладач поставить оцінку" on={r.feedback} onChange={(v) => set('feedback', v)} />
      {pushReady() && <MyTelegram />}
      {pushReady() && <PushLogRow />}
      {phone && perm === 'granted' && pushReady() && (
        <div class="orow-edit half otest-pair">
          <button class="btn outline" onClick={test}><Icon name="bell" size={18} />Пробне сповіщення</button>
          <button class="btn outline" onClick={testLater}><Icon name="clock" size={18} />Пробне через 2 хв</button>
        </div>
      )}
      {msg && <p class="ofoot" role="status">{msg}</p>}
      <p class="ofoot">{pushReady() ? 'Картки нагадають о 19:00, якщо сьогодні їх ще не пройдено.' : 'Сповіщення запрацюють, щойно сервер Γράφω буде підключено.'}</p>
    </Section>
  );
}

// ---- Про мене ----
function About() {
  const p = profile() || {};
  const g = p.gender || local('gender', null);
  const exam = p.exam || '2027-05-11';
  const [open, setOpen] = useState(false);
  const [n, setN] = useState(Math.min(DAY_MAX, local('cardsPerDay', DAY_MAX)));
  const step = (d) => {
    const v = Math.min(DAY_MAX, Math.max(3, n + d));
    setN(v);
    setLocal('cardsPerDay', v);
  };
  return (
    <Section title="Про мене" order={3}>
      <Row title="Граматичний рід" sub="для закінчень у листах" value={g ? 'налаштовано' : 'не вибрано'} open={open} onClick={() => setOpen(!open)}>
        <Gender compact onPick={() => setTimeout(() => setOpen(false), 300)} />
      </Row>
      <Row title="Дата іспиту" sub={nDays(daysTo(exam))} value={longDate(exam)} />
      <div class="orow last">
        <div class="orow-text">
          <div class="orow-title">Картки на день</div>
          <div class="orow-sub">≈ {Math.max(1, Math.round(n * 0.4))} хвилини</div>
        </div>
        <div class="stepper">
          <button aria-label="Менше" onClick={() => step(-1)}>−</button>
          <span>{n}</span>
          <button aria-label="Більше" onClick={() => step(1)}>+</button>
        </div>
      </div>
    </Section>
  );
}

// ---- Синхронізація ----
function Sync() {
  const d = data();
  const q = queued();
  const qs = queueState();
  const gh = getGh();
  const left = tokenDaysLeft();
  const [qr, setQr] = useState(false);
  const [busy, setBusy] = useState(false);
  const when = d.at ? `${fmtDay(d.at)} о ${fmtTime(d.at)}` : 'ще не було';
  let banner;
  if (d.error?.kind === 'token' || qs.error?.kind === 'token') banner = <Banner tone="err" icon="warn" title="Токен не працює" sub="створи новий і підключи ще раз" />;
  else if (d.error?.kind === 'net') banner = <Banner tone="warn" icon="warn" title="Немає звʼязку" sub={`останнє оновлення: ${when}`} />;
  else if (d.error) banner = <Banner tone="warn" icon="warn" title="Не вдалося оновити" sub={d.error.msg} />;
  else banner = <Banner icon="check" title={q.length ? 'Чекає надсилання' : 'Синхронізовано'} sub={`${when} · ${q.length ? `у черзі ${q.length}` : 'у черзі нічого'}`} />;
  async function sync() {
    setBusy(true);
    await Promise.all([refresh(), flush()]).catch(() => {});
    setBusy(false);
  }
  return (
    <Section title="Синхронізація" order={4}>
      {banner}
      <Row title="Тексти й фото" sub="приватний репозиторій GitHub" value="grapho-data" />
      <Row title="Перевірки" sub="у дні письма 8:05–21:05, в інші дні о 8:05 і 20:05" value="щогодини" />
      <Row
        title="Токен GitHub"
        sub={left !== null && left <= 14 ? (left > 0 ? `закінчується через ${left} дн.` : 'термін дії минув') : 'нагадаємо за 14 днів до кінця'}
        value={gh.expires ? `діє до ${dmy(gh.expires)}` : 'підключено'}
        last
      />
      <div class={`orow-edit${isPhone() ? '' : ' half'}`}>
        {!isPhone() && <button class="btn outline" onClick={() => setQr(!qr)}>{qr ? 'Сховати QR' : 'Підключити телефон'}</button>}
        <button class="btn outline" onClick={() => { if (confirm('Забути токен на цьому пристрої?')) { forgetToken(); location.hash = '#/start'; } }}>Забути токен</button>
      </div>
      {qr && <PhoneQr onDone={() => setQr(false)} />}
      <button class="btn outline block sync-btn" onClick={sync} disabled={busy}>
        <Icon name="sync" size={18} />
        {busy ? 'Синхронізую…' : 'Синхронізувати зараз'}
      </button>
    </Section>
  );
}

export function Options({ q }) {
  useStore();
  useEffect(() => {
    if (q?.get('s') === 'teacher') setTimeout(() => document.getElementById('teacher')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 400);
  }, []);
  return (
    <>
      <header class="header page opt-head">
        <h1>Опції</h1>
        <span class="opt-sub">Розклад, нагадування, синхронізація, викладач</span>
      </header>
      <main class="main">
        <div class="opt-grid">
          <div class="opt-col">
            <Schedule />
            <About />
            <Sync />
          </div>
          <div class="opt-col">
            <Reminders />
            <TeacherBot />
          </div>
        </div>
        <p class="muted version">Версія {BUILD}</p>
      </main>
    </>
  );
}

// ---- Викладач у Telegram: завдання на погодження надсилаються автоматично ----
function TeacherBot() {
  const [st, setSt] = useState(null);
  const [invite, setInvite] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const load = () => tgStatus().then(setSt).catch(() => setSt({ error: true }));
  useEffect(() => { if (getGh().token) load(); }, []);
  if (!getGh().token || !st) return null;
  const run = async (fn, ok) => {
    setBusy(true); setMsg(null);
    try { await fn(); if (ok) setMsg(ok); await load(); } catch { setMsg('Не вдалося. Перевір інтернет і спробуй ще раз.'); } finally { setBusy(false); }
  };
  const share = async () => {
    if (navigator.share) { try { await navigator.share({ title: 'Γράφω', text: 'Ασκήσεις για έγκριση στο Telegram', url: invite.url }); return; } catch {} }
    await navigator.clipboard?.writeText(invite.url); setMsg('Посилання скопійовано.');
  };
  // Перевірка на собі: одноразове тестове посилання, чат викладача не змінюється, справжні завдання не позначаються
  const selfTest = () => run(async () => { const r = await tgTestInvite(); window.open(r.url, '_blank'); }, 'Відкрий бота й натисни «Start»: прийде те саме, що побачить викладач, але з тестовою сторінкою.');
  const testBtn = <button class="btn outline block otest-self" disabled={busy} onClick={selfTest}>Перевірити бота на собі</button>;
  return (
    <Section title="Викладач у Telegram" order={5} id="teacher" right={st.username ? `@${st.username}` : null}>
      {st.error ? (
        <p class="ofoot">Сервер Γράφω зараз недоступний.</p>
      ) : !st.bot ? (
        <p class="ofoot">Бот ще не підключено: потрібен секрет TELEGRAM_BOT_TOKEN у репозиторії grapho.</p>
      ) : st.teacher ? (
        <>
          <Row title="Підключено" sub={`${st.teacher.name || 'викладач'} · з ${fmtShort(st.teacher.at)}`} value={lastSent(st) ? `надіслано ${fmtShort(lastSent(st))}` : 'ще нічого не надсилали'} />
          <TeacherLogRow log={st.log} remindToday={st.remindToday} />
          <div class="orow-edit half">
            <button class="btn outline" disabled={busy} onClick={() => run(tgSend, 'Надіслано викладачу.')}>Надіслати зараз</button>
            <button class="btn outline" disabled={busy} onClick={() => run(tgForget, 'Викладача відключено.')}>Відключити</button>
          </div>
          {testBtn}
          <p class="ofoot">Нові завдання бот надсилає сам: щопонеділка завдання тижня, у середу нагадування, якщо щось без відповіді.</p>
        </>
      ) : invite ? (
        <>
          <p class="ofoot" style={{ marginTop: 0 }}>Надішли це посилання викладачу один раз. Коли викладач натисне «Start», нові завдання приходитимуть автоматично. Посилання діє 7 днів і спрацює лише один раз.</p>
          <div class="rv-link"><input readOnly value={invite.url} onFocus={(e) => e.target.select()} /><button class="btn" onClick={share}>{navigator.share ? 'Надіслати' : 'Копіювати'}</button></div>
          <button class="btn outline" disabled={busy} onClick={load} style={{ marginTop: '10px' }}>Перевірити підключення</button>
        </>
      ) : (
        <>
          <p class="ofoot" style={{ marginTop: 0 }}>Бот @{st.username} надсилатиме викладачу нові завдання на погодження без тебе.</p>
          <button class="btn" disabled={busy} onClick={() => run(async () => setInvite(await tgInvite()))}>Запросити викладача</button>
          {testBtn}
        </>
      )}
      {msg && <p class="ofoot" role="status">{msg}</p>}
    </Section>
  );
}
// Рядок «Журнал доставки» викладачці → окремий екран (макет OptionsDesktop / OptionsScrolled)
function TeacherLogRow({ log, remindToday }) {
  const items = [...(log || []).map(teacherItem), legacyRemind(remindToday, log)].filter(Boolean);
  const st = shortState(items, 't');
  return <Row title="Журнал доставки" sub="що бот надіслав викладачці" value={st.value} valueCls={st.bad ? 'bad' : st.unknown ? '' : 'good'} href="#/log?tab=t" />;
}
// останнє успішне повідомлення викладачці: погодження (tg:last) або будь-який запис журналу
const lastSent = (st) => [st.last?.at, ...(st.log || []).filter((x) => x.ok).map((x) => x.at)].filter(Boolean).sort().pop();
const fmtShort = (iso) => { const d = new Date(iso); return `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}`; };

// Рядок «Журнал доставки» мені → окремий екран
function PushLogRow() {
  const [log, setLog] = useState(null);
  useEffect(() => { pushLog().then((r) => setLog(r.log || [])).catch(() => setLog([])); }, []);
  if (!log) return null;
  const st = shortState(log.map((x) => pushItem(x)), 'me');
  return <Row title="Журнал доставки" sub={st.last || 'що й коли надіслано на телефон'} value={st.value} valueCls={st.bad ? 'bad' : 'good'} href="#/log" />;
}

// Дубль у Telegram учня: якщо телефон не підтвердив сповіщення за 5 хв
function MyTelegram() {
  const [st, setSt] = useState(null);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState(null);
  const load = () => tgMe().then(setSt).catch(() => setSt({ error: true }));
  useEffect(() => { load(); }, []);
  if (!st || st.error) return null;
  return (
    <Row title="Дубль у Telegram" sub="якщо телефон не підтвердить сповіщення за 5 хв" value={st.linked ? 'підключено' : 'не підключено'} valueCls={st.linked ? 'good' : ''} open={open} onClick={() => setOpen(!open)}>
      <p class="ofoot" style={{ marginTop: 0 }}>{st.linked ? 'Якщо сповіщення не дійде на телефон за 5 хвилин, бот продублює його в Telegram.' : 'Якщо сповіщення не дійде на телефон за 5 хвилин, бот @GraphoGreekBot продублює його вам у Telegram.'}</p>
      <div class="orow-edit half">
        {st.linked ? (
          <button class="btn outline" onClick={async () => { await tgMeForget().catch(() => {}); load(); }}>Відключити</button>
        ) : (
          <>
            <button class="btn outline" onClick={async () => { try { const r = await tgMeLink(); window.open(r.url, '_blank'); setMsg('Натисніть «Start» у боті, потім поверніться сюди.'); } catch (e) { setMsg(e.message); } }}>Підключити</button>
            <button class="btn outline" onClick={load}>Перевірити</button>
          </>
        )}
      </div>
      {msg && <p class="otest-msg" role="status">{msg}</p>}
    </Row>
  );
}
