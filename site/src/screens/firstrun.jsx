import { useEffect, useRef, useState } from 'preact/hooks';
import qrcode from 'qrcode-generator';
import { Header } from './ui.jsx';
import { Logo } from '../icons.jsx';
import { local, setLocal, useStore } from '../hooks.js';
import { DEVICE, getGh, hasToken, isPhone, verifyToken, writeJson, BUILD } from '../gh.js';
import { data, profile, refresh } from '../data.js';

const inYear = () => {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
};

// ---- звертання (граматичний рід) ----
export function Gender({ compact, onPick }) {
  useStore();
  const g = profile()?.gender || local('gender', null);
  const [err, setErr] = useState(null);
  async function pick(v) {
    setLocal('gender', v);
    setErr(null);
    onPick?.(v);
    if (hasToken()) {
      try {
        await writeJson('state/profile.json', { ...(profile() || {}), gender: v, exam: '2027-05-11', updated: new Date().toISOString(), app: BUILD }, 'Профіль: звертання');
        refresh();
      } catch (e) {
        setErr('Не вдалося зберегти в репозиторій, спробую пізніше.');
      }
    }
  }
  return (
    <div>
      {!compact && <p class="sub">Як до тебе звертатися у відгуках? Від цього залежать форми слів, наприклад «готовий» чи «готова».</p>}
      {compact && <p class="sub">Звертання у відгуках</p>}
      <div class="choice">
        <button aria-pressed={g === 'm'} onClick={() => pick('m')}>Чоловічий рід</button>
        <button aria-pressed={g === 'f'} onClick={() => pick('f')}>Жіночий рід</button>
      </div>
      {err && <p class="error">{err}</p>}
    </div>
  );
}

// ---- QR для телефона: зникає, щойно телефон підключився ----
export function PhoneQr({ onDone }) {
  const [done, setDone] = useState(false);
  const before = useRef(null);
  const { token, expires } = getGh();
  const url = `${location.origin}${location.pathname}#/connect?t=${encodeURIComponent(token)}${expires ? `&e=${expires}` : ''}`;
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const phones = () => Object.entries(data().tree).filter(([p]) => p.startsWith('state/devices/phone-')).map(([p, s]) => p + s);
  useEffect(() => {
    before.current = new Set(phones());
    const t = setInterval(async () => {
      await refresh();
      if (phones().some((x) => !before.current.has(x))) {
        setDone(true);
        clearInterval(t);
        setTimeout(() => onDone?.(), 2500);
      }
    }, 4000);
    return () => clearInterval(t);
  }, []);
  if (done) return <p class="pill" style={{ marginTop: '12px' }}>Телефон підключено</p>;
  return (
    <div style={{ marginTop: '12px' }}>
      <div class="qr" dangerouslySetInnerHTML={{ __html: qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }) }} />
      <p class="muted">Відскануй камерою телефона й відкрий посилання в Chrome. QR містить токен: не показуй його іншим. Він зникне, щойно телефон підключиться.</p>
    </div>
  );
}

// ---- підключення токеном ----
function TokenForm({ onOk }) {
  const [token, setToken] = useState('');
  const [exp, setExp] = useState(inYear());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  async function go(e) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await verifyToken(token, exp);
      await registerDevice();
      refresh();
      onOk();
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={go}>
      <ol class="sub small" style={{ paddingLeft: '20px' }}>
        <li>Відкрий <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">новий fine-grained токен</a> на GitHub.</li>
        <li>Expiration: 1 рік. Repository access: Only select repositories → <b>grapho-data</b>.</li>
        <li>Permissions → Repository → Contents: <b>Read and write</b>. Створи й скопіюй токен.</li>
      </ol>
      <label class="field"><span>Токен</span><input value={token} onInput={(e) => setToken(e.target.value)} placeholder="github_pat_…" autocomplete="off" spellcheck={false} /></label>
      <label class="field"><span>Діє до</span><input type="date" value={exp} onInput={(e) => setExp(e.target.value)} /></label>
      {err && <p class="error">{err}</p>}
      <button class="btn block" disabled={busy || !token.trim()}>{busy ? 'Перевіряю…' : 'Підключити'}</button>
    </form>
  );
}

async function registerDevice() {
  try {
    await writeJson(`state/devices/${DEVICE}.json`, { device: DEVICE, kind: isPhone() ? 'phone' : 'pc', connected_at: new Date().toISOString(), app: BUILD }, `Пристрій: ${DEVICE}`);
  } catch (e) {
    console.warn('пристрій', e);
  }
}

// ---- розкладка (ПК) ----
function Layout() {
  const [v, setV] = useState('');
  const greek = /[\u0370-\u03FF\u1F00-\u1FFF]/.test(v);
  const accent = /[άέήίόύώ]/.test(v.normalize('NFC'));
  return (
    <div>
      <p class="sub">Набери слово <b lang="el">καλημέρα</b> з наголосом. Наголос на грецькій розкладці Windows: клавіша <b>;</b>, потім літера.</p>
      <label class="field"><span>Перевірка</span><input value={v} onInput={(e) => setV(e.target.value)} lang="el" spellcheck={false} autocomplete="off" /></label>
      {v && (greek ? (accent ? <p class="pill">Усе працює</p> : <p class="pill warn">Грецька є, бракує наголосу</p>) : <p class="pill warn">Це не грецька розкладка. Додай її: Параметри → Час і мова → Мова → Додати мову → Ελληνικά.</p>)}
    </div>
  );
}

export function FirstRun() {
  useStore();
  const phone = isPhone();
  const steps = phone ? ['gender', 'connect', 'done'] : ['gender', 'connect', 'qr', 'layout', 'done'];
  const [i, setI] = useState(() => (hasToken() ? steps.indexOf(phone ? 'done' : 'qr') : 0));
  const step = steps[i];
  const next = () => setI(Math.min(i + 1, steps.length - 1));
  const g = profile()?.gender || local('gender', null);
  const finish = () => {
    setLocal('firstrun', new Date().toISOString());
    location.hash = '#/';
  };
  // токен з'явився (наприклад, після QR в іншій вкладці)
  useEffect(() => {
    if (step === 'connect' && hasToken()) next();
  });
  return (
    <>
      <header class="header"><Logo size={36} /><span class="wordmark" style={{ flex: 1 }}>Γράφω</span><span class="muted">{i + 1} з {steps.length}</span></header>
      <main class="main" style={{ maxWidth: '560px' }}>
        {step === 'gender' && (
          <div class="card">
            <h2>Вітаю в Γράφω</h2>
            <Gender onPick={() => setTimeout(next, 250)} />
            {g && <button class="btn block" style={{ marginTop: '14px' }} onClick={next}>Далі</button>}
          </div>
        )}
        {step === 'connect' && (
          <div class="card">
            <h2>Підключення</h2>
            {phone ? (
              <>
                <p class="sub">Відкрий Γράφω на компʼютері, підключи там токен і відскануй QR-код телефоном. Або встав токен тут.</p>
                <details><summary class="sub" style={{ cursor: 'pointer' }}>Ввести токен вручну</summary><TokenForm onOk={next} /></details>
              </>
            ) : (
              <>
                <p class="sub">Тексти й фото зберігаються в твоєму приватному репозиторії grapho-data. Потрібен токен GitHub лише з доступом до нього.</p>
                <TokenForm onOk={next} />
              </>
            )}
          </div>
        )}
        {step === 'qr' && (
          <div class="card">
            <h2>Телефон</h2>
            <p class="sub">Фото рукописів робитимеш телефоном. Відскануй цей код, щоб підключити його тим самим токеном.</p>
            <PhoneQr onDone={next} />
            <button class="btn outline" onClick={next}>Пізніше</button>
          </div>
        )}
        {step === 'layout' && (
          <div class="card">
            <h2>Грецька розкладка</h2>
            <Layout />
            <button class="btn block" style={{ marginTop: '10px' }} onClick={next}>Далі</button>
          </div>
        )}
        {step === 'done' && (
          <div class="card">
            <h2>Готово</h2>
            <p class="sub">На Головній чекає діагностика почерку: роздрукуй бланк D-01, перепиши текст від руки й сфотографуй його телефоном.</p>
            <p class="muted">Сповіщення зʼявляться в одному з наступних оновлень.</p>
            <button class="btn block" onClick={finish}>На Головну</button>
          </div>
        )}
      </main>
    </>
  );
}

// ---- #/connect?t=…: телефон відкрив посилання з QR ----
export function Connect({ q }) {
  const [state, setState] = useState('busy');
  const [err, setErr] = useState(null);
  useEffect(() => {
    const t = q.get('t');
    const e = q.get('e');
    // прибрати токен з адреси та історії
    history.replaceState(null, '', `${location.pathname}#/connect`);
    if (!t) {
      setState(hasToken() ? 'ok' : 'err');
      setErr('У посиланні немає токена. Відскануй QR ще раз.');
      return;
    }
    verifyToken(t, e)
      .then(registerDevice)
      .then(() => {
        refresh();
        setState('ok');
      })
      .catch((x) => {
        setErr(x.message);
        setState('err');
      });
  }, []);
  return (
    <>
      <header class="header"><Logo size={36} /><span class="wordmark" style={{ flex: 1 }}>Γράφω</span></header>
      <main class="main" style={{ maxWidth: '560px' }}>
        <div class="card">
          {state === 'busy' && <h2>Підключаю…</h2>}
          {state === 'ok' && (
            <>
              <h2>Телефон підключено</h2>
              <p class="sub">Додай Γράφω на головний екран: меню Chrome ⋮ → «Додати на головний екран».</p>
              <a class="btn block" href={local('firstrun', null) ? '#/' : '#/start'}>Далі</a>
            </>
          )}
          {state === 'err' && (
            <>
              <h2>Не вдалося</h2>
              <p class="error">{err}</p>
              <a class="btn secondary" href="#/start">Спробувати інакше</a>
            </>
          )}
        </div>
      </main>
    </>
  );
}
