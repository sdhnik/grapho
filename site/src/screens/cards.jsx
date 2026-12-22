// Картки за макетами Cards / CardError / CardAccent / CardFormula / CardsDone (+ CardsDesktop, CardSessionDesktop).
// Відповіді кожен пристрій пише у свій журнал state/cards-log/<пристрій>/<дата>.json; стан колоди збирається з усіх журналів.
import { useEffect, useRef, useState } from 'preact/hooks';
import { nCards, nDays, taskTitle } from './ui.jsx';
import { Icon } from '../icons.jsx';
import { local, navReplace, setLocal, useStore } from '../hooks.js';
import { allFeedback, cardLogs, cardsNew, feedbackFor, taskById } from '../data.js';
import { DEVICE } from '../gh.js';
import { putOut } from '../outbox.js';
import { accentVariants } from '../fixcheck.js';
import { STEPS, cardStatus, checkAnswer, contextFor, formulaCards, iso, mineCards, replay, sessionFor, streak, upcoming } from '../cards.js';

const wide = () => matchMedia('(min-width: 900px)').matches;
const DAYS = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const KIND_LABEL = { accent: 'наголос', spelling: 'правопис', grammar: 'граматика', vocab: 'лексика', formula: 'формула' };
export const perDay = () => local('cardsPerDay', 8);

// Усі відповіді: журнали з grapho-data + свої локальні (ще не синхронізовані), без повторів.
function allAnswers() {
  const seen = new Set();
  const out = [];
  const push = (a) => {
    const k = `${a.c}|${a.at}`;
    if (!seen.has(k)) (seen.add(k), out.push(a));
  };
  for (const l of cardLogs()) for (const a of l.answers || []) push(a);
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k?.startsWith('grapho.cardlog.')) for (const a of local(k.slice(7), []) || []) push(a);
  }
  return out;
}

export function deckState(now = new Date()) {
  const fbs = allFeedback();
  const cards = [...mineCards(cardsNew(), fbs, (id) => !!taskById(id)?.sample), ...formulaCards()];
  const answers = allAnswers();
  const st = replay(answers);
  const today = iso(now);
  return { cards, answers, st, today, session: sessionFor(cards, st, today, perDay()) };
}

function record(card, ok, hint) {
  const today = iso(new Date());
  const key = `cardlog.${today}`;
  const list = [...(local(key, []) || []), { c: card.id, ok, hint: !!hint, at: new Date().toISOString() }];
  setLocal(key, list);
  putOut(`state/cards-log/${DEVICE}/${today}.json`, { device: DEVICE, date: today, answers: list }, `Картки ${today}`);
}

const sourceLine = (c) => {
  if (c.deck === 'formulas') return c.role;
  const t = taskById(c.source);
  const d = c.added ? `${c.added.slice(8, 10)}.${c.added.slice(5, 7)}` : '';
  return [t ? `з «${taskTitle(t)}»` : null, d].filter(Boolean).join(' · ');
};

function Bar({ cards, st }) {
  const n = { new: 0, learning: 0, learned: 0 };
  for (const c of cards) n[cardStatus(st[c.id])]++;
  const all = cards.length || 1;
  return (
    <div class="ck-bar" aria-label={`нові ${n.new}, повторюються ${n.learning}, вивчено ${n.learned}`}>
      <span class="new" style={{ width: `${(n.new / all) * 100}%` }} />
      <span class="learning" style={{ width: `${(n.learning / all) * 100}%` }} />
      <span class="learned" style={{ width: `${(n.learned / all) * 100}%` }} />
    </div>
  );
}

function Deck({ id, icon, title, sub, cards, st, session }) {
  const n = session.all.filter((c) => c.deck === id).length;
  return (
    <a class="ck-deck" href={`#/cardrun/${id}`}>
      <div class="ck-deck-row">
        <span class="ck-ico"><Icon name={icon} size={20} /></span>
        <div class="ck-deck-t">
          <b>{title}</b>
          <span>{sub}</span>
        </div>
        <div class="ck-deck-n">
          <b>{n ? `${n} сьогодні` : 'на сьогодні все'}</b>
          <span>{nCards(cards.length)}</span>
        </div>
      </div>
      <Bar cards={cards} st={st} />
    </a>
  );
}

const Chip = ({ kind }) => <span class={`ck-chip ${kind}`}>{KIND_LABEL[kind] || kind}</span>;

export function Cards() {
  useStore();
  const { cards, answers, st, today, session } = deckState();
  const mine = cards.filter((c) => c.deck === 'mine');
  const forms = cards.filter((c) => c.deck === 'formulas');
  const days = streak(answers, today);
  const fresh = mine.filter((c) => !st[c.id]).slice(-3).reverse();
  const up = upcoming(cards, st, today, 5);
  const doneToday = answers.some((a) => iso(new Date(a.at)) === today);
  const mins = Math.max(1, Math.round(session.all.length * 0.4));
  const freshMine = session.fresh.filter((c) => c.deck === 'mine').length;
  return (
    <>
      <header class="header page opt-head ck-head">
        <div>
          <h1>Картки</h1>
          <span class="opt-sub">Щодня 3 хвилини{days ? <span class="ck-pc"> · {nDays(days)} поспіль</span> : ''}</span>
        </div>
        {days > 0 && <span class="ck-streak"><Icon name="flame" size={16} />{nDays(days)}</span>}
      </header>
      <main class="main ck-main">
        <div class="ck-grid">
          <div class="ck-col">
            <div class="hero ck-hero">
              {session.all.length ? (
                <>
                  <div class="when">Сьогодні · ~{mins} хв</div>
                  <div class="ck-big"><b>{session.all.length}</b> {nCards(session.all.length).replace(/^\d+ /, '')}</div>
                  <div class="hero-chips ck-chips">
                    {session.due.length > 0 && <span>{session.due.length} повторити</span>}
                    {freshMine > 0 && <span>{freshMine} {freshMine === 1 ? 'нова' : 'нові'} з відгуків</span>}
                    {session.fresh.length - freshMine > 0 && <span>{session.fresh.length - freshMine} {session.fresh.length - freshMine === 1 ? 'нова формула' : 'нові формули'}</span>}
                  </div>
                  <a class="btn ck-start" href="#/cardrun">Почати</a>
                </>
              ) : (
                <>
                  <div class="when">{doneToday ? 'Сьогодні все пройдено' : 'На сьогодні карток немає'}</div>
                  <div class="ck-big"><b>{up[1]?.n || 0}</b> {nCards(up[1]?.n || 0).replace(/^\d+ /, '')} завтра</div>
                  <p class="ck-hero-p">Нові картки з’являться з наступних відгуків.</p>
                </>
              )}
            </div>
            <div class="sec-label ck-sec">Колоди</div>
            <Deck id="mine" icon="alert" title="З моїх листів" sub="помилки й нові слова з відгуків" cards={mine} st={st} session={session} />
            <Deck id="formulas" icon="book" title="Формули" sub="для листа, оголошення, запрошення" cards={forms} st={st} session={session} />
            <div class="ck-legend"><span class="new">нові</span><span class="learning">повторюються</span><span class="learned">вивчено</span></div>
          </div>
          <div class="ck-col">
            <div class="ck-panel ck-pc-only">
              <div class="ck-panel-k">Найближчі повторення</div>
              {up.map((u, i) => {
                const d = new Date(u.day);
                return (
                  <div class="ck-up">
                    <span>{i === 0 ? 'Сьогодні' : `${DAYS[d.getDay()]}, ${d.getDate()}`}</span>
                    <span>{nCards(i === 0 ? session.all.length : u.n)}</span>
                  </div>
                );
              })}
              <p class="ck-rule"><Icon name="clock" size={14} />Знаю: наступний раз через 1, 3, 7, 14, 30, 60 днів. Помилка: картка повертається на завтра.</p>
            </div>
            {fresh.length > 0 && (
              <div class="ck-panel ck-new">
                <div class="ck-panel-k">Нові з відгуків</div>
                {fresh.map((c) => (
                  <div class="ck-new-row"><Chip kind={c.kind} /><span lang="el">{c.correct}</span></div>
                ))}
              </div>
            )}
            <p class="ck-rule ck-phone-only">Знаю: наступний раз через 1, 3, 7, 14, 30, 60 днів. Помилка: картка повертається на завтра.</p>
          </div>
        </div>
      </main>
    </>
  );
}

// ---- рядок наголосів на телефоні ----
const ACC_ROW = ['ά', 'έ', 'ή', 'ί', 'ό', 'ύ', 'ώ', 'ϊ'];
function AccentRow({ onKey }) {
  const [caps, setCaps] = useState(false);
  return (
    <div class="ck-accents" role="toolbar" aria-label="Наголоси">
      <button class={caps ? 'on' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => setCaps(!caps)} aria-label="Велика літера"><Icon name="shift" size={18} /></button>
      {ACC_ROW.map((k) => (
        <button lang="el" onMouseDown={(e) => e.preventDefault()} onClick={() => { onKey(caps ? k.toUpperCase() : k); setCaps(false); }}>{caps ? k.toUpperCase() : k}</button>
      ))}
    </div>
  );
}

function nextText(card, st, ok, hint) {
  if (!ok || hint) return 'Повторимо завтра.';
  const lvl = st[card.id]?.last === iso(new Date()) ? 0 : st[card.id]?.level || 0;
  const n = STEPS[Math.min(lvl, STEPS.length - 1)];
  return `Наступний раз через ${nDays(n)}.`;
}

export function CardRun({ deck }) {
  const [plan] = useState(() => {
    const s = deckState();
    const list = deck ? s.session.all.filter((c) => c.deck === deck) : s.session.all;
    return { list: list.length ? list : sessionFor(s.cards, s.st, s.today, perDay(), deck || null).all, st: s.st, started: Date.now() };
  });
  const [i, setI] = useState(0);
  const [val, setVal] = useState('');
  const [res, setRes] = useState(null); // { ok, hint, picked }
  const [hint, setHint] = useState(false);
  const [log, setLog] = useState([]);
  const input = useRef(null);
  const card = plan.list[i];
  const variants = card?.kind === 'accent' ? accentVariants(card.correct) : null;
  const typed = card && !variants;
  const ctx = card?.deck === 'mine' && typed ? contextFor(card, feedbackFor(card.source)?.transcript) : null;

  useEffect(() => {
    if (typed && input.current && wide()) input.current.focus();
  }, [i]);

  const finish = (all) => {
    setLocal('cards.last', { at: new Date().toISOString(), seconds: Math.round((Date.now() - plan.started) / 1000), ok: all.filter((x) => x.ok).length, wrong: all.filter((x) => !x.ok).map((x) => x.text) });
    navReplace('#/cardsdone');
  };
  if (!card) {
    return (
      <main class="main ck-run">
        <div class="ck-card"><p>На сьогодні карток немає.</p></div>
        <a class="btn block" href="#/cards">До карток</a>
      </main>
    );
  }
  const answer = (ok, picked) => {
    if (res) return;
    record(card, ok, hint);
    setRes({ ok, hint, picked });
    setLog([...log, { ok: ok && !hint, text: card.deck === 'formulas' ? card.el : card.correct }]);
  };
  const next = () => {
    if (i + 1 >= plan.list.length) return finish(log);
    setI(i + 1);
    setVal('');
    setRes(null);
    setHint(false);
  };
  const insert = (k) => {
    const el = input.current;
    if (!el) return setVal(val + k);
    const a = el.selectionStart ?? val.length;
    const b = el.selectionEnd ?? val.length;
    const v = val.slice(0, a) + k + val.slice(b);
    setVal(v);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + k.length, a + k.length); });
  };
  const onEnter = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (res) next();
    else if (val.trim()) answer(checkAnswer(card, val));
  };
  const title = card.deck === 'formulas' ? 'Формули' : 'З моїх листів';
  const inputEl = (
    <input
      ref={input}
      lang="el"
      class={`ck-input${res ? (res.ok ? ' ok' : ' bad') : ''}`}
      value={val}
      onInput={(e) => setVal(e.currentTarget.value)}
      onKeyDown={onEnter}
      readOnly={!!res}
      autocomplete="off"
      autocorrect="off"
      autocapitalize="off"
      spellcheck={false}
      aria-label="Відповідь грецькою"
    />
  );
  return (
    <div class="ck-run-wrap">
      <div class="ck-top">
        <a class="icon-btn ck-close" href="#/cards" aria-label="Закрити"><Icon name="cross" /></a>
        <a class="ck-close-pc" href="#/cards"><Icon name="cross" size={16} />Закрити</a>
        <div class="ck-prog">
          <div class="ck-prog-row"><span>{title}</span><b>{i + 1} / {plan.list.length}</b></div>
          <div class="ck-prog-bar"><span style={{ width: `${((i + (res ? 1 : 0)) / plan.list.length) * 100}%` }} /></div>
        </div>
        <b class="ck-count-pc">{i + 1} / {plan.list.length}</b>
      </div>
      <main class="main ck-run">
        <div class="ck-card">
          <div class="ck-card-top">
            {card.deck === 'formulas' ? <span class="ck-chip formula">формула · {card.cat}</span> : <Chip kind={card.kind} />}
            <span class="ck-src">{sourceLine(card)}</span>
          </div>
          {card.deck === 'formulas' ? (
            <>
              <div class="ck-uk">{card.uk}</div>
              <div class="ck-sep" />
              {inputEl}
            </>
          ) : variants ? (
            <>
              <div class="ck-q">Де наголос?</div>
              <div class="ck-vars">
                {variants.map((v) => {
                  const st = res ? (v === card.correct ? ' ok' : v === res.picked ? ' bad' : ' dim') : '';
                  return <button lang="el" class={`ck-var${st}`} disabled={!!res} onClick={() => answer(v === card.correct, v)}>{v}</button>;
                })}
              </div>
            </>
          ) : (
            <>
              <div class="ck-q">Встав правильну форму</div>
              <div class="ck-sent" lang="el">
                {ctx ? <>{ctx.before} {ctx.lead}</> : null}
                {inputEl}
                {ctx ? <>{ctx.trail} {ctx.after}</> : null}
              </div>
              {card.wrote && <div class="ck-was">Було в тексті: <s lang="el">{card.wrote}</s></div>}
            </>
          )}
          {hint && !res && card.rule_uk && <div class="ck-hint">{card.rule_uk}</div>}
          {res && (
            <div class={`ck-res ${res.ok ? 'ok' : 'bad'}`} role="status">
              <Icon name={res.ok ? 'check' : 'cross'} size={18} />
              <div>
                {res.ok ? <b>Правильно.</b> : <><b>Правильно так:</b> <span lang="el">{card.deck === 'formulas' ? card.el : card.correct}</span>{/[.,!;:]$/.test(card.deck === 'formulas' ? card.el : card.correct) ? '' : '.'}</>} {nextText(card, plan.st, res.ok, res.hint)}
                {!res.ok && card.rule_uk && <div class="ck-res-rule">{card.rule_uk}</div>}
                {card.deck === 'formulas' && card.also?.length > 0 && <div class="ck-res-rule">Також: <b lang="el">{card.also[0]}</b></div>}
              </div>
            </div>
          )}
        </div>
        {card.deck === 'formulas' && !res && <p class="ck-note">Набери фразу грецькою. Наголоси й апостроф перевіряються, дрібні варіанти теж зараховуються.</p>}
        <div class="ck-btns">
          {res ? (
            <button class="btn block" onClick={next}>Далі</button>
          ) : variants ? null : (
            <>
              {card.deck === 'formulas' ? (
                <button class="btn outline" onClick={() => answer(false)}>Не пам’ятаю</button>
              ) : (
                card.rule_uk && <button class="btn outline" disabled={hint} onClick={() => setHint(true)}>Підказка</button>
              )}
              <button class="btn dark grow" disabled={!val.trim()} onClick={() => answer(checkAnswer(card, val))}>Перевірити</button>
            </>
          )}
        </div>
      </main>
      {typed && !res && <AccentRow onKey={insert} />}
    </div>
  );
}

export function CardsDone() {
  useStore();
  const last = local('cards.last', null);
  const { cards, answers, st, today } = deckState();
  const days = streak(answers, today);
  const up = upcoming(cards, st, today, 8);
  const tomorrow = up[1]?.n || 0;
  const later = up.slice(2).find((u) => u.n > 0);
  const DAYF = ['у неділю', 'у понеділок', 'у вівторок', 'у середу', 'у четвер', 'у пʼятницю', 'у суботу'];
  const sec = last?.seconds || 0;
  const wrong = [...new Set(last?.wrong || [])];
  return (
    <main class="main ck-done">
      <div class="ck-done-ico"><Icon name="check" size={34} width={2.6} /></div>
      <h1>Готово на сьогодні</h1>
      <p class="ck-done-sub">{sec >= 60 ? `${Math.floor(sec / 60)} хв ${sec % 60} с` : `${sec} с`}{days ? ` · ${nDays(days)} поспіль` : ''}</p>
      <div class="ck-done-tiles">
        <div><b>{last?.ok || 0}</b><span>знаю</span></div>
        <div class="bad"><b>{wrong.length}</b><span>повторимо завтра</span></div>
      </div>
      {wrong.length > 0 && (
        <>
          <div class="sec-label ck-sec">Ще раз завтра</div>
          {wrong.map((w) => <div class="ck-done-row" lang="el">{w}</div>)}
        </>
      )}
      <p class="ck-done-next">Наступні картки: завтра {tomorrow}{later ? `, ${DAYF[new Date(later.day).getDay()]} ${later.n}` : ''}.</p>
      <div class="ck-btns"><a class="btn block" href="#/">На головну</a></div>
    </main>
  );
}
