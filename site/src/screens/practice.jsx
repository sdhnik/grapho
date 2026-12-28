import { RTYPES } from '../reading.js';
import { readResult } from './read.jsx';
import { isPhone } from '../gh.js';
import { SyncNote, fmtDay, fmtLong, nWords, taskTitle } from './ui.jsx';
import { currentSim } from './sim.jsx';
import { Icon } from '../icons.jsx';
import { useStore } from '../hooks.js';
import { statusCtx } from '../ctx.js';
import { blankHref, canPrint, isLocked, isMissed, opensText, reviewPending, sentAt, taskState, unapproved, weekBlanks } from '../status.js';
import { feedbackFor, helpOf, program, readingTasks, reviewFor, teacherFor } from '../data.js';
import { needsReview } from '../status.js';
import { reviewLink } from '../push.js';
import { useState } from 'preact/hooks';
import { local, setLocal } from '../hooks.js';
import { stepFor } from '../program.js';
import { isoDate, schedule } from '../schedule.js';

// Практика за макетами Practice / PracticeDesktop.
const simLine = () => {
  const s = currentSim();
  if (!s) return 'у розкладі з 14 березня';
  const [y, m, d] = s.date.split('-');
  return s.date <= isoDate(new Date()) ? 'відкрито' : `наступна ${d}.${m}`;
};
const KIND = { copy: 'переписати', accents: 'наголоси', diagnostic: 'почерк', letter: 'лист', sentences: 'речення', message: 'повідомлення', minitext: 'мінітекст', dictation: 'диктант' };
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
  return 'пропущено, можна написати за бажанням';
}

function TaskCard({ t, main }) {
  return (
    <div class={`ptask${main ? ' ptask-main' : ''}`}>
      <div class="ptask-chips">
        <span class="c1">{t.kind === 'diagnostic' ? 'Діагностика' : t.source === 'teacher' ? 'Від викладача' : `Крок ${t.step ?? 1}`}</span>
        <span class="c2">{KIND[t.kind] || 'від руки'}</span>
      </div>
      <h3>{taskTitle(t)}</h3>
      <div class="ptask-sub">{main || isLocked(t) ? when(t) : t.optional ? 'додатково' : 'можна сьогодні додатково'}{t.words ? ` · ${nWords(t.words)}` : ''}{unapproved(t) && (!isLocked(t) || canPrint(t)) ? ' · ще не погоджено' : ''}</div>
      {isLocked(t) ? (
        canPrint(t) ? (
          <a class={`btn ${main ? '' : 'outline'}`} href={blankHref(t)} target={isPhone() ? undefined : '_blank'} rel="noopener"><Icon name="print" size={18} />Друк бланку</a>
        ) : (
          <span class="locked-note"><Icon name="clock" size={16} />{opensText(t)}</span>
        )
      ) : (
        <a class={`btn${main ? '' : ' outline'}`} href={`#/write/${t.id}`}>Почати</a>
      )}
    </div>
  );
}

const helped = (id) => ['translator', 'sample'].includes(helpOf(id));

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
  // Пропущене йде в архів і не стоїть попереду завдань дня
  const undone = rows.filter((r) => r.st === 'open').map((r) => r.t);
  const openAll = undone.filter((t) => !isMissed(t)).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const missed = undone.filter((t) => isMissed(t)).sort((a, b) => b.date.localeCompare(a.date));
  // Обов'язкові завдання кроку (2 найближчі) і додаткові (напр. лист від викладача)
  const open = [...openAll.filter((t) => !t.optional).slice(0, 2), ...openAll.filter((t) => t.optional)];
  const mine = rows.filter((r) => r.st !== 'open').reverse();
  const stepTasks = ctx.tasks.filter((t) => !t.optional && (t.step ?? 0) === step?.n);
  const weekPrint = weekBlanks(openAll);
  const doneInStep = stepTasks.filter((t) => taskState(t.id, ctx) !== 'open').length;
  return (
    <>
      <header class="header page opt-head">
        <h1>Практика</h1>
        <span class="opt-sub">{fmtLong(new Date())}{step ? ` · Крок ${step.n}${step.title_uk ? ` · ${step.title_uk.toLowerCase()}` : ''}` : ''}</span>
      </header>
      <main class="main">
        <SyncNote />
        <ReviewCard openTasks={openAll} />
        <div class="pr-grid">
          <div class="pr-col">
            <div class="sec-row">
              <span class="sec-label">Письмо</span>
              {step && stepTasks.length > 0 && <span class="sec-meta">крок {step.n}: {doneInStep} з {stepTasks.length}</span>}
            </div>
            {weekPrint.length > 1 && (
              <a class="btn outline week-print" href={`#/blank?codes=${weekPrint.map((t) => encodeURIComponent(t.code || t.id)).join(',')}`} target={isPhone() ? undefined : '_blank'} rel="noopener"><Icon name="print" size={18} />Друк бланків тижня · {weekPrint.length}</a>
            )}
            {open.length ? (
              <div class="ptasks">
                {open.map((t, i) => <TaskCard t={t} main={i === 0 && !t.optional} />)}
              </div>
            ) : (
              <div class="ptask"><h3>Нових завдань немає</h3><div class="ptask-sub">Наступні зʼявляться після перевірки.</div></div>
            )}
            {missed.length > 0 && (
              <details class="missed">
                <summary>Пропущені · {missed.length}<span>наздоганяти не треба</span></summary>
                {missed.map((t) => (
                  <a class="orow mt-row" href={`#/write/${t.id}`}>
                    <div class="orow-text"><div class="orow-title">{taskTitle(t)}</div><div class="orow-sub">{t.date.slice(8)}.{t.date.slice(5, 7)} · можна написати за бажанням</div></div>
                    <span class="chev"><Icon name="chev" size={18} /></span>
                  </a>
                ))}
              </details>
            )}
            <div class="sec-row"><span class="sec-label">Читання</span></div>
            <ReadTiles />
            <div class="sec-row"><span class="sec-label">Симуляція</span></div>
            <a class="sim-row" href="#/sim">
              <Icon name="clock" size={22} />
              <div style={{ flex: '1' }}>
                <div class="t">Симуляція іспиту</div>
                <div class="muted">повна, письмо або читання · {simLine()}</div>
              </div>
              <Icon name="chev" size={18} />
            </a>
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
                        <div class="orow-sub">{t.kind === 'diagnostic' ? 'діагностика' : t.sample ? 'пробний' : t.optional ? 'додатково' : `крок ${t.step ?? 1}`}{at ? ` · ${fmtDay(at)}` : ''} · {ST[st]}{helped(t.id) ? ' · з допомогою' : ''}</div>
                        {teacherFor(t.id) && <div class="mt-teacher"><span class="tchip"><Icon name="check" size={14} width={2.6} />оцінено викладачем: {teacherFor(t.id).score}/{teacherFor(t.id).max}</span></div>}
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

// Читання: чотири типи завдань іспиту. Плитка веде на відкрите завдання цього типу або на останній результат.
function ReadTiles() {
  const all = readingTasks();
  return (
    <div class="rtiles">
      {Object.entries(RTYPES).map(([type, m]) => {
        const list = all.filter((t) => t.rtype === type);
        const done = list.filter((t) => readResult(t.id));
        const last = done[done.length - 1];
        const res = last && readResult(last.id);
        const undone = list.filter((t) => !isLocked(t) && !readResult(t.id));
        const open = undone.find((t) => !isMissed(t)) || undone[undone.length - 1];
        const soon = !open && list.find((t) => isLocked(t) && !readResult(t.id));
        const href = open ? `#/read/${open.id}` : last ? `#/readres/${last.id}` : null;
        const sub = open ? (isMissed(open) ? 'пропущене, за бажанням' : `нове завдання · ~${open.minutes} хв`) : soon ? when(soon) : null;
        const body = (
          <>
            <div class="rt-k">Завдання {m.n}</div>
            <div class="rt-t">{m.uk[0].toUpperCase() + m.uk.slice(1)}</div>
            <div class="rt-s">минулого разу: {res ? `${res.correct}/${res.total}` : '—'}</div>
            {sub && <div class={`rt-s${open ? ' new' : ''}`}>{sub}</div>}
          </>
        );
        return href ? <a class={`rtile${open ? ' open' : ''}`} href={href}>{body}</a> : <div class="rtile">{body}</div>;
      })}
    </div>
  );
}

const KIND_UK = { copy: 'переписати', accents: 'наголоси', sentences: 'речення', message: 'повідомлення', minitext: 'мінітекст', dictation: 'диктант', letter: 'лист', letter_b: 'завдання Б', sim: 'симуляція' };

// Погодження з викладачем: завдання, які ще чекають «Εγκρίνω», і посилання для викладача.
function ReviewCard({ openTasks }) {
  const today = isoDate(new Date());
  const all = [...openTasks, ...readingTasks().filter((t) => !readResult(t.id))].filter((t) => needsReview(t) && (!t.date || t.date >= today));
  const pending = all.filter((t) => reviewFor(t.id)?.status !== 'approved');
  const changes = pending.filter((t) => reviewFor(t.id)?.status === 'changes');
  const [link, setLink] = useState(() => local('review.link', null));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(null);
  if (!all.length) return null;
  const ids = pending.map((t) => t.id);
  const fresh = link && ids.every((id) => link.ids.includes(id)) && new Date(link.exp) > new Date();
  const make = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await reviewLink(ids);
      const v = { url: r.url, exp: r.exp, ids };
      setLink(v); setLocal('review.link', v);
    } catch (e) {
      setErr('Не вдалося створити посилання. Перевір інтернет і спробуй ще раз.');
    } finally { setBusy(false); }
  };
  const share = async () => {
    if (navigator.share) { try { await navigator.share({ title: 'Γράφω', text: 'Ασκήσεις για έγκριση', url: link.url }); return; } catch {} }
    await navigator.clipboard?.writeText(link.url); setCopied(true); setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div class={`review-card${pending.length ? '' : ' done'}`}>
      <div class="rv-h">
        <Icon name={pending.length ? 'clock' : 'check'} size={20} />
        <div style={{ flex: '1' }}>
          <b>{pending.length ? `На погодженні у викладача: ${pending.length}` : 'Усі найближчі завдання погоджено'}</b>
          {!pending.length && <div class="rv-sub">{`${all.length} погоджено викладачем`}</div>}
          {pending.length > 0 && <div class="rv-sub">Якщо викладач не встигне, завдання відкриється у свій день з позначкою «ще не погоджено».</div>}
          {changes.length > 0 && <div class="rv-sub rv-ch">Викладач просить змінити: {changes.map((t) => taskTitle(t)).join(', ')}. Нова версія буде після перевірки.</div>}
        </div>
      </div>
      {pending.length > 0 && (
        // Акордеон (рішення учня 28.12): згорнутий — назва в один рядок і стрілка вправо, розгорнутий — уся назва, деталі й стрілка вгору
        <div class="rv-list">
          {pending.map((t) => {
            const on = open === t.id;
            const r = reviewFor(t.id);
            return (
              <div class={`rv-item${on ? ' open' : ''}`}>
                <button class="rv-item-h" aria-expanded={on} onClick={() => setOpen(on ? null : t.id)}>
                  <span class="rv-item-t">{taskTitle(t)}</span>
                  <Icon name={on ? 'up' : 'chev'} size={16} width={2.2} />
                </button>
                {on && (
                  <div class="rv-item-b">
                    {t.date && <div><span>Дата</span>{fmtLong(new Date(`${t.date}T12:00:00`))}</div>}
                    <div><span>Тип</span>{t.reading || t.rtype ? 'читання' : KIND_UK[t.kind] || t.kind}</div>
                    <div><span>Стан</span>{r?.status === 'changes' ? 'викладач просить змінити' : r?.status === 'resubmitted' ? 'нова версія, чекає відповіді' : 'чекає відповіді'}</div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {pending.length > 0 && (fresh ? (
        <div class="rv-link">
          <input readOnly value={link.url} onFocus={(e) => e.target.select()} />
          <button class="btn" onClick={share}>{copied ? 'Скопійовано' : navigator.share ? 'Надіслати' : 'Копіювати'}</button>
        </div>
      ) : (
        <button class="btn" disabled={busy} onClick={make}>{busy ? 'Створюю…' : 'Посилання для викладача'}</button>
      ))}
      {err && <div class="rv-sub rv-ch">{err}</div>}
    </div>
  );
}
