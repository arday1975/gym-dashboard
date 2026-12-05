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
        for (let step = 0; step < n; step++) if (cycle[(idx + step) % n] === (ses.countsAs || ses.routineId)) { k = idx + step; break; }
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

// countsAs: do a different workout but have it fill this cycle slot (e.g. Upper instead of Push),
// so the rest of the schedule carries on unchanged.
export function startSession(routineId, date = todayStr(), countsAs = null) {
  const rt = routine(routineId);
  const entries = (rt?.exerciseIds || []).map((id) => exercise(id)).filter(Boolean).map(newEntry);
  return store.put('session', { date, routineId, ...(countsAs && countsAs !== routineId ? { countsAs } : {}), status: 'active', startedAt: Date.now(), finishedAt: null, notes: '', entries });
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

// ---------- Update 4: "beat last time" targets ----------
// The next step up from a set: +1 rep, or more weight once you're at the top of the rep range.
export const weightStep = (w) => (w < 20 ? 1 : 2.5);
export function targetFor(ex, prev) {
  if (!prev) return null;
  const w = num(prev.w);
  if (w == null) return null;
  const uni = ex.unilateral;
  const reps = setReps(prev, uni);
  if (!reps) return null;
  if (ex.repMax && reps >= ex.repMax) {
    const nw = Math.round((w + weightStep(w)) * 100) / 100;
    const r = ex.repMin || reps;
    return { w: nw, r, rL: r, rR: r, heavier: true };
  }
  if (uni) {
    const want = reps + 1;
    return { w, rL: Math.max(num(prev.rL) || 0, want), rR: Math.max(num(prev.rR) || 0, want), r: want, heavier: false };
  }
  return { w, r: reps + 1, heavier: false };
}
// baseline "set" from the starting numbers, used before an exercise has history
export const startingSet = (ex) => ({ w: ex.startWeight, r: ex.startReps, rL: ex.startL ?? ex.startReps, rR: ex.startR ?? ex.startReps });

// ---------- Update 4: stall detector ----------
// Stalled = no new best (more top weight, or more reps at the same top weight) for 3+ weeks,
// while still training it (2+ sessions since the last best, last one within 4 weeks).
export const STALL_DAYS = 21;
export function stallInfo(ex, today = todayStr()) {
  const uni = ex.unilateral;
  let bestW = num(ex.startWeight) || 0;
  let bestR = uni ? Math.min(ex.startL ?? ex.startReps ?? 0, ex.startR ?? ex.startReps ?? 0) : ex.startReps ?? 0;
  let since = null, after = 0, lastDate = null, first = null, lastTop = null;
  for (const ses of doneSessions()) {
    if (ses.date > today) continue;
    const e = ses.entries?.find((x) => x.exerciseId === ex.id);
    const sets = (e?.sets || []).filter((s) => s.done && num(s.w) != null);
    if (!sets.length) continue;
    const top = Math.max(...sets.map((s) => num(s.w) || 0));
    const reps = Math.max(...sets.filter((s) => (num(s.w) || 0) === top).map((s) => setReps(s, uni)));
    if (!first) first = ses.date;
    lastDate = ses.date; lastTop = top;
    if (top > bestW || (top === bestW && reps > bestR)) { bestW = top; bestR = reps; since = ses.date; after = 0; }
    else after++;
  }
  if (!lastDate) return null;
  const from = since || first;
  const days = daysBetween(from, today);
  const stalled = days >= STALL_DAYS && after >= 2 && daysBetween(lastDate, today) <= 28;
  if (!stalled) return null;
  const w = lastTop || bestW;
  const drop = Math.round(w * 0.9 * 2) / 2;
  return { since: from, weeks: Math.floor(days / 7), bestW, bestR, drop, sessions: after };
}
export const stalledExercises = () => exercises().map((ex) => ({ ex, info: stallInfo(ex) })).filter((x) => x.info);
export const stallTips = (ex, info) => [
  `Drop to ${info.drop} kg (about 10% lighter) and build back up. You'll usually pass your old best within a few weeks.`,
  `Change the rep range, e.g. ${ex.repMax >= 10 ? '6–8' : `${(ex.repMax || 8) + 2}–${(ex.repMax || 8) + 4}`} reps for a block.`,
  `Swap it for a similar ${ex.muscle ? ex.muscle.toLowerCase() + ' ' : ''}exercise for a few weeks.`,
];

// ---------- Update 4: workout summary ----------
export function previousOfRoutine(ses) {
  const list = doneSessions().filter((s) => s.id !== ses.id && s.routineId === ses.routineId &&
    (s.date < ses.date || (s.date === ses.date && (s.startedAt || 0) < (ses.startedAt || 0))));
  return list[list.length - 1] || null;
}
