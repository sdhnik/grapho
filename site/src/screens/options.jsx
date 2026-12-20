import { useState } from 'preact/hooks';
import { Header, fmtDay, fmtTime } from './ui.jsx';
import { useStore } from '../hooks.js';
import { BUILD, REPO, forgetToken, getGh, isPhone, tokenDaysLeft } from '../gh.js';
import { data, refresh } from '../data.js';
import { flush, queued } from '../queue.js';
import { schedule } from '../schedule.js';
import { PhoneQr, Gender } from './firstrun.jsx';

const DAY = { 1: 'Понеділок', 2: 'Вівторок', 3: 'Середа', 4: 'Четвер', 5: 'Пʼятниця', 6: 'Субота', 0: 'Неділя' };

export function Options() {
  useStore();
  const [qr, setQr] = useState(false);
  const gh = getGh();
  const left = tokenDaysLeft();
  const d = data();
  const s = schedule();
  return (
    <>
      <Header title="Опції" cls="page" />
      <main class="main">
        <div class="card">
          <h2>Синхронізація</h2>
          <p class="sub">
            Репозиторій {REPO}. {d.at ? `Оновлено ${fmtDay(d.at)} о ${fmtTime(d.at)}.` : 'Ще не оновлювалось.'}
            {queued().length ? ` Чекає надсилання: ${queued().length}.` : ''}
          </p>
          {d.error && <p class="error">{d.error.msg}</p>}
          <p class="sub">Перевірка текстів: у дні письма щогодини з 8:05 до 21:05, в інші дні о 8:05 і 20:05.</p>
          <button class="btn secondary" onClick={() => { refresh(); flush(); }}>Синхронізувати зараз</button>
        </div>
        <div class="card">
          <h2>Токен GitHub</h2>
          <p class="sub">
            {left === null ? 'Термін дії не вказано.' : left > 0 ? `Діє ще ${left} дн.` : 'Термін дії минув.'}
            {left !== null && left <= 14 && left > 0 ? ' Час створити новий.' : ''}
            {gh.ok ? ` Перевірено ${fmtDay(gh.ok)}.` : ''}
          </p>
          <div class="row">
            {!isPhone() && <button class="btn secondary" onClick={() => setQr(!qr)}>{qr ? 'Сховати QR' : 'Підключити телефон'}</button>}
            <button class="btn ghost" onClick={() => { if (confirm('Забути токен на цьому пристрої?')) { forgetToken(); location.hash = '#/start'; } }}>Забути токен</button>
          </div>
          {qr && <PhoneQr onDone={() => setQr(false)} />}
        </div>
        <div class="card">
          <h2>Розклад письма</h2>
          {Object.entries(s.writing).sort(([a], [b]) => ((+a + 6) % 7) - ((+b + 6) % 7)).map(([dow, t]) => (
            <p class="sub" style={{ margin: '4px 0' }}>{DAY[dow]}, {t}</p>
          ))}
          <p class="muted">Понеділок, середа й пʼятниця — уроки з викладачем. Змінювати розклад можна буде в наступному оновленні.</p>
        </div>
        <div class="card">
          <h2>Про мене</h2>
          <Gender compact />
        </div>
        <p class="muted">Версія {BUILD}</p>
      </main>
    </>
  );
}
