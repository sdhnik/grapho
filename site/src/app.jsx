import { useEffect } from 'preact/hooks';
import { hasToken } from './gh.js';
import { loadSnapshot, refresh } from './data.js';
import { flush, loadQueue } from './queue.js';
import { local, useHash, useStore } from './hooks.js';
import { Icon, Logo } from './icons.jsx';
import { Home } from './screens/home.jsx';
import { Write } from './screens/write.jsx';
import { Sent } from './screens/sent.jsx';
import { Corrected, Feedback } from './screens/feedback.jsx';
import { flushOut } from './outbox.js';
import { dropPush } from './push.js';
import { Read, ReadResult } from './screens/read.jsx';
import { Practice } from './screens/practice.jsx';
import { Options } from './screens/options.jsx';
import { DeliveryLog } from './screens/deliverylog.jsx';
import { Blank } from './screens/blank.jsx';
import { FirstRun, Connect } from './screens/firstrun.jsx';
import { Progress } from './screens/progress.jsx';
import { SimHub, SimRead, SimResult, SimWrite } from './screens/sim.jsx';
import { Drill } from './screens/drill.jsx';
import { CardRun, Cards, CardsDone } from './screens/cards.jsx';

const NAV = [
  ['#/', 'home', 'Головна'],
  ['#/practice', 'practice', 'Практика'],
  ['#/progress', 'progress', 'Прогрес'],
  ['#/cards', 'cards', 'Картки'],
  ['#/options', 'options', 'Опції'],
];

function Nav({ hash }) {
  const top = '#/' + (hash.slice(2).split(/[/?]/)[0] || '');
  const active = (h) => (h === '#/' ? ['#/', '#/write', '#/sent', '#/feedback', '#/corrected', '#/drill'].includes(top) : h === '#/practice' ? ['#/practice', '#/read', '#/readres'].includes(top) : h === '#/cards' ? ['#/cards', '#/cardrun', '#/cardsdone'].includes(top) : h === '#/options' ? ['#/options', '#/log'].includes(top) : top === h);
  return (
    <nav class="nav" aria-label="Розділи">
      <div class="brand"><Logo size={36} /> Γράφω</div>
      {NAV.map(([h, icon, label]) => (
        <>
          {h === '#/options' && <div class="spacer" />}
          <a href={h} aria-current={active(h) ? 'page' : undefined}>
            <span class="ico"><Icon name={icon} /></span>
            {label}
          </a>
        </>
      ))}
    </nav>
  );
}

function route(hash) {
  const [path, query = ''] = hash.slice(1).split('?');
  const q = new URLSearchParams(query);
  const parts = path.split('/').filter(Boolean);
  return { name: parts[0] || 'home', arg: parts[1] ? decodeURIComponent(parts[1]) : null, q };
}

export function App() {
  useStore();
  const hash = useHash();
  const r = route(hash);

  useEffect(() => {
    loadSnapshot();
    loadQueue().then(() => flush());
    flushOut();
    dropPush().catch(() => {});
    refresh();
    const vis = () => {
      if (document.visibilityState === 'visible') {
        refresh();
        flush();
        flushOut();
      }
    };
    const online = () => flush();
    document.addEventListener('visibilitychange', vis);
    addEventListener('online', online);
    const t = setInterval(() => document.visibilityState === 'visible' && refresh(), 120000);
    return () => {
      document.removeEventListener('visibilitychange', vis);
      removeEventListener('online', online);
      clearInterval(t);
    };
  }, []);

  // сторінки без меню
  if (r.name === 'blank') return <Blank code={r.q.get('code')} codes={r.q.get('codes')} />;
  if (r.name === 'connect') return <Connect q={r.q} />;
  // перший запуск, поки не пройдено; письмо й надсилання діагностики працюють і під час нього
  if (!hasToken() || r.name === 'start' || (!local('firstrun', null) && !['write', 'sent'].includes(r.name))) return <FirstRun />;

  let screen;
  switch (r.name) {
    case 'write': screen = <Write id={r.arg} q={r.q} />; break;
    case 'sent': screen = <Sent id={r.arg} />; break;
    case 'feedback': screen = <Feedback id={r.arg} />; break;
    case 'corrected': screen = <Corrected id={r.arg} q={r.q} />; break;
    case 'practice': screen = <Practice />; break;
    case 'read': screen = <Read id={r.arg} />; break;
    case 'readres': screen = <ReadResult id={r.arg} />; break;
    case 'sim': screen = <SimHub />; break;
    case 'simw': screen = <SimWrite id={r.arg} />; break;
    case 'simr': screen = <SimRead id={r.arg} q={r.q} />; break;
    case 'simres': screen = <SimResult id={r.arg} />; break;
    case 'options': screen = <Options q={r.q} />; break;
    case 'log': screen = <DeliveryLog q={r.q} />; break;
    case 'progress': screen = <Progress />; break;
    case 'drill': screen = <Drill id={r.arg} />; break;
    case 'cards': screen = <Cards />; break;
    case 'cardrun': screen = <CardRun deck={r.arg || null} />; break;
    case 'cardsdone': screen = <CardsDone />; break;
    default: screen = <Home />;
  }
  // екрани завдання й відгуку на телефоні без нижнього меню, як на макетах
  const focus = ['write', 'sent', 'feedback', 'corrected', 'read', 'readres', 'cardrun', 'cardsdone', 'drill', 'simw', 'simr', 'log'].includes(r.name);
  return (
    <div class={`shell${focus ? ' focus' : ''}`}>
      <Nav hash={hash} />
      <div>{screen}</div>
    </div>
  );
}
