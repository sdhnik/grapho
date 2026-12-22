import { isPhone } from '../gh.js';
import { SyncNote, fmtDay, fmtLong, taskTitle } from './ui.jsx';
import { Icon } from '../icons.jsx';
import { useStore } from '../hooks.js';
import { statusCtx } from '../ctx.js';
import { blankHref, isLocked, sentAt, taskState } from '../status.js';
import { feedbackFor, program } from '../data.js';
import { stepFor } from '../program.js';
import { isoDate, schedule } from '../schedule.js';

// Практика за макетами Practice / PracticeDesktop.
const KIND = { copy: 'переписати', accents: 'наголоси', diagnostic: 'почерк', letter: 'лист' };
const ST = { queued: 'чекає інтернету', sent: 'на перевірці', feedback: 'перевірено' };
const DAYS = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

const currentStep = () => stepFor(program()?.steps, isoDate(new Date()));

function when(t) {
  if (!t.date) return 'можна будь-коли';
  const today = isoDate(new Date());
  const d = new Date(`${t.date}T12:00:00`);
  const time = schedule().writing[d.getDay()];
  if (t.date === today) return `за розкладом: сьогодні${time ? ` о ${time}` : ''}`;
  if (t.date > today) return `відкриється: ${DAYS[d.getDay()]}, ${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}${time ? ` о ${time}` : ''}`;
  return 'пропущено, можна написати зараз';
}

function TaskCard({ t, main }) {
  return (
    <div class={`ptask${main ? ' ptask-main' : ''}`}>
      <div class="ptask-chips">
        <span class="c1">{t.kind === 'diagnostic' ? 'Діагностика' : t.source === 'teacher' ? 'Від викладача' : `Крок ${t.step ?? 1}`}</span>
        <span class="c2">{KIND[t.kind] || 'від руки'}</span>
      </div>
      <h3>{taskTitle(t)}</h3>
      <div class="ptask-sub">{main || isLocked(t) ? when(t) : t.optional ? 'додатково' : 'можна сьогодні додатково'}{t.words ? ` · ${t.words} слів` : ''}</div>
      {isLocked(t) ? (
        <>
          <a class={`btn ${main ? '' : 'outline'}`} href={blankHref(t)} target={isPhone() ? undefined : '_blank'} rel="noopener"><Icon name="print" size={18} />Друк бланку</a>
        </>
      ) : (
        <a class={`btn${main ? '' : ' outline'}`} href={`#/write/${t.id}`}>Почати</a>
      )}
    </div>
  );
}

function score(fb) {
  if (!fb?.score) return null;
  if (fb.score.percent !== undefined) return `${fb.score.percent}%`;
  if (fb.score.points !== undefined) return `${fb.score.points}/${fb.score.max}`;
  return null;
}

export function Practice() {
  useStore();
  const ctx = statusCtx();
  const step = currentStep();
  const rows = ctx.tasks.map((t) => ({ t, st: taskState(t.id, ctx) }));
  const openAll = rows.filter((r) => r.st === 'open').map((r) => r.t);
  // Обов'язкові завдання кроку (2 найближчі) і додаткові (напр. лист від викладача)
  const open = [...openAll.filter((t) => !t.optional).slice(0, 2), ...openAll.filter((t) => t.optional)];
  const mine = rows.filter((r) => r.st !== 'open').reverse();
  const stepTasks = ctx.tasks.filter((t) => !t.optional && (t.step ?? 0) === step?.n);
  const doneInStep = stepTasks.filter((t) => taskState(t.id, ctx) !== 'open').length;
  return (
    <>
      <header class="header page opt-head">
        <h1>Практика</h1>
        <span class="opt-sub">{fmtLong(new Date())}{step ? ` · Крок ${step.n}${step.title_uk ? ` · ${step.title_uk.toLowerCase()}` : ''}` : ''}</span>
      </header>
      <main class="main">
        <SyncNote />
        <div class="pr-grid">
          <div class="pr-col">
            <div class="sec-row">
              <span class="sec-label">Письмо</span>
              {step && stepTasks.length > 0 && <span class="sec-meta">крок {step.n}: {doneInStep} з {stepTasks.length}</span>}
            </div>
            {open.length ? (
              <div class="ptasks">
                {open.map((t, i) => <TaskCard t={t} main={i === 0 && !t.optional} />)}
              </div>
            ) : (
              <div class="ptask"><h3>Нових завдань немає</h3><div class="ptask-sub">Наступні зʼявляться після перевірки.</div></div>
            )}
            <div class="sec-row"><span class="sec-label">Читання</span></div>
            <div class="soon">Вправи з читання в форматі іспиту зʼявляться в одному з наступних оновлень.</div>
            <div class="sec-row"><span class="sec-label">Симуляція</span></div>
            <div class="sim-row">
              <Icon name="clock" size={22} />
              <div style={{ flex: '1' }}>
                <div class="t">Симуляція іспиту</div>
                <div class="muted">повна, письмо або читання · у розкладі з кроку 5</div>
              </div>
            </div>
          </div>
          <div class="pr-col">
            <div class="sec-row"><span class="sec-label">Мої тексти</span>{mine.length > 0 && <span class="sec-meta">усі {mine.length}</span>}</div>
            <div class="mytexts">
              {mine.length ? (
                mine.map(({ t, st }) => {
                  const fb = st === 'feedback' ? feedbackFor(t.id) : null;
                  const at = sentAt(t.id, ctx);
                  const href = st === 'feedback' ? `#/feedback/${t.id}` : `#/sent/${t.id}`;
                  return (
                    <a class="orow mt-row" href={href}>
                      <div class="orow-text">
                        <div class="orow-title">{taskTitle(t)}</div>
                        <div class="orow-sub">{t.kind === 'diagnostic' ? 'діагностика' : t.sample ? 'пробний' : t.optional ? 'додатково' : `крок ${t.step ?? 1}`}{at ? ` · ${fmtDay(at)}` : ''} · {ST[st]}</div>
                      </div>
                      {score(fb) && <span class="mt-score">{score(fb)}</span>}
                      <span class="chev"><Icon name="chev" size={18} /></span>
                    </a>
                  );
                })
              ) : (
                <p class="ofoot">Тут зʼявляться надіслані тексти й відгуки.</p>
              )}
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
