// Training logic: where you are in your cycle, what you did last time, progression hints.
import * as store from './store.js';
import { todayStr, addDays, daysBetween, setReps, num } from './util.js';

export const routines = () => store.all('routine');
export const routine = (id) => store.get(id);
export const exercises = () => store.all('exercise').filter((e) => !e.archived).sort((a, b) => a.name.localeCompare(b.name));
export const exercise = (id) => store.get(id);

export const sessions = () =>
  store.all('session').sort((a, b) => (a.date === b.date ? (a.startedAt || 0) - (b.startedAt || 0) : a.date < b.date ? -1 : 1));
export const activeSession = () => sessions().find((s) => s.status === 'active') || null;
export const doneSessions = () => sessions().filter((s) => s.status === 'done');

// ---------- schedule ----------
// Rules:
//  • Rest days move forward with the calendar.
//  • A training day only moves forward once you log that workout (or press Skip).
//    So if you miss Pull on Saturday, Sunday becomes Pull and everything shifts back a day.
export function schedule() {
  const s = store.settings();
  const cycle = s.cycle?.length ? s.cycle : ['rest'];
  const n = cycle.length;
  const today = todayStr();
  const skips = new Set(store.all('skip').map((k) => k.date));
  const byDate = {};
  for (const ses of sessions()) {
    if (ses.date < s.anchor.date) continue;
    (byDate[ses.date] ||= []).push(ses);
  }

  let idx = ((s.anchor.index % n) + n) % n;
  const start = s.anchor.date <= today ? s.anchor.date : today;
  const advanceForDay = (d) => {
    const list = byDate[d] || [];
    if (list.length) {
      for (const ses of list) {
        // find the logged routine at/after the current position and move past it
        let k = -1;
        for (let step = 0; step < n; step++) if (cycle[(idx + step) % n] === ses.routineId) { k = idx + step; break; }
        if (k >= 0) idx = (k + 1) % n;
      }
    } else if (skips.has(d)) {
      idx = (idx + 1) % n;
    } else if (cycle[idx] === 'rest') {
      idx = (idx + 1) % n;
    }
  };
  for (let d = start, i = 0; d < today && i < 5000; d = addDays(d, 1), i++) advanceForDay(d);

  const todayIdx = idx;
  const todaySessions = byDate[today] || [];
  const plannedToday = cycle[todayIdx];

  // what comes after today (assumes today goes to plan)
  const afterToday = (() => { const save = idx; advanceForDay(today); let a = idx; if (a === save && !todaySessions.length) a = (save + 1) % n; idx = save; return a; })();

  const planFor = (date) => {
    const off = daysBetween(today, date);
    if (off < 0) return null;
    if (off === 0) return plannedToday;
    return cycle[(afterToday + off - 1) % n];
  };
  return { cycle, today, todayIdx, plannedToday, todaySessions, skippedToday: skips.has(today), planFor, byDate };
}

export function skipToday() { store.put('skip', { id: `skip_${todayStr()}`, date: todayStr() }); }
export function unskipToday() { store.remove(`skip_${todayStr()}`); }
export function setTodayTo(index) {
  store.saveSettings({ anchor: { date: todayStr(), index } });
  store.remove(`skip_${todayStr()}`);
}

// ---------- history ----------
export function lastPerformance(exerciseId, excludeSessionId, onOrBefore) {
  const list = doneSessions();
  for (let i = list.length - 1; i >= 0; i--) {
    const ses = list[i];
    if (ses.id === excludeSessionId) continue;
    if (onOrBefore && ses.date > onOrBefore) continue;
    const e = ses.entries?.find((x) => x.exerciseId === exerciseId);
    const sets = e?.sets?.filter((st) => st.done) || [];
    if (sets.length) return { date: ses.date, sets, sessionId: ses.id };
  }
  return null;
}

// What you're "currently doing" for an exercise: your last session, or your starting numbers.
export function currentNumbers(ex) {
  const last = lastPerformance(ex.id);
  if (last) {
    const top = last.sets.reduce((a, b) => (num(b.w) > num(a.w) ? b : a), last.sets[0]);
    return { w: num(top.w), r: top.r, rL: top.rL, rR: top.rR, from: last.date };
  }
  return { w: ex.startWeight, r: ex.startReps, rL: ex.startL, rR: ex.startR, from: null };
}

export function shouldGoHeavier(ex, last) {
  if (!last || !last.sets.length || !ex.repMax) return false;
  const maxW = Math.max(...last.sets.map((s) => num(s.w) || 0));
  const working = last.sets.filter((s) => (num(s.w) || 0) === maxW);
  return working.every((s) => setReps(s, ex.unilateral) >= ex.repMax);
}

export function newEntry(ex) {
  const last = lastPerformance(ex.id);
  const count = ex.sets || 2;
  const sets = [];
  for (let i = 0; i < count; i++) {
    const src = last ? last.sets[Math.min(i, last.sets.length - 1)] : null;
    sets.push(src
      ? { w: src.w, r: src.r ?? null, rL: src.rL ?? null, rR: src.rR ?? null, rir: null, done: false }
      : { w: ex.startWeight ?? null, r: ex.startReps ?? null, rL: ex.startL ?? ex.startReps ?? null, rR: ex.startR ?? ex.startReps ?? null, rir: null, done: false });
  }
  return { exerciseId: ex.id, sets };
}

export function startSession(routineId, date = todayStr()) {
  const rt = routine(routineId);
  const entries = (rt?.exerciseIds || []).map((id) => exercise(id)).filter(Boolean).map(newEntry);
  return store.put('session', { date, routineId, status: 'active', startedAt: Date.now(), finishedAt: null, notes: '', entries });
}

export function sessionStats(ses) {
  let sets = 0, volume = 0;
  for (const e of ses.entries || []) {
    const ex = exercise(e.exerciseId);
    for (const s of e.sets || []) {
      if (!s.done) continue;
      sets++;
      const reps = ex?.unilateral ? (num(s.rL) || 0) + (num(s.rR) || 0) : num(s.r) || 0;
      volume += (num(s.w) || 0) * reps;
    }
  }
  return { sets, volume: Math.round(volume), exercises: (ses.entries || []).filter((e) => e.sets?.some((s) => s.done)).length };
}

export const routineName = (id) => (id === 'rest' ? 'Rest' : routine(id)?.name || 'Workout');
export const routineColor = (id) => (id === 'rest' ? 'var(--muted)' : routine(id)?.color || 'var(--accent)');
