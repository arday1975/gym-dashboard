// Library: your exercises, routines and weekly loop. Add / edit / delete everything here.
import { html, useState } from '../vendor/preact-htm.js';
import * as store from './store.js';
import * as L from './logic.js';
import { MUSCLES, normMuscle } from './seed.js';
import { Icon, Sheet, confirmDialog, toast } from './ui.js';
import { fmtW } from './util.js';

const sortedRoutines = () => { const c = store.settings().cycle; const pos = (id) => { const i = c.indexOf(id); return i < 0 ? 99 : i; }; return L.routines().sort((a, b) => pos(a.id) - pos(b.id) || a.name.localeCompare(b.name)); };
const COLORS = ['#ff5a1f', '#3d9bff', '#b6f23a', '#c77dff', '#ffc53d', '#ff4d8d', '#2ee6c5', '#9aa0a6'];

export function LibraryTab() {
  const [seg, setSeg] = useState('routines');
  const [editEx, setEditEx] = useState(null);
  const [editRt, setEditRt] = useState(null);
  const [q, setQ] = useState('');

  const exs = L.exercises().filter((e) => e.name.toLowerCase().includes(q.toLowerCase()));
  const byMuscle = {};
  exs.forEach((e) => (byMuscle[normMuscle(e.muscle)] ||= []).push(e));

  return html`
    <div class="page">
      <header class="page-head"><h1>Library</h1></header>
      <div class="seg">
        <button class=${seg === 'routines' ? 'on' : ''} onClick=${() => setSeg('routines')}>Routines</button>
        <button class=${seg === 'exercises' ? 'on' : ''} onClick=${() => setSeg('exercises')}>Exercises</button>
      </div>

      ${seg === 'routines' && html`
        <div class="list">
          ${sortedRoutines().map((r) => html`
            <button class="row" key=${r.id} onClick=${() => setEditRt(r.id)}>
              <span class="dot" style=${{ background: r.color }}></span>
              <span class="row-main"><b>${r.name}</b>
                <small>${r.free ? 'Pick exercises on the day' : `${r.exerciseIds.filter((id) => L.exercise(id) && !L.exercise(id).archived).length} exercises`}</small></span>
              <${Icon} name="right" size=${18} />
            </button>`)}
          <button class="row add" onClick=${() => { const r = store.put('routine', { name: 'New routine', color: COLORS[5], free: false, exerciseIds: [] }); setEditRt(r.id); }}>
            <${Icon} name="plus" /> <span class="row-main"><b>New routine</b></span>
          </button>
        </div>
        <${CycleEditor} />`}

      ${seg === 'exercises' && html`
        <div class="search"><${Icon} name="search" size=${18} /><input placeholder="Search exercises" value=${q} onInput=${(e) => setQ(e.target.value)} /></div>
        <button class="btn wide outline" onClick=${() => setEditEx('new')}><${Icon} name="plus" /> New exercise</button>
        ${MUSCLES.filter((m) => byMuscle[m]).map((m) => html`
          <div class="group-label">${m}</div>
          <div class="list">
            ${byMuscle[m].map((e) => html`
              <button class="row" key=${e.id} onClick=${() => window.dispatchEvent(new CustomEvent('open-exercise', { detail: e.id }))}>
                <span class="row-main"><b>${e.name}</b>
                  <small>${fmtW(L.currentNumbers(e).w)}kg · ${e.repMin === e.repMax ? e.repMax : `${e.repMin}–${e.repMax}`} reps${e.unilateral ? ' · L/R' : ''}</small></span>
                <${Icon} name="right" size=${18} />
              </button>`)}
          </div>`)}`}

      ${editEx && html`<${ExerciseEditor} id=${editEx === 'new' ? null : editEx} onClose=${() => setEditEx(null)} />`}
      ${editRt && html`<${RoutineEditor} id=${editRt} onClose=${() => setEditRt(null)} />`}
    </div>`;
}

// ---------- the weekly loop ----------
function CycleEditor() {
  const s = store.settings();
  const cycle = s.cycle;
  const [adding, setAdding] = useState(false);
  const save = (c) => {
    // keep "today" pointing at the same position where possible
    const sch = L.schedule();
    store.saveSettings({ cycle: c, anchor: { date: sch.today, index: Math.min(sch.todayIdx, c.length - 1) } });
  };
  const move = (i, d) => { const c = [...cycle]; const j = i + d; if (j < 0 || j >= c.length) return; [c[i], c[j]] = [c[j], c[i]]; save(c); };
  const del = (i) => { if (cycle.length <= 1) return; const c = [...cycle]; c.splice(i, 1); save(c); };
  const add = (id) => { save([...cycle, id]); setAdding(false); };
  return html`
    <div class="group-label">Your training loop</div>
    <p class="hint">Repeats in this order. Rest days move on by themselves; a workout stays as “today” until you log it or skip it.</p>
    <div class="list">
      ${cycle.map((id, i) => html`
        <div class="row static" key=${i}>
          <span class="cyc-n">${i + 1}</span>
          <span class="dot" style=${{ background: L.routineColor(id) }}></span>
          <span class="row-main"><b>${L.routineName(id)}</b></span>
          <button class="icon-btn sm" onClick=${() => move(i, -1)} aria-label="Move up"><${Icon} name="up" size=${16} /></button>
          <button class="icon-btn sm" onClick=${() => move(i, 1)} aria-label="Move down"><${Icon} name="down" size=${16} /></button>
          <button class="icon-btn sm" onClick=${() => del(i)} aria-label="Remove"><${Icon} name="x" size=${16} /></button>
        </div>`)}
      ${adding
        ? html`<div class="row static wrap">
            ${[...L.routines().map((r) => r.id), 'rest'].map((id) => html`<button class="chip" onClick=${() => add(id)}>${L.routineName(id)}</button>`)}
            <button class="chip" onClick=${() => setAdding(false)}>Cancel</button>
          </div>`
        : html`<button class="row add" onClick=${() => setAdding(true)}><${Icon} name="plus" /> <span class="row-main"><b>Add day to loop</b></span></button>`}
    </div>`;
}

// ---------- routine editor ----------
function RoutineEditor({ id, onClose }) {
  const r = store.get(id);
  const [picking, setPicking] = useState(false);
  if (!r) return null;
  const save = (patch) => store.put('routine', { ...r, ...patch });
  const ids = r.exerciseIds.filter((x) => L.exercise(x) && !L.exercise(x).archived);
  const move = (i, d) => { const a = [...ids]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; save({ exerciseIds: a }); };
  const del = async () => {
    const ok = await confirmDialog({ title: `Delete ${r.name}?`, message: 'Past workouts stay in your history. It will also be removed from your training loop.', ok: 'Delete', danger: true });
    if (!ok) return;
    const s = store.settings();
    const c = s.cycle.filter((x) => x !== id);
    store.saveSettings({ cycle: c.length ? c : ['rest'], anchor: { date: L.schedule().today, index: 0 } });
    store.remove(id); onClose();
  };
  return html`
    <${Sheet} title="Routine" onClose=${onClose} after=${picking && html`<${ExercisePicker} title="Add to ${r.name}" exclude=${ids} onPick=${(ex) => { save({ exerciseIds: [...ids, ex.id] }); setPicking(false); }} onClose=${() => setPicking(false)} />`}>
      <label class="field"><span>Name</span><input value=${r.name} onInput=${(e) => save({ name: e.target.value })} /></label>
      <div class="field"><span>Colour</span>
        <div class="swatches">${COLORS.map((c) => html`<button class=${'sw' + (r.color === c ? ' on' : '')} style=${{ background: c }} onClick=${() => save({ color: c })} aria-label="colour"></button>`)}</div>
      </div>
      <label class="toggle-row">
        <span><b>Free day</b><small>Start empty and pick exercises on the day (like your Upper / Lower days)</small></span>
        <input type="checkbox" checked=${r.free} onChange=${(e) => save({ free: e.target.checked })} />
      </label>
      ${!r.free && html`
        <div class="group-label">Exercises</div>
        <div class="list">
          ${ids.map((xid, i) => { const ex = L.exercise(xid); return html`
            <div class="row static" key=${xid}>
              <span class="row-main"><b>${ex.name}</b><small>${fmtW(L.currentNumbers(ex).w)}kg · ${ex.repMin === ex.repMax ? ex.repMax : `${ex.repMin}–${ex.repMax}`} reps</small></span>
              <button class="icon-btn sm" onClick=${() => move(i, -1)} aria-label="Move up"><${Icon} name="up" size=${16} /></button>
              <button class="icon-btn sm" onClick=${() => move(i, 1)} aria-label="Move down"><${Icon} name="down" size=${16} /></button>
              <button class="icon-btn sm" onClick=${() => save({ exerciseIds: ids.filter((x) => x !== xid) })} aria-label="Remove"><${Icon} name="x" size=${16} /></button>
            </div>`; })}
          <button class="row add" onClick=${() => setPicking(true)}><${Icon} name="plus" /> <span class="row-main"><b>Add exercise</b></span></button>
        </div>`}
      <button class="btn wide ghost danger-text" onClick=${del}><${Icon} name="trash" size=${18} /> Delete routine</button>
    <//>`;
}

// ---------- exercise editor ----------
export function ExerciseEditor({ id, onClose, onCreated, initialName = '', cls = '' }) {
  const existing = id ? store.get(id) : null;
  const [f, setF] = useState(() => existing ? { ...existing, muscle: normMuscle(existing.muscle) } : {
    name: initialName, muscle: 'Chest', unilateral: false, repMin: 6, repMax: 8, sets: 2, startWeight: '', startReps: 8, startL: null, startR: null,
  });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const save = () => {
    if (!f.name.trim()) { toast('Give it a name first', 'bad'); return; }
    const repMin = Number(f.repMin) || 1, repMax = Math.max(Number(f.repMax) || repMin, repMin);
    const data = { ...f, name: f.name.trim(), repMin, repMax, sets: Math.max(1, Number(f.sets) || 2),
      startWeight: Number(String(f.startWeight).replace(',', '.')) || 0, startReps: Number(f.startReps) || repMax };
    const saved = store.put('exercise', data);
    toast('Saved', 'good');
    onCreated?.(saved);
    onClose();
  };
  const del = async () => {
    const ok = await confirmDialog({ title: `Delete ${existing.name}?`, message: 'It disappears from your routines and lists. Your past workouts with it are kept.', ok: 'Delete', danger: true });
    if (!ok) return;
    store.put('exercise', { ...existing, archived: true });
    L.routines().forEach((r) => { if (r.exerciseIds.includes(existing.id)) store.put('routine', { ...r, exerciseIds: r.exerciseIds.filter((x) => x !== existing.id) }); });
    onClose();
  };
  return html`
    <${Sheet} cls=${cls} title=${existing ? 'Edit exercise' : 'New exercise'} onClose=${onClose} right=${html`<button class="btn small primary" onClick=${save}>Save</button>`}>
      <label class="field"><span>Name</span><input value=${f.name} placeholder="e.g. Cable Fly" onInput=${(e) => set('name', e.target.value)} /></label>
      <div class="field"><span>Muscle group</span>
        <div class="chips-wrap">${MUSCLES.map((m) => html`
          <button type="button" key=${m} class=${'chip' + (m === f.muscle ? ' strong' : '')} onClick=${() => set('muscle', m)}>${m}</button>`)}</div>
      </div>
      <label class="toggle-row">
        <span><b>Single-arm / single-leg</b><small>Log left and right reps separately</small></span>
        <input type="checkbox" checked=${f.unilateral} onChange=${(e) => set('unilateral', e.target.checked)} />
      </label>
      <div class="field-row">
        <label class="field"><span>Rep range from</span><input inputmode="numeric" value=${f.repMin} onInput=${(e) => set('repMin', e.target.value)} /></label>
        <label class="field"><span>to</span><input inputmode="numeric" value=${f.repMax} onInput=${(e) => set('repMax', e.target.value)} /></label>
        <label class="field"><span>Sets</span><input inputmode="numeric" value=${f.sets} onInput=${(e) => set('sets', e.target.value)} /></label>
      </div>
      <p class="hint">When you hit the top of the range on every set, you'll see “Go heavier”.</p>
      <div class="group-label">Starting point (used until you log it)</div>
      <div class="field-row">
        <label class="field"><span>Weight (kg)</span><input inputmode="decimal" value=${f.startWeight} onInput=${(e) => set('startWeight', e.target.value)} /></label>
        ${f.unilateral
          ? html`<label class="field"><span>Reps L</span><input inputmode="numeric" value=${f.startL ?? f.startReps} onInput=${(e) => set('startL', Number(e.target.value) || null)} /></label>
                 <label class="field"><span>Reps R</span><input inputmode="numeric" value=${f.startR ?? f.startReps} onInput=${(e) => set('startR', Number(e.target.value) || null)} /></label>`
          : html`<label class="field"><span>Reps</span><input inputmode="numeric" value=${f.startReps} onInput=${(e) => set('startReps', e.target.value)} /></label>`}
      </div>
      ${existing && html`<button class="btn wide ghost danger-text" onClick=${del}><${Icon} name="trash" size=${18} /> Delete exercise</button>`}
    <//>`;
}

// ---------- exercise picker ----------
export function ExercisePicker({ title, exclude = [], onPick, onClose, firstMuscle }) {
  if (firstMuscle) firstMuscle = normMuscle(firstMuscle);
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const list = L.exercises().filter((e) => !exclude.includes(e.id) && e.name.toLowerCase().includes(q.toLowerCase()));
  const byMuscle = {};
  list.forEach((e) => (byMuscle[normMuscle(e.muscle)] ||= []).push(e));
  // Shown instead of the list (not inside it): on iPhone a form opened inside the scrolling list gets hidden.
  if (creating) return html`<${ExerciseEditor} cls="over" initialName=${q} onClose=${() => setCreating(false)} onCreated=${(ex) => onPick(ex)} />`;
  return html`
    <${Sheet} title=${title} onClose=${onClose} cls="over">
      <div class="search"><${Icon} name="search" size=${18} /><input autofocus placeholder="Search" value=${q} onInput=${(e) => setQ(e.target.value)} /></div>
      <button class="btn wide outline" onClick=${() => setCreating(true)}><${Icon} name="plus" /> Create “${q || 'new exercise'}”</button>
      ${[...MUSCLES.filter((m) => m === firstMuscle), ...MUSCLES.filter((m) => m !== firstMuscle)].filter((m) => byMuscle[m]).map((m) => html`
        <div class="group-label">${m}${m === firstMuscle ? ' · same muscle' : ''}</div>
        <div class="list">
          ${byMuscle[m].map((e) => html`
            <button class="row" key=${e.id} onClick=${() => onPick(e)}>
              <span class="row-main"><b>${e.name}</b><small>${fmtW(L.currentNumbers(e).w)}kg · ${e.repMin === e.repMax ? e.repMax : `${e.repMin}–${e.repMax}`} reps</small></span>
              <${Icon} name="plus" size=${18} />
            </button>`)}
        </div>`)}
    <//>`;
}
