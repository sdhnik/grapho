import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../icons.jsx';
import { goBack } from '../hooks.js';
import { pushLog, tgMe, tgMeLink, tgStatus } from '../push.js';
import { ME_FILTERS, T_FILTERS, TAG, counts, groups, legacyRemind, nRecords, pushItem, summary, teacherItem } from '../delivery.js';

// Журнал доставки за макетами DeliveryLog (телефон: вкладки) і DeliveryLogDesktop (ПК: дві колонки).
export function DeliveryLog({ q }) {
  const [tab, setTab] = useState(q?.get('tab') === 't' ? 't' : 'me');
  const [me, setMe] = useState(null);
  const [t, setT] = useState(null);
  const [linked, setLinked] = useState(true);
  const [wide, setWide] = useState(() => matchMedia('(min-width: 900px)').matches);
  useEffect(() => {
    const now = Date.now();
    tgMe().then((r) => setLinked(!!r.linked)).catch(() => {});
    pushLog().then((r) => setMe({ log: r.log || [], now })).catch(() => setMe({ error: true }));
    tgStatus().then((r) => setT({ log: r.log || [], teacher: !!r.teacher, remindToday: r.remindToday })).catch(() => setT({ error: true }));
    const mq = matchMedia('(min-width: 900px)');
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const meItems = me?.log ? me.log.map((x) => pushItem(x, Date.now(), linked)) : null;
  const tItems = t?.log ? [...t.log.map(teacherItem), legacyRemind(t.remindToday, t.log)].filter(Boolean) : null;
  const pick = (k) => { setTab(k); history.replaceState(null, '', k === 't' ? '#/log?tab=t' : '#/log'); };
  return (
    <>
      <header class="header page log-head">
        <a class="icon-btn" href="#/options" aria-label="Назад" onClick={(e) => { e.preventDefault(); goBack('#/options'); }}><Icon name="back" /></a>
        <div class="titles">
          <h1>Журнал доставки</h1>
          <div class="log-sub">Чи дійшли сповіщення і де застрягли</div>
        </div>
      </header>
      <main class="main log-main">
        {wide ? (
          <div class="log-cols">
            <Column who="me" title="Мені" sub="сповіщення на телефон" items={meItems} error={me?.error} />
            <Column who="t" title="Викладачці" sub="повідомлення бота в Telegram" items={tItems} error={t?.error} />
          </div>
        ) : (
          <>
            <nav class="log-tabs" aria-label="Чий журнал">
              <button aria-current={tab === 'me' ? 'page' : undefined} onClick={() => pick('me')}>Мені</button>
              <button aria-current={tab === 't' ? 'page' : undefined} onClick={() => pick('t')}>Викладачці</button>
            </nav>
            {tab === 'me' ? <Column who="me" items={meItems} error={me?.error} /> : <Column who="t" items={tItems} error={t?.error} />}
          </>
        )}
        <p class="log-note">Журнал показує доставку. Чи прочитано повідомлення, Telegram не повідомляє.</p>
      </main>
    </>
  );
}

function Column({ who, title, sub, items, error }) {
  const [flt, setFlt] = useState('all');
  const [open, setOpen] = useState(null);
  const [older, setOlder] = useState(false);
  if (error) return <section class="log-col">{title && <ColHead title={title} sub={sub} />}<p class="ofoot">Сервер Γράφω зараз недоступний. Спробуйте пізніше.</p></section>;
  if (!items) return <section class="log-col">{title && <ColHead title={title} sub={sub} />}<p class="ofoot">Завантажую…</p></section>;
  const s = summary(items, who);
  const c = counts(items);
  const F = who === 'me' ? ME_FILTERS : T_FILTERS;
  const shown = flt === 'all' ? items : items.filter((i) => i.status === flt);
  const g = groups(shown);
  // перший проблемний запис розгорнуто одразу, щоб було видно, де застрягло
  const firstBad = shown.find((i) => i.status === 'fail' || i.status === 'via' || i.status === 'unknown');
  const isOpen = (i) => (open === null ? firstBad && i.key === firstBad.key : open === i.key);
  const toggle = (i) => setOpen(isOpen(i) ? '' : i.key);
  return (
    <section class="log-col">
      {title && <ColHead title={title} sub={sub} />}
      <div class="log-sum">
        <span class={`log-sum-ico ${s.ok === null ? 'none' : s.ok ? 'ok' : 'warn'}`}><Icon name={s.ok === null ? 'clock' : s.ok ? 'check' : 'warn'} size={20} width={s.ok === null ? 2.4 : 3} /></span>
        <div><div class="log-sum-big">{s.big}</div><div class="log-sum-line">{s.line}</div></div>
      </div>
      <div class="log-flt" role="group" aria-label="Фільтр за статусом">
        {F.map(([k, label]) => (
          <button aria-pressed={flt === k} onClick={() => { setFlt(k); setOpen(null); }}>{label}<span>{c[k]}</span></button>
        ))}
      </div>
      {!shown.length ? (
        <p class="ofoot">{items.length ? 'Таких записів немає.' : 'Записів ще немає. Журнал ведеться з 24.12.'}</p>
      ) : (
        <div class="log-tl">
          <div class="log-rail" aria-hidden="true" />
          {g.recent.map((d, n) => <Group d={d} active={n === 0 && d.today} isOpen={isOpen} toggle={toggle} />)}
          {g.olderCount > 0 && (
            <div class="log-grp">
              <div class="log-date"><span class="log-dot" /></div>
              <button class="log-older" aria-expanded={older} onClick={() => setOlder(!older)}>
                {g.olderLabel}<span>{nRecords(g.olderCount)}</span><Icon name={older ? 'up' : 'down'} size={18} width={2.2} />
              </button>
            </div>
          )}
          {older && g.older.map((d) => <Group d={d} isOpen={isOpen} toggle={toggle} />)}
        </div>
      )}
    </section>
  );
}

const ColHead = ({ title, sub }) => <div class="log-colhead"><h2>{title}</h2><span>{sub}</span></div>;

function Group({ d, active, isOpen, toggle }) {
  return (
    <div class="log-grp">
      <div class="log-date"><span class={active ? 'on' : ''}>{d.date}</span><span class={`log-dot${active ? ' on' : ''}`} /></div>
      <div class="log-rows">{d.items.map((i) => <Row i={i} open={isOpen(i)} onToggle={() => toggle(i)} />)}</div>
    </div>
  );
}

function Row({ i, open, onToggle }) {
  return (
    <div class={`log-row${open ? ' open' : ''}`}>
      <button class="log-row-head" aria-expanded={open} onClick={onToggle}>
        <span class="log-ticon"><Icon name={i.icon} size={18} /></span>
        <span class="log-row-text"><span class="log-row-title">{i.title}</span><span class="log-row-sub">{i.sub}</span></span>
        <span class={`log-tag ${i.status}`}>{TAG[i.status]}</span>
        <Icon name={open ? 'up' : 'down'} size={18} width={2.2} />
      </button>
      {open && <Details i={i} />}
    </div>
  );
}

function Details({ i }) {
  const [msg, setMsg] = useState(null);
  const act = async () => {
    if (i.alert.kind === 'tg-teacher') { location.hash = '#/options?s=teacher'; return; }
    try { const r = await tgMeLink(); window.open(r.url, '_blank'); setMsg('Натисніть «Start» у боті, потім поверніться сюди.'); } catch (e) { setMsg(e.message); }
  };
  return (
    <div class="log-det">
      <div class="log-steps">
        <div class="log-steps-line" aria-hidden="true" />
        {i.steps.map(([st, label, time, note]) => (
          <div class={`log-step ${st}`}>
            <span class="log-step-dot">{st !== 'skip' && <Icon name={st === 'fail' ? 'cross' : 'check'} size={10} width={3.4} />}</span>
            <span class="log-step-label">{label}{note && <span> · {note}</span>}</span>
            <span class="log-step-time">{time}</span>
          </div>
        ))}
      </div>
      {i.meta.map(([k, v]) => <div class="log-meta"><span>{k}</span><span>{v}</span></div>)}
      {i.alert && (
        <div class="log-alert">
          <div>{i.alert.text}</div>
          <button onClick={act}>{i.alert.action}</button>
        </div>
      )}
      {msg && <p class="ofoot" role="status">{msg}</p>}
    </div>
  );
}
