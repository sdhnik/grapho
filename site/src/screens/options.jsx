import { useEffect, useState } from 'preact/hooks';
import { fmtDay, fmtTime, nDays } from './ui.jsx';
import { Icon } from '../icons.jsx';
import { local, setLocal, useStore } from '../hooks.js';
import { BUILD, forgetToken, getGh, isPhone, tokenDaysLeft } from '../gh.js';
import { data, profile, refresh, tasks, textFor } from '../data.js';
import { flush, queued, queueState } from '../queue.js';
import { isoDate, schedule, setSchedule } from '../schedule.js';
import { pushLog, pushReady, tgMe, tgMeForget, tgMeLink, syncPush, testPush, tgForget, tgInvite, tgSend, tgStatus, tgTestInvite } from '../push.js';
import { PhoneQr, Gender, saveProfile } from './firstrun.jsx';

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

export function Section({ title, right, children }) {
  return (
    <section class="osec">
      <div class="osec-head">
        <h2>{title}</h2>
        {right && <span class="osec-right">{right}</span>}
      </div>
      {children}
    </section>
  );
}

function Row({ title, sub, value, pill, onClick, open, last, lineAfter, children }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <>
      <Tag class={`orow${last && !open ? ' last' : ''}${open ? ' open' : ''}`} onClick={onClick} aria-expanded={onClick ? !!open : undefined}>
        <div class="orow-text">
          <div class="orow-title">{title}</div>
          {sub && <div class="orow-sub">{sub}</div>}
        </div>
        {pill && <span class="tpill">{pill}</span>}
        {value && <span class="orow-value">{value}</span>}
        {onClick && <span class={`chev${open ? ' open' : ''}`}><Icon name="chev" size={18} /></span>}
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
    <Section title="Розклад письма" right="пн, ср, пт — уроки">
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
    <Section title="Нагадування">
      {banner}
      {phone && perm === 'granted' && pushReady() && (
        <div class="otest-wrap">
          <button class="btn outline otest" onClick={test}><Icon name="bell" size={18} />Надіслати пробне сповіщення</button>
          <button class="btn outline otest" onClick={testLater} style={{ marginTop: '8px' }}><Icon name="clock" size={18} />Пробне через 2 хвилини</button>
          {msg && <p class="otest-msg" role="status">{msg}</p>}
          <PushLog />
          <MyTelegram />
        </div>
      )}
      <Toggle title="Час писати" sub="у день письма, якщо текст ще не почато" on={r.write} onChange={(v) => set('write', v)} />
      <Toggle title="Картки на сьогодні" sub="о 19:00, якщо не пройдені" on={r.cards} onChange={(v) => set('cards', v)} />
      <Toggle title="Відгук готовий" sub="після перевірки й коли викладач поставить оцінку" on={r.feedback} onChange={(v) => set('feedback', v)} />
      {msg && !(phone && perm === 'granted' && pushReady()) && <p class="ofoot">{msg}</p>}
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
  const [n, setN] = useState(local('cardsPerDay', 8));
  const step = (d) => {
    const v = Math.min(30, Math.max(3, n + d));
    setN(v);
    setLocal('cardsPerDay', v);
  };
  return (
    <Section title="Про мене">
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
  const [open, setOpen] = useState(false);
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
    <Section title="Синхронізація">
      {banner}
      <Row title="Тексти й фото" sub="приватний репозиторій GitHub" value="grapho-data" />
      <Row title="Перевірки" sub="у дні письма 8:05–21:05, в інші дні о 8:05 і 20:05" value="щогодини" />
      <Row
        title="Токен GitHub"
        sub={left !== null && left <= 14 ? (left > 0 ? `закінчується через ${left} дн.` : 'термін дії минув') : 'нагадаємо за 14 днів до кінця'}
        value={gh.expires ? `діє до ${dmy(gh.expires)}` : 'підключено'}
        open={open}
        onClick={() => setOpen(!open)}
        last
        lineAfter
      >
        <div class="orow-edit half">
          {!isPhone() && <button class="btn outline sm" onClick={() => setQr(!qr)}>{qr ? 'Сховати QR' : 'Підключити телефон'}</button>}
          <button class="btn outline sm" onClick={() => { if (confirm('Забути токен на цьому пристрої?')) { forgetToken(); location.hash = '#/start'; } }}>Забути токен</button>
        </div>
        {qr && <PhoneQr onDone={() => setQr(false)} />}
      </Row>
      <button class="btn outline block sync-btn" onClick={sync} disabled={busy}>
        <Icon name="sync" size={18} />
        {busy ? 'Синхронізую…' : 'Синхронізувати зараз'}
      </button>
    </Section>
  );
}

export function Options() {
  useStore();
  return (
    <>
      <header class="header page opt-head">
        <h1>Опції</h1>
        <span class="opt-sub">Розклад, нагадування, синхронізація</span>
      </header>
      <main class="main">
        <div class="opt-grid">
          <div class="opt-col">
            <Schedule />
            <Reminders />
          </div>
          <div class="opt-col">
            <About />
            <TeacherBot />
            <Sync />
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
  const testBtn = <button class="btn outline" disabled={busy} onClick={selfTest} style={{ marginTop: '10px' }}>Перевірити бота на собі</button>;
  return (
    <Section title="Викладач у Telegram">
      {st.error ? (
        <p class="ofoot">Сервер Γράφω зараз недоступний.</p>
      ) : !st.bot ? (
        <p class="ofoot">Бот ще не підключено: потрібен секрет TELEGRAM_BOT_TOKEN у репозиторії grapho.</p>
      ) : st.teacher ? (
        <>
          <Row title="Підключено" sub={`${st.teacher.name || 'викладач'} · з ${fmtShort(st.teacher.at)}`} value={st.last ? `надіслано ${fmtShort(st.last.at)}` : 'ще нічого не надсилали'} last />
          <div class="orow-edit half">
            <button class="btn outline" disabled={busy} onClick={() => run(tgSend, 'Надіслано викладачу.')}>Надіслати зараз</button>
            <button class="btn outline" disabled={busy} onClick={() => run(tgForget, 'Викладача відключено.')}>Відключити</button>
          </div>
          {testBtn}
          <TeacherLog log={st.log} remindToday={st.remindToday} />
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
// Журнал повідомлень викладачці: «Telegram прийняв» означає доставку боту Telegram, а не прочитання
const TG_KIND = { review: '📋 Погодження', remind: '📋 Нагадування', grade: '📝 Оцінка' };
const TASK_KIND = { copy: 'переписати', accents: 'наголоси', diagnostic: 'почерк', letter: 'лист', sentences: 'речення', message: 'повідомлення', minitext: 'мінітекст', tf: 'читання', choice: 'читання', match: 'читання', gaps: 'читання', sim: 'симуляція' };
function TeacherLog({ log, remindToday }) {
  const t = (iso) => { const d = new Date(iso); return `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const day = (iso) => (iso ? `${+iso.slice(8, 10)}.${iso.slice(5, 7)}` : '');
  const items = (x) => (x.items || []).map((i) => [day(i.date), TASK_KIND[i.kind] || i.kind].filter(Boolean).join(' ')).join(', ');
  const todayLogged = log?.some((x) => x.kind === 'remind' && new Date(x.at).toDateString() === new Date().toDateString());
  return (
    <div class="push-log tg-log">
      <div class="push-log-h">Бот надіслав викладачу</div>
      {log?.length ? log.slice(0, 6).map((x) => (
        <div class="push-log-r tg-log-r">
          <span><b>{TG_KIND[x.kind] || x.kind}</b>{items(x) ? ` · ${items(x)}` : ''}</span>
          <span>{t(x.at)} · {x.ok ? 'Telegram прийняв' : `помилка: ${x.error || 'невідома'}`}</span>
        </div>
      )) : <p class="ofoot" style={{ margin: 0 }}>Журнал ведеться з 24.12, записів ще немає.</p>}
      {!todayLogged && remindToday && <p class="ofoot" style={{ margin: '6px 0 0' }}>{remindToday === 'none' ? 'Сьогоднішнє нагадування не надсилали: усі завдання вже переглянуто.' : 'Сьогодні о 9:00 бот надіслав нагадування. Журналу тоді ще не було, тож відповідь Telegram не записана.'}</p>}
      <p class="ofoot" style={{ margin: '6px 0 0' }}>Telegram не повідомляє, чи прочитано повідомлення.</p>
    </div>
  );
}
const fmtShort = (iso) => { const d = new Date(iso); return `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}`; };

// Журнал сповіщень (як у викладача): сервер надіслав → телефон підтвердив → дубль у Telegram
function PushLog() {
  const [log, setLog] = useState(null);
  useEffect(() => { pushLog().then((r) => setLog(r.log || [])).catch(() => setLog([])); }, []);
  if (!log?.length) return null;
  const t = (iso) => { const d = new Date(iso); return `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const hm = (iso) => { const d = new Date(iso); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const status = (x) => {
    if (!x.log?.some((l) => l.st >= 200 && l.st < 300)) return 'сервіс сповіщень не прийняв';
    const out = ['сервер надіслав'];
    if (x.ackAt) out.push(`телефон отримав о ${hm(x.ackAt)}`);
    else if (x.id && Date.now() - new Date(x.at) < 5 * 60e3) out.push('чекаю підтвердження телефону');
    else if (x.id) out.push('телефон не підтвердив');
    if (x.tgAt) out.push(x.tgOk ? `дубль у Telegram о ${hm(x.tgAt)}` : `дубль у Telegram не пішов: ${x.tgError || 'помилка'}`);
    return out.join(' · ');
  };
  return (
    <div class="push-log tg-log">
      <div class="push-log-h">Сповіщення мені</div>
      {log.slice(-6).reverse().map((x) => (
        <div class="push-log-r tg-log-r">
          <span><b>{x.title}</b>{x.test ? ' · пробне' : ''}</span>
          <span>{t(x.at)} · {status(x)}</span>
        </div>
      ))}
      <p class="ofoot" style={{ margin: '6px 0 0' }}>Підтвердження телефону записуються з 24.12.</p>
    </div>
  );
}

// Дубль у Telegram учня: якщо телефон не підтвердив сповіщення за 5 хв
function MyTelegram() {
  const [st, setSt] = useState(null);
  const [msg, setMsg] = useState(null);
  const load = () => tgMe().then(setSt).catch(() => setSt({ error: true }));
  useEffect(() => { load(); }, []);
  if (!st || st.error) return null;
  return (
    <div class="push-log my-tg">
      <div class="push-log-h">Дубль у Telegram</div>
      <p class="ofoot" style={{ padding: '2px 0 8px' }}>{st.linked ? 'Підключено: якщо сповіщення не дійде на телефон за 5 хвилин, бот продублює його в Telegram.' : 'Якщо сповіщення не дійде на телефон за 5 хвилин, бот @GraphoGreekBot продублює його вам у Telegram.'}</p>
      {st.linked ? (
        <button class="btn outline sm" onClick={async () => { await tgMeForget().catch(() => {}); load(); }}>Відключити</button>
      ) : (
        <button class="btn outline sm" onClick={async () => { try { const r = await tgMeLink(); window.open(r.url, '_blank'); setMsg('Натисніть «Start» у боті, потім поверніться сюди.'); } catch (e) { setMsg(e.message); } }}>Підключити мій Telegram</button>
      )}
      {!st.linked && <button class="btn outline sm" style={{ marginLeft: '8px' }} onClick={load}>Перевірити</button>}
      {msg && <p class="otest-msg" role="status">{msg}</p>}
    </div>
  );
}
