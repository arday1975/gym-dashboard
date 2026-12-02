// The workout logging screen + rest timer.
import { html, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import * as store from './store.js';
import * as L from './logic.js';
import { Icon, confirmDialog, toast, useNow } from './ui.js';
import { fmtW, fmtSet, num, setReps, niceDate, relDay, fmtDuration, niceDateLong } from './util.js';
import { ExercisePicker } from './library.js';
import { bestPB, PB_MIN_REPS } from './progress.js';

// ---------- rest timer (global, survives app reloads) ----------
const REST_KEY = 'gym.restEnd';
let audioCtx = null;
export function unlockAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch {}
}
function beep() {
  try {
    unlockAudio();
    const t0 = audioCtx.currentTime;
    [0, 0.25, 0.5].forEach((d, i) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'square'; o.frequency.value = i === 2 ? 1320 : 880;
      g.gain.setValueAtTime(0.0001, t0 + d);
      g.gain.exponentialRampToValueAtTime(0.25, t0 + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.18);
      o.connect(g).connect(audioCtx.destination); o.start(t0 + d); o.stop(t0 + d + 0.2);
    });
  } catch {}
  try { navigator.vibrate?.([300, 100, 300]); } catch {}
}
export const getRestEnd = () => Number(localStorage.getItem(REST_KEY) || 0);
export const setRestEnd = (t) => { if (t) localStorage.setItem(REST_KEY, String(t)); else localStorage.removeItem(REST_KEY); window.dispatchEvent(new Event('rest-change')); };
export const startRest = () => setRestEnd(Date.now() + (store.settings().restSeconds || 180) * 1000);

export function RestTimer() {
  const [end, setEnd] = useState(getRestEnd());
  const now = useNow(250);
  const fired = useRef(false);
  useEffect(() => {
    const f = () => { setEnd(getRestEnd()); fired.current = false; };
    window.addEventListener('rest-change', f);
    return () => window.removeEventListener('rest-change', f);
  }, []);
  const left = Math.ceil((end - now) / 1000);
  useEffect(() => {
    if (end && left <= 0 && !fired.current) { fired.current = true; if (left > -3) beep(); }
  }, [left, end]);
  if (!end || left < -20) return null;
  const total = store.settings().restSeconds || 180;
  const pct = Math.max(0, Math.min(1, left / total));
  const done = left <= 0;
  return html`
    <div class=${'rest-bar' + (done ? ' done' : '')}>
      <div class="rest-fill" style=${{ transform: `scaleX(${pct})` }}></div>
      <div class="rest-inner">
        <${Icon} name="timer" size=${20} />
        <div class="rest-time">${done ? 'GO — next set' : fmtDuration(left)}</div>
        ${!done && html`
          <button class="chip" onClick=${() => setRestEnd(end - 30000)}>−30s</button>
          <button class="chip" onClick=${() => setRestEnd(end + 30000)}>+30s</button>`}
        <button class="chip strong" onClick=${() => setRestEnd(0)}>${done ? 'OK' : 'Skip'}</button>
      </div>
    </div>`;
}

// ---------- PB celebration ----------
function celebratePB(name, w, prev) {
  try { navigator.vibrate?.([80, 60, 80, 60, 200]); } catch {}
  const el = document.createElement('div');
  el.className = 'pb-pop';
  const t = document.createElement('div'); t.className = 'pb-pop-in';
  const a = document.createElement('div'); a.className = 'pb-trophy'; a.textContent = '🏆';
  const b = document.createElement('div'); b.className = 'pb-head'; b.textContent = 'NEW PB';
  const c = document.createElement('div'); c.className = 'pb-sub'; c.textContent = `${name} · ${fmtW(w)} kg${prev ? `  (was ${fmtW(prev)})` : ''}`;
  t.append(a, b, c); el.append(t);
  for (let i = 0; i < 28; i++) { const p = document.createElement('i'); p.style.setProperty('--x', `${Math.random() * 100}%`); p.style.setProperty('--d', `${0.6 + Math.random() * 0.9}s`); p.style.setProperty('--c', ['#ffc53d', '#ff5a1f', '#3ddc84', '#4f9dde', '#fff'][i % 5]); el.append(p); }
  el.onclick = () => el.remove();
  document.body.append(el);
  setTimeout(() => el.remove(), 2600);
}

// ---------- workout screen ----------
export function WorkoutScreen({ sessionId, onClose }) {
  const ses = store.get(sessionId);
  const [picking, setPicking] = useState(false);
  const [menu, setMenu] = useState(null);
  const now = useNow(1000);
  if (!ses) return null;
  const editing = ses.status === 'done';
  const rt = L.routine(ses.routineId);
  const color = L.routineColor(ses.routineId);

  const update = (fn) => { const copy = structuredClone(ses); fn(copy); store.put('session', copy); };

  const finish = async () => {
    const st = L.sessionStats(ses);
    if (st.sets === 0) {
      const ok = await confirmDialog({ title: 'No sets ticked', message: 'Tick ✓ the sets you completed. Discard this workout instead?', ok: 'Discard', cancel: 'Keep going', danger: true });
      if (ok) { store.remove(ses.id); setRestEnd(0); onClose(); }
      return;
    }
    const unticked = ses.entries.reduce((n, e) => n + e.sets.filter((s) => !s.done).length, 0);
    if (unticked) {
      const ok = await confirmDialog({ title: 'Finish workout?', message: `${unticked} set${unticked > 1 ? 's are' : ' is'} not ticked and won't count.`, ok: 'Finish', cancel: 'Back' });
      if (!ok) return;
    }
    update((s) => { s.status = 'done'; s.finishedAt = Date.now(); });
    setRestEnd(0);
    toast(`Workout saved 💪  ${st.sets} sets · ${st.volume.toLocaleString()} kg moved`, 'good');
    onClose();
  };

  const discard = async () => {
    const ok = await confirmDialog({ title: editing ? 'Delete this workout?' : 'Discard workout?', message: 'This removes it from your history.', ok: 'Delete', danger: true });
    if (ok) { store.remove(ses.id); setRestEnd(0); onClose(); }
  };

  const addExercise = (ex) => {
    update((s) => { s.entries.push(L.newEntry(ex)); });
    setPicking(false);
    setTimeout(() => document.querySelector('.ex-card:last-of-type')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  const elapsed = editing ? null : fmtDuration((now - ses.startedAt) / 1000);
  const stats = L.sessionStats(ses);
  const totalSets = ses.entries.reduce((n, e) => n + e.sets.length, 0);

  return html`
    <div class="sheet workout" style=${{ '--rt': color }}>
      <header class="sheet-head workout-head">
        <button class="icon-btn" onClick=${onClose} aria-label="Minimise"><${Icon} name="down" /></button>
        <div class="wh-title">
          <h2>${rt?.name || 'Workout'}</h2>
          <div class="wh-sub">${editing ? niceDateLong(ses.date) : html`<span class="mono">${elapsed}</span> · ${stats.sets}/${totalSets} sets`}</div>
        </div>
        ${editing
          ? html`<button class="btn small" onClick=${onClose}>Done</button>`
          : html`<button class="btn small primary" onClick=${finish}>Finish</button>`}
      </header>
      <div class="progress-strip"><div style=${{ width: `${totalSets ? (stats.sets / totalSets) * 100 : 0}%` }}></div></div>
      <div class="sheet-body workout-body">
        ${ses.entries.length === 0 && html`
          <div class="empty">
            <div class="empty-big">${rt?.name?.toUpperCase() || 'FREE'} DAY</div>
            <p>Add the exercises you're doing today. Each one shows what you did last time.</p>
          </div>`}
        ${ses.entries.map((entry, i) => html`
          <${ExerciseCard} key=${entry.exerciseId + i} entry=${entry} index=${i} ses=${ses} update=${update}
            menuOpen=${menu === i} setMenu=${(v) => setMenu(v ? i : null)} />`)}
        <button class="btn wide outline" onClick=${() => setPicking(true)}><${Icon} name="plus" /> Add exercise</button>
        <label class="notes">
          <span><${Icon} name="note" size=${18} /> Session notes</span>
          <textarea rows="3" placeholder="How did it feel? Anything to remember next time…" value=${ses.notes || ''}
            onInput=${(e) => update((s) => { s.notes = e.target.value; })}></textarea>
        </label>
        <button class="btn wide ghost danger-text" onClick=${discard}><${Icon} name="trash" size=${18} /> ${editing ? 'Delete workout' : 'Discard workout'}</button>
      </div>
      ${picking && html`<${ExercisePicker} title="Add exercise" exclude=${ses.entries.map((e) => e.exerciseId)} onPick=${addExercise} onClose=${() => setPicking(false)} />`}
    </div>`;
}

function ExerciseCard({ entry, index, ses, update, menuOpen, setMenu }) {
  const ex = L.exercise(entry.exerciseId);
  if (!ex) return null;
  const last = L.lastPerformance(ex.id, ses.id, ses.date);
  const heavier = L.shouldGoHeavier(ex, last);
  const uni = ex.unilateral;
  const range = ex.repMin && ex.repMax ? (ex.repMin === ex.repMax ? `${ex.repMax} reps` : `${ex.repMin}–${ex.repMax} reps`) : '';

  const setField = (si, field, value) => update((s) => { s.entries[index].sets[si][field] = value; });
  const toggleDone = (si) => {
    const wasDone = entry.sets[si].done;
    update((s) => { s.entries[index].sets[si].done = !wasDone; });
    if (!wasDone) {
      if (ses.status === 'active') { unlockAudio(); startRest(); }
      // PB check: heaviest weight for 5+ reps, beating history and earlier sets today
      const s = entry.sets[si];
      const w = num(s.w) || 0;
      if (setReps(s, uni) >= PB_MIN_REPS && w > 0) {
        let best = bestPB(ex, ses.id);
        ses.entries.forEach((e2, ei) => { if (e2.exerciseId === ex.id) e2.sets.forEach((x, xi) => { if (x.done && !(ei === index && xi === si) && setReps(x, uni) >= PB_MIN_REPS) best = Math.max(best, num(x.w) || 0); }); });
        if (w > best) celebratePB(ex.name, w, best);
      }
    }
  };
  const cycleRir = (si) => {
    const order = [null, 0, 1, 2, 3, 4];
    const cur = entry.sets[si].rir ?? null;
    setField(si, 'rir', order[(order.indexOf(cur) + 1) % order.length]);
  };
  const addSet = () => update((s) => { const sets = s.entries[index].sets; const p = sets[sets.length - 1] || {}; sets.push({ w: p.w ?? null, r: p.r ?? null, rL: p.rL ?? null, rR: p.rR ?? null, rir: null, done: false }); });
  const removeSet = () => update((s) => { s.entries[index].sets.pop(); });
  const move = (d) => { update((s) => { const a = s.entries; const j = index + d; if (j < 0 || j >= a.length) return; [a[index], a[j]] = [a[j], a[index]]; }); setMenu(false); };
  const removeEx = () => { update((s) => { s.entries.splice(index, 1); }); setMenu(false); };

  const beats = (s, prev) => {
    if (!prev || !s.done) return false;
    const w = num(s.w) || 0, pw = num(prev.w) || 0;
    return w > pw || (w === pw && setReps(s, uni) > setReps(prev, uni));
  };

  return html`
    <section class="ex-card">
      <div class="ex-head">
        <div>
          <h3><button class="ex-name" onClick=${() => window.dispatchEvent(new CustomEvent('open-exercise', { detail: ex.id }))}>${ex.name}</button></h3>
          <div class="ex-meta">
            ${range && html`<span>${range}</span>`}
            ${uni && html`<span class="tag">L / R</span>`}
            ${heavier && html`<span class="tag hot"><${Icon} name="up" size=${12} stroke=${3} /> Go heavier</span>`}
          </div>
        </div>
        <button class="icon-btn" onClick=${() => setMenu(!menuOpen)} aria-label="Exercise options"><${Icon} name="more" /></button>
      </div>
      ${menuOpen && html`
        <div class="ex-menu">
          <button onClick=${() => move(-1)}><${Icon} name="up" size=${16} /> Move up</button>
          <button onClick=${() => move(1)}><${Icon} name="down" size=${16} /> Move down</button>
          <button class="danger-text" onClick=${removeEx}><${Icon} name="x" size=${16} /> Remove</button>
        </div>`}
      <div class="last-line">
        ${last
          ? html`<span class="lbl">Last · ${relDay(last.date)}</span> ${last.sets.map((s) => fmtSet(s, uni)).join('  ·  ')}`
          : html`<span class="lbl">Starting point</span> ${fmtW(ex.startWeight)}kg × ${uni ? `${ex.startL ?? ex.startReps}L/${ex.startR ?? ex.startReps}R` : ex.startReps}`}
      </div>
      <div class=${'set-grid' + (uni ? ' uni' : '')}>
        <div class="sg-h">Set</div><div class="sg-h">Prev</div><div class="sg-h">kg</div>
        <div class="sg-h">${uni ? 'Reps L · R' : 'Reps'}</div><div class="sg-h" title="Reps left in the tank">RIR</div><div class="sg-h"></div>
        ${entry.sets.map((s, si) => {
          const prev = last?.sets[si];
          const beat = beats(s, prev);
          return html`
            <div class=${'sg-n' + (s.done ? ' done' : '')}>${si + 1}</div>
            <div class="sg-prev">${prev ? fmtSet(prev, uni) : '—'}</div>
            <input class=${'num' + (s.done ? ' done' : '')} inputmode="decimal" enterkeyhint="next" value=${s.w ?? ''} aria-label=${`Set ${si + 1} weight`}
              onFocus=${(e) => e.target.select()} onInput=${(e) => setField(si, 'w', e.target.value.replace(',', '.'))} />
            ${uni
              ? html`<div class="lr">
                  <input class=${'num' + (s.done ? ' done' : '')} inputmode="numeric" value=${s.rL ?? ''} aria-label="Left reps" onFocus=${(e) => e.target.select()} onInput=${(e) => setField(si, 'rL', e.target.value)} />
                  <input class=${'num' + (s.done ? ' done' : '')} inputmode="numeric" value=${s.rR ?? ''} aria-label="Right reps" onFocus=${(e) => e.target.select()} onInput=${(e) => setField(si, 'rR', e.target.value)} />
                </div>`
              : html`<input class=${'num' + (s.done ? ' done' : '')} inputmode="numeric" value=${s.r ?? ''} aria-label=${`Set ${si + 1} reps`}
                  onFocus=${(e) => e.target.select()} onInput=${(e) => setField(si, 'r', e.target.value)} />`}
            <button class=${'rir' + (s.rir != null ? ' set' : '')} onClick=${() => cycleRir(si)} aria-label="Reps left in tank">${s.rir == null ? '–' : s.rir === 4 ? '4+' : s.rir}</button>
            <button class=${'tick' + (s.done ? ' on' : '') + (beat ? ' beat' : '')} onClick=${() => toggleDone(si)} aria-label="Set done"><${Icon} name="check" size=${20} stroke=${3} /></button>`;
        })}
      </div>
      <div class="ex-foot">
        <button class="chip" onClick=${addSet}><${Icon} name="plus" size=${14} /> Set</button>
        ${entry.sets.length > 1 && html`<button class="chip" onClick=${removeSet}><${Icon} name="minus" size=${14} /> Set</button>`}
        ${entry.sets.some((s, si) => beats(s, last?.sets[si])) && html`<span class="beat-note"><${Icon} name="flame" size=${14} /> Beat last time</span>`}
      </div>
    </section>`;
}
