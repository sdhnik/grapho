import { syncPush } from '../push.js';
import { useEffect, useRef, useState } from 'preact/hooks';
import qrcode from 'qrcode-generator';
import { Icon, Logo } from '../icons.jsx';
import { local, setLocal, useStore } from '../hooks.js';
import { DEVICE, getGh, hasToken, isPhone, verifyToken, writeJson, BUILD } from '../gh.js';
import { data, profile, refresh, textFor } from '../data.js';
import { queued, sentLocal } from '../queue.js';
import { BlankSheet } from './blank.jsx';

// Перший запуск за макетами FirstRun (телефон), FirstRunDesktop, FirstRunScan, FirstRunNotify, FirstRunBlankDesktop.
const DIAG = 'D-01';
const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new';
const dmy = (iso) => (iso ? iso.split('-').reverse().join('.') : '');

// Запис у state/profile.json зі злиттям.
export async function saveProfile(patch, message) {
  if (!hasToken()) return;
  await writeJson('state/profile.json', { exam: '2027-05-11', ...(profile() || {}), ...patch, updated: new Date().toISOString(), app: BUILD }, `Профіль: ${message}`);
  refresh();
}

// ---- звертання (граматичний рід) ----
export function Gender({ compact, onPick }) {
  useStore();
  const g = profile()?.gender || local('gender', null);
  const [, force] = useState(0);
  const [err, setErr] = useState(null);
  async function pick(v) {
    setLocal('gender', v);
    force((x) => x + 1);
    setErr(null);
    onPick?.(v);
    try {
      await saveProfile({ gender: v }, 'звертання');
    } catch {
      setErr('Не вдалося зберегти в репозиторій, спробую пізніше.');
    }
  }
  return (
    <div>
      {!compact && <p class="fr-text">Як до тебе звертатися у відгуках? Від цього залежать форми слів, наприклад «готовий» чи «готова».</p>}
      <div class="choice">
        <button aria-pressed={g === 'm'} onClick={() => pick('m')}>Чоловічий рід</button>
        <button aria-pressed={g === 'f'} onClick={() => pick('f')}>Жіночий рід</button>
      </div>
      {err && <p class="error">{err}</p>}
    </div>
  );
}

// ---- пристрої ----
async function registerDevice() {
  try {
    await writeJson(`state/devices/${DEVICE}.json`, { device: DEVICE, kind: isPhone() ? 'phone' : 'pc', connected_at: new Date().toISOString(), app: BUILD }, `Пристрій: ${DEVICE}`);
  } catch (e) {
    console.warn('пристрій', e);
  }
}
const phoneFiles = () => Object.entries(data().tree).filter(([p]) => p.startsWith('state/devices/phone-')).map(([p, s]) => p + s);
const phoneConnected = () => phoneFiles().length > 0;

// ---- QR для телефона: зникає, щойно телефон підключився ----
export function PhoneQr({ onDone }) {
  const [done, setDone] = useState(false);
  const before = useRef(null);
  const { token, expires } = getGh();
  const url = `${location.origin}${location.pathname}#/connect?t=${encodeURIComponent(token)}${expires ? `&e=${expires}` : ''}`;
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  useEffect(() => {
    before.current = new Set(phoneFiles());
    const t = setInterval(async () => {
      await refresh();
      if (phoneFiles().some((x) => !before.current.has(x))) {
        setDone(true);
        clearInterval(t);
        setTimeout(() => onDone?.(), 2500);
      }
    }, 4000);
    return () => clearInterval(t);
  }, []);
  if (done)
    return (
      <div class="fr-ok">
        <Icon name="check" size={16} width={3} />
        Телефон підключено
      </div>
    );
  return (
    <div class="qr-box">
      <div class="qr" dangerouslySetInnerHTML={{ __html: qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }) }} />
      <div class="qr-note">Код містить токен, не показуй його іншим.<br />Зникне, щойно телефон підключиться.</div>
    </div>
  );
}

// ---- токен: створити й вставити ----
function TokenSteps({ onOk, compact }) {
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const gh = getGh();
  async function go(e) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await verifyToken(token);
      await registerDevice();
      refresh();
      onOk?.();
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div class="fr-num-row">
        <span class="fr-num">1</span>
        <div class="fr-num-body">
          <div class="fr-num-title">Створи токен на GitHub</div>
          <div class="fr-text">
            Fine-grained token · доступ лише до <b>grapho-data</b> · Contents: Read and write · термін 1 рік.
          </div>
          <div><a class="btn outline sm" href={TOKEN_URL} target="_blank" rel="noopener">Відкрити GitHub</a></div>
        </div>
      </div>
      <div class="fr-num-row">
        <span class="fr-num">2</span>
        <form class="fr-num-body" onSubmit={go}>
          <div class="fr-num-title">Встав токен</div>
          <div class="token-row">
            <input class="token-input" value={token} onInput={(e) => setToken(e.target.value)} placeholder="github_pat_…" autocomplete="off" spellcheck={false} aria-label="Токен" />
            <button class="btn dark" disabled={busy || !token.trim()}>{busy ? 'Перевіряю…' : 'Перевірити'}</button>
          </div>
          {err && <div class="fr-err">{err}</div>}
          {!err && hasToken() && (
            <div class="fr-ok">
              <Icon name="check" size={16} width={3} />
              Підключено: grapho-data · запис дозволено · діє до {dmy(gh.expires)}
            </div>
          )}
        </form>
      </div>
      {!compact && <div class="fr-foot-note line">Токен зберігається лише в цьому браузері й на телефоні. За 14 днів до кінця терміну нагадаємо його оновити в Опціях.</div>}
    </>
  );
}

// ---- сканер QR на телефоні (FirstRunScan) ----
// Задня камера: на телефонах з кількома камерами facingMode часто дає ширококутну,
// і код виходить дрібним. Беремо основну (найменший номер серед задніх), даємо перемкнути.
const isBack = (d) => /back|rear|environment|задн|тильн/i.test(d.label);
const isWide = (d) => /ultra|wide|0\.5|macro|depth|tele/i.test(d.label);
async function backCameras() {
  const all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  const back = all.filter(isBack);
  const list = back.length ? back : all;
  const num = (d) => Number((d.label.match(/(\d+)/) || [0, 99])[1]);
  return [...list].sort((a, b) => isWide(a) - isWide(b) || num(a) - num(b));
}

function Scanner({ onClose, onDone }) {
  const video = useRef(null);
  const [state, setState] = useState('start'); // start | scan | found | err | nosupport
  const [msg, setMsg] = useState('');
  const [cams, setCams] = useState([]);
  const [cam, setCam] = useState(() => local('scanCam', null));
  useEffect(() => {
    let stream;
    let stop = false;
    (async () => {
      if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) {
        setState('nosupport');
        return;
      }
      try {
        const size = { width: { ideal: 1920 }, height: { ideal: 1080 } };
        if (cam) {
          stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: cam }, ...size } }).catch(() => null);
        }
        if (!stream) {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', ...size } });
          // Після дозволу видно назви камер: якщо відкрилась не основна задня, перемикаємось.
          const list = await backCameras();
          const cur = stream.getVideoTracks()[0]?.getSettings().deviceId;
          if (list[0] && list[0].deviceId !== cur) {
            const better = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: list[0].deviceId }, ...size } }).catch(() => null);
            if (better) {
              stream.getTracks().forEach((t) => t.stop());
              stream = better;
            }
          }
        }
        if (stop) return stream.getTracks().forEach((t) => t.stop());
        setCams(await backCameras());
        const track = stream.getVideoTracks()[0];
        const zoom = track.getCapabilities?.().zoom;
        if (zoom && zoom.max > 1) track.applyConstraints({ advanced: [{ zoom: Math.min(2, zoom.max) }] }).catch(() => {});
        video.current.srcObject = stream;
        await video.current.play();
        setState('scan');
        const det = new window.BarcodeDetector({ formats: ['qr_code'] });
        while (!stop) {
          const codes = await det.detect(video.current).catch(() => []);
          const hit = codes.map((c) => c.rawValue).find((v) => v.includes('#/connect?'));
          if (hit) {
            const q = new URLSearchParams(hit.split('#/connect?')[1]);
            setState('found');
            try {
              await verifyToken(q.get('t'), q.get('e'));
              await registerDevice();
              refresh();
              setMsg(`Знайдено: grapho-data · токен діє до ${dmy(getGh().expires)}`);
              setTimeout(onDone, 1200);
            } catch (x) {
              setState('err');
              setMsg(x.message);
            }
            break;
          }
          await new Promise((r) => setTimeout(r, 250));
        }
      } catch {
        setState('err');
        setMsg('Немає доступу до камери. Дозволь камеру для цього сайту або введи токен.');
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [cam]);
  function nextCam() {
    const cur = video.current?.srcObject?.getVideoTracks()[0]?.getSettings().deviceId;
    const i = cams.findIndex((c) => c.deviceId === cur);
    const next = cams[(i + 1) % cams.length].deviceId;
    setLocal('scanCam', next);
    setCam(next);
  }
  return (
    <div class="scan">
      <div class="scan-head">
        <button class="scan-close" onClick={onClose} aria-label="Закрити"><Icon name="cross" size={22} /></button>
        <h1>Скануй QR-код з ПК</h1>
      </div>
      <p class="scan-hint">На ПК: Перший запуск → Підключення → QR праворуч. Або Опції → Токен GitHub → «Підключити телефон».</p>
      <div class="scan-frame">
        <video ref={video} playsInline muted />
        <i class="c tl" /><i class="c tr" /><i class="c bl" /><i class="c br" />
      </div>
      {cams.length > 1 && state === 'scan' && <button class="btn outline scan-cam" onClick={nextCam}>Інша камера</button>}
      {state === 'found' && <div class="scan-ok"><Icon name="check" size={16} width={3} />{msg || 'Перевіряю токен…'}</div>}
      {state === 'err' && <div class="scan-err">{msg}</div>}
      {state === 'nosupport' && <div class="scan-err">Цей браузер не сканує QR. Відкрий звичайну камеру телефона, наведи на код і відкрий посилання.</div>}
      <p class="scan-foot">Код містить твій токен. Не показуй його іншим: щойно телефон підключиться, ПК прибере код з екрана.</p>
    </div>
  );
}

// ---- грецька розкладка (ПК): перевірка + як додати на Windows, macOS, Linux ----
const OS_HELP = {
  win: {
    name: 'Windows',
    add: ['Параметри → Час і мова → Мова й регіон.', '«Додати мову» → знайди «Грецька» (Ελληνικά) → Далі → Установити. Мовний пакет не потрібен, вистачить клавіатури.', 'Перемикання розкладки: Win + Пробіл або Alt + Shift.'],
    keys: 'Наголос: клавіша ; (там, де українська «ж»), потім голосна: ; α → ά. Діерезис: Shift + ;, потім ι → ϊ. Кінцева ς — клавіша W.',
  },
  mac: {
    name: 'macOS',
    add: ['Системні параметри → Клавіатура → Джерела введення → Редагувати.', 'Натисни «+» → Грецька → «Грецька» → Додати.', 'Перемикання розкладки: Control + Пробіл або клавіша 🌐.'],
    keys: 'Наголос: клавіша ; (там, де українська «ж»), потім голосна: ; α → ά. Діерезис: Shift + ;, потім ι → ϊ. Кінцева ς — клавіша W.',
  },
  linux: {
    name: 'Linux',
    add: ['GNOME (Ubuntu, Fedora): Налаштування → Клавіатура → Джерела введення → «+» → Грецька.', 'KDE: Системні параметри → Клавіатура → Розкладки → Додати → Greek.', 'Перемикання розкладки: Super + Пробіл (GNOME) або комбінація, яку задаси в KDE.'],
    keys: 'Наголос: клавіша ; (там, де українська «ж»), потім голосна: ; α → ά. Діерезис: Shift + ;, потім ι → ϊ. Кінцева ς — клавіша W.',
  },
};
const detectOs = () => {
  const p = (navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || '').toLowerCase();
  return p.includes('mac') ? 'mac' : p.includes('linux') || p.includes('x11') ? 'linux' : 'win';
};

function Layout() {
  const [v, setV] = useState('');
  const [os, setOs] = useState(detectOs);
  const greek = /[\u0370-\u03FF\u1F00-\u1FFF]/.test(v);
  const accent = /[άέήίόύώ]/.test(v.normalize('NFC'));
  const h = OS_HELP[os];
  return (
    <>
      <section class="fr-box">
        <div class="fr-num-row">
          <span class="fr-num">1</span>
          <div class="fr-num-body">
            <div class="fr-num-title">Додай грецьку розкладку</div>
            <div class="os-tabs" role="tablist">
              {Object.entries(OS_HELP).map(([k, x]) => (
                <button role="tab" aria-selected={os === k} class={os === k ? 'on' : ''} onClick={() => setOs(k)}>{x.name}</button>
              ))}
            </div>
            <ol class="os-steps">{h.add.map((x) => <li>{x}</li>)}</ol>
            <div class="fr-text">Якщо грецька вже є, просто перейди до перевірки.</div>
          </div>
        </div>
        <div class="fr-num-row">
          <span class="fr-num">2</span>
          <div class="fr-num-body">
            <div class="fr-num-title">Набери слово з наголосом</div>
            <div class="fr-text">Перемкни розкладку на грецьку й набери <b lang="el">καλημέρα</b>. {h.keys}</div>
            <input class="token-input big" value={v} onInput={(e) => setV(e.target.value)} lang="el" spellcheck={false} autocomplete="off" aria-label="Перевірка розкладки" placeholder="καλημέρα" />
            {v && greek && accent && <div class="fr-ok"><Icon name="check" size={16} width={3} />Усе працює: грецька розкладка й наголоси</div>}
            {v && greek && !accent && <div class="fr-warn">Грецька є, бракує наголосу. Натисни ; і потім голосну.</div>}
            {v && !greek && <div class="fr-warn">Це не грецька розкладка. Перемкни її або додай за кроком 1.</div>}
          </div>
        </div>
      </section>
    </>
  );
}

// ---- стан кроків ----
const STEPS = [
  { id: 'gender', title: 'Звертання', done: 'Звертання: обрано' },
  { id: 'connect', title: 'Підключення' },
  { id: 'notify', title: 'Сповіщення на телефоні', text: 'Нагадаємо, коли час писати, і скажемо, коли відгук готовий.' },
  { id: 'layout', title: 'Грецька розкладка', phoneTitle: 'Грецька розкладка на ПК', text: 'Перевіримо на ПК. Якщо розкладки немає, покажемо, як її додати.' },
  { id: 'diag', title: 'Діагностика почерку', text: 'Роздрукуй бланк: зверху текст-зразок (~40 слів), під ним лінії й мітки по кутах. Перепиши текст від руки й сфотографуй бланк. Мітки допоможуть точніше розпізнати почерк.' },
];

const diagSent = () => !!(textFor(DIAG) || sentLocal()[DIAG] || queued().some((q) => q.id === DIAG));

function doneMap(phone) {
  const fr = local('fr', {});
  return {
    gender: !!(profile()?.gender || local('gender', null)),
    connect: hasToken(),
    notify: !!fr.notify,
    layout: phone ? true : !!fr.layout, // на телефоні цей крок робиться на ПК
    diag: !!fr.diag || diagSent(),
  };
}
const mark = (k, v = true) => setLocal('fr', { ...local('fr', {}), [k]: v });

export function finishFirstRun() {
  setLocal('firstrun', new Date().toISOString());
  // Якщо адреса вже «#/», hashchange не спрацює — тоді перемальовуємо самі.
  if (location.hash === '#/' || location.hash === '' || location.hash === '#') dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = '#/';
}

function StepIcon({ n, state }) {
  if (state === 'done')
    return (
      <span class="fr-dot done">
        <Icon name="check" size={16} width={3} />
      </span>
    );
  return <span class={`fr-dot ${state}`}>{n}</span>;
}

const Kinds = () => (
  <ul class="fr-kinds">
    <li><Icon name="pen" size={18} /><div><b>Час писати</b><span>у дні письма за розкладом, лише якщо текст ще не надіслано</span></div></li>
    <li><Icon name="cards" size={18} /><div><b>Картки</b><span>о 19:00, якщо сьогодні ще не повторено</span></div></li>
    <li><Icon name="check" size={18} /><div><b>Відгук готовий</b><span>одразу після перевірки</span></div></li>
  </ul>
);

// ---- телефон ----
function PhoneFirstRun({ done, current, rerender }) {
  const [scan, setScan] = useState(false);
  const [manual, setManual] = useState(false);
  if (scan) return <Scanner onClose={() => setScan(false)} onDone={() => { setScan(false); rerender(); }} />;
  async function allow() {
    try {
      if (typeof Notification !== 'undefined') await Notification.requestPermission();
      await syncPush();
    } catch {}
    mark('notify', 'asked');
    rerender();
  }
  return (
    <main class="fr-phone">
      <div class="fr-phone-head">
        <Logo size={44} />
        <h1>Ласкаво просимо</h1>
      </div>
      <p class="fr-intro">П’ять кроків перед першим текстом, близько 20 хвилин. Почни на ПК, а телефон підключиш QR-кодом.</p>
      {STEPS.map((s, i) => {
        const pcOnly = s.id === 'layout' && !local('fr', {}).layout; // крок для ПК: на телефоні лише опис
        const state = done[s.id] && !pcOnly ? 'done' : s.id === current ? 'current' : 'todo';
        const isCur = state === 'current';
        let text = s.text;
        if (s.id === 'connect') text = <>Тексти й фото зберігаються у твоєму приватному репозиторії <b>grapho-data</b>. Токен GitHub вводиш один раз на ПК, а телефон отримує його з QR-коду.</>;
        if (s.id === 'gender') text = isCur ? 'Як до тебе звертатися у відгуках? Від цього залежать форми слів, наприклад «готовий» чи «готова».' : 'Як до тебе звертатися у відгуках.';
        return (
          <section class={`fr-card ${state}`}>
            <div class="fr-card-head">
              <StepIcon n={i + 1} state={state} />
              <h2>{state === 'done' ? s.done || s.title : s.phoneTitle || s.title}</h2>
            </div>
            {state !== 'done' && <div class="fr-card-text">{text}</div>}
            {isCur && s.id === 'gender' && <Gender compact onPick={() => setTimeout(rerender, 250)} />}
            {isCur && s.id === 'connect' && (
              <>
                <div class="fr-btns">
                  <button class="btn" onClick={() => setScan(true)}><Icon name="camera" size={18} />Сканувати QR</button>
                  <button class="btn outline" onClick={() => setManual(!manual)}>Ввести токен</button>
                </div>
                {manual && <div class="fr-manual"><TokenSteps compact onOk={rerender} /></div>}
              </>
            )}
            {isCur && s.id === 'notify' && (
              <>
                <Kinds />
                <div class="fr-btns col">
                  <button class="btn" onClick={allow}><Icon name="bell" size={18} />Дозволити сповіщення</button>
                  <button class="btn outline" onClick={() => { mark('notify', 'later'); rerender(); }}>Пізніше</button>
                </div>
              </>
            )}
            {isCur && s.id === 'diag' && (
              <>
                <div class="fr-btns">
                  <a class="btn outline" href={`#/blank?code=${DIAG}`}><Icon name="print" size={18} />Бланк</a>
                  <a class="btn outline" href={`#/write/${DIAG}`}><Icon name="camera" size={18} />Фото бланка</a>
                </div>
                <button class="fr-skip" onClick={() => { mark('diag', 'later'); finishFirstRun(); }}>Пропустити поки</button>
              </>
            )}
          </section>
        );
      })}
    </main>
  );
}

// ---- ПК ----
function PcFirstRun({ done, current, rerender }) {
  const [view, setView] = useState(null); // перегляд уже пройденого кроку
  const step = view || current;
  const idx = STEPS.findIndex((s) => s.id === step);
  const go = () => {
    setView(null);
    rerender();
  };
  let title, sub, body, footText, primary, secondary;
  if (step === 'gender') {
    title = 'Звертання';
    sub = 'Як до тебе звертатися у відгуках? Від цього залежать форми слів, наприклад «готовий» чи «готова».';
    body = <div class="fr-narrow"><Gender compact onPick={() => setTimeout(go, 300)} /></div>;
    primary = <button class="btn" disabled={!done.gender} onClick={go}>Далі: підключення</button>;
  } else if (step === 'connect') {
    title = 'Підключення до GitHub';
    sub = <>Тексти й фото зберігаються у твоєму приватному репозиторії <b>grapho-data</b>. Щоб <span lang="el">Γράφω</span> могла туди записувати, потрібен токен.</>;
    body = (
      <div class="fr-connect">
        <section class="fr-box"><TokenSteps onOk={rerender} /></section>
        <section class="fr-qr">
          <div class="fr-num-row">
            <span class="fr-num">3</span>
            <div>
              <div class="fr-num-title">Підключи телефон</div>
              <div class="fr-text">Відкрий <span lang="el">Γράφω</span> на телефоні й натисни «Сканувати QR».</div>
            </div>
          </div>
          {hasToken() ? <PhoneQr onDone={rerender} /> : <div class="qr-empty">QR-код зʼявиться тут після перевірки токена</div>}
        </section>
      </div>
    );
    footText = phoneConnected() ? 'Телефон підключено.' : 'Телефон ще не підключено. Це можна зробити й пізніше в Опціях.';
    primary = <button class="btn" disabled={!hasToken()} onClick={go}>Далі: сповіщення</button>;
  } else if (step === 'notify') {
    title = 'Сповіщення на телефоні';
    sub = 'Сповіщення приходять лише на телефон. Дозвіл попросимо в першому запуску на телефоні, кожне можна вимкнути в Опціях.';
    body = <section class="fr-box fr-narrow"><Kinds /></section>;
    primary = <button class="btn" onClick={() => { mark('notify', 'pc'); go(); }}>Далі: грецька розкладка</button>;
  } else if (step === 'layout') {
    title = 'Грецька розкладка';
    sub = 'Ранні тексти й картки ти набиратимеш на ПК. Перевіримо, що грецька розкладка є й наголоси ставляться.';
    body = <div class="fr-narrow wide"><Layout /></div>;
    primary = <button class="btn" onClick={() => { mark('layout'); go(); }}>Далі: діагностика почерку</button>;
  } else {
    body = (
      <div class="fr-diag">
        <div class="blank-preview" role="img" aria-label="Бланк діагностики: текст-зразок і лінії"><BlankSheet code={DIAG} /></div>
        <div class="fr-diag-side">
          <div>
            <h1 class="fr-title">Діагностика почерку</h1>
            <p class="fr-sub">Це не завдання й не оцінка. Перевіримо, як читається твій почерк і чи на місці наголоси, приблизно 10 хвилин.</p>
          </div>
          <div class="fr-num-row"><span class="fr-num">1</span><div><div class="fr-num-title">Роздрукуй бланк</div><div class="fr-text">Одна сторінка A4: зразок зверху, лінії під ним.</div></div></div>
          <div class="fr-num-row"><span class="fr-num">2</span><div><div class="fr-num-title">Перепиши текст від руки</div><div class="fr-text">Близько 40 слів. Якщо помилишся, просто закресли.</div></div></div>
          <div class="fr-num-row"><span class="fr-num">3</span><div><div class="fr-num-title">Сфотографуй бланк телефоном</div><div class="fr-text">Кнопка «Фото бланка» в першому запуску на телефоні. Мітки по кутах допомагають вирівняти фото й точніше розпізнати почерк.</div></div></div>
          <p class="fr-foot-note line">Немає принтера? Перепиши зразок з екрана на будь-який аркуш у лінію. Розпізнати буде трохи важче.</p>
        </div>
      </div>
    );
    secondary = <button class="btn secondary" onClick={() => { mark('diag', 'later'); finishFirstRun(); }}>Пропустити поки</button>;
    primary = (
      <a class="btn" href={`#/blank?code=${DIAG}`} target="_blank" rel="noopener" onClick={() => { mark('diag', 'printed'); setTimeout(finishFirstRun, 300); }}>
        <Icon name="print" size={18} />
        Роздрукувати бланк
      </a>
    );
  }
  return (
    <div class="fr-pc">
      <aside class="fr-aside">
        <div class="fr-brand"><Logo size={36} /> Γράφω</div>
        <div class="fr-count">Перший запуск: {idx + 1}/5</div>
        {STEPS.map((s, i) => {
          const state = s.id === step ? 'current' : done[s.id] ? 'done' : 'todo';
          const reachable = done[s.id] || s.id === current;
          return (
            <button class={`fr-side ${state}`} disabled={!reachable} onClick={() => setView(s.id === current ? null : s.id)}>
              <StepIcon n={i + 1} state={state} />
              {s.id === 'gender' && done.gender ? s.done : s.title}
            </button>
          );
        })}
      </aside>
      <main class="fr-main">
        {title && (
          <div>
            <h1 class="fr-title">{title}</h1>
            <p class="fr-sub">{sub}</p>
          </div>
        )}
        {body}
        <div class="fr-footer">
          <span>{footText}</span>
          <div class="fr-footer-btns">{secondary}{primary}</div>
        </div>
      </main>
    </div>
  );
}

export function FirstRun() {
  useStore();
  const [, force] = useState(0);
  const rerender = () => force((x) => x + 1);
  const phone = isPhone();
  const done = doneMap(phone);
  const current = STEPS.find((s) => !done[s.id])?.id || null;
  useEffect(() => {
    if (!current) finishFirstRun();
  }, [current]);
  if (!current) return null;
  return phone ? <PhoneFirstRun done={done} current={current} rerender={rerender} /> : <PcFirstRun done={done} current={current} rerender={rerender} />;
}

// ---- #/connect?t=…: телефон відкрив посилання з QR звичайною камерою ----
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
    <main class="fr-phone">
      <div class="fr-phone-head">
        <Logo size={44} />
        <h1>{state === 'busy' ? 'Підключаю…' : state === 'ok' ? 'Телефон підключено' : 'Не вдалося'}</h1>
      </div>
      {state === 'ok' && (
        <section class="fr-card current">
          <div class="fr-card-text">Додай <span lang="el">Γράφω</span> на головний екран: меню Chrome ⋮ → «Додати на головний екран». Далі продовжуй перший запуск.</div>
          <a class="btn" href={local('firstrun', null) ? '#/' : '#/start'}>Далі</a>
        </section>
      )}
      {state === 'err' && (
        <section class="fr-card current">
          <div class="fr-err">{err}</div>
          <a class="btn outline" href="#/start">Спробувати інакше</a>
        </section>
      )}
    </main>
  );
}
