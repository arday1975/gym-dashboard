import { html, render, useState, useEffect } from '../vendor/preact-htm.js';
import * as store from './store.js';
import * as L from './logic.js';
import { Icon, DialogHost, ToastHost, confirmDialog, toast } from './ui.js';
import { WorkoutScreen, RestTimer, WorkoutSummary } from './workout.js';
import { LibraryTab } from './library.js';
import { ProgressTab, ExerciseProgress } from './progress.js';
import { HealthCards, HealthSettings } from './health.js';
import { todayStr, addDays, dayShort, niceDate, niceDateLong, relDay, fmtW, fmtSet, parseDate, dateStr, MONTHS_LONG } from './util.js';

function useStore() {
  const [, setV] = useState(0);
  useEffect(() => store.subscribe(() => setV((v) => v + 1)), []);
}

// ================= App shell =================
function App() {
  useStore();
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState(() => sessionStorage.getItem('gym.tab') || 'today');
  const [openSession, setOpenSession] = useState(null);
  const [exDetail, setExDetail] = useState(null);
  const [summary, setSummary] = useState(null);
  useEffect(() => { const f = (e) => setSummary(e.detail); window.addEventListener('workout-summary', f); return () => window.removeEventListener('workout-summary', f); }, []);
  useEffect(() => { const f = (e) => setExDetail(e.detail); window.addEventListener('open-exercise', f); return () => window.removeEventListener('open-exercise', f); }, []);
  useEffect(() => { store.initAuth().finally(() => setReady(true)); }, []);
  useEffect(() => { try { sessionStorage.setItem('gym.tab', tab); } catch {} }, [tab]);
  // re-render at midnight / when coming back to the app so "today" is right
  useEffect(() => {
    const f = () => document.visibilityState === 'visible' && setReady((r) => r);
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);

  if (!ready) return html`<div class="splash"><div class="logo-mark">GYM</div></div>`;
  if (!store.getUser()) return html`<${Login} />`;

  const active = L.activeSession();
  const open = (id) => setOpenSession(id);

  return html`
    <div class="app">
      <main class="main">
        ${tab === 'today' && html`<${TodayTab} open=${open} />`}
        ${tab === 'calendar' && html`<${CalendarTab} open=${open} />`}
        ${tab === 'progress' && html`<${ProgressTab} openExercise=${setExDetail} />`}
        ${tab === 'library' && html`<${LibraryTab} />`}
        ${tab === 'settings' && html`<${SettingsTab} />`}
      </main>
      ${active && !openSession && html`
        <button class="resume-bar" onClick=${() => open(active.id)} style=${{ '--rt': L.routineColor(active.routineId) }}>
          <span class="pulse"></span> ${L.routineName(active.routineId)} in progress <b>Resume</b>
        </button>`}
      <${RestTimer} />
      <nav class="tabbar">
        ${[['today', 'home', 'Today'], ['calendar', 'cal', 'Calendar'], ['progress', 'chart', 'Progress'], ['library', 'lib', 'Library'], ['settings', 'cog', 'Settings']].map(([id, icon, label]) => html`
          <button class=${tab === id ? 'on' : ''} onClick=${() => setTab(id)}><${Icon} name=${icon} /><span>${label}</span></button>`)}
      </nav>
      ${openSession && html`<${WorkoutScreen} sessionId=${openSession} onClose=${() => setOpenSession(null)} />`}
      ${exDetail && html`<${ExerciseProgress} id=${exDetail} onClose=${() => setExDetail(null)} />`}
      ${summary && html`<${WorkoutSummary} sessionId=${summary} onClose=${() => setSummary(null)} onOpen=${(id) => { setSummary(null); setOpenSession(id); }} />`}
      <${DialogHost} />
      <${ToastHost} />
    </div>`;
}

// ================= Login =================
function Login() {
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { mode === 'signin' ? await store.signIn(email.trim(), pw) : await store.signUp(email.trim(), pw); }
    catch (x) { setErr(x.message || String(x)); }
    finally { setBusy(false); }
  };
  return html`
    <div class="login">
      <div class="logo-mark big">GYM</div>
      <p class="login-tag">Train. Log. Beat last time.</p>
      <form onSubmit=${submit} class="login-form">
        <label class="field"><span>Email</span><input type="email" autocomplete="email" required value=${email} onInput=${(e) => setEmail(e.target.value)} /></label>
        <label class="field"><span>Password</span><input type="password" autocomplete=${mode === 'signin' ? 'current-password' : 'new-password'} minlength="6" required value=${pw} onInput=${(e) => setPw(e.target.value)} /></label>
        ${err && html`<div class="error">${err}</div>`}
        <button class="btn wide primary" disabled=${busy}>${busy ? '…' : mode === 'signin' ? 'Sign in' : 'Create account'}</button>
      </form>
      <button class="link" onClick=${() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setErr(''); }}>
        ${mode === 'signin' ? 'First time? Create your account' : 'Already have an account? Sign in'}
      </button>
    </div>`;
}

// ================= Today =================
function TodayTab({ open }) {
  const sch = L.schedule();
  const today = sch.today;
  const plan = sch.plannedToday;
  const active = L.activeSession();
  const doneToday = sch.todaySessions.filter((s) => s.status === 'done');
  const [changing, setChanging] = useState(false);
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening';

  const start = (routineId) => {
    if (active) { open(active.id); return; }
    const s = L.startSession(routineId);
    open(s.id);
  };
  const nextTraining = () => {
    for (let i = 0; i < sch.cycle.length; i++) { const id = sch.cycle[(sch.todayIdx + i) % sch.cycle.length]; if (id !== 'rest') return id; }
    return null;
  };

  const rt = plan !== 'rest' ? L.routine(plan) : null;
  const color = L.routineColor(plan);
  const upcoming = Array.from({ length: 7 }, (_, i) => addDays(today, i + 1));
  const recent = L.doneSessions().slice(-4).reverse();

  return html`
    <div class="page">
      <header class="page-head">
        <div><div class="eyebrow">${niceDateLong(today)}</div><h1>${greet}</h1></div>
        <${SyncBadge} />
      </header>

      ${doneToday.length > 0 && !active
        ? html`<div class="hero done" style=${{ '--rt': L.routineColor(doneToday[0].routineId) }}>
            <div class="hero-label">Today · done <${Icon} name="check" size=${16} stroke=${3} /></div>
            <div class="hero-title">${doneToday.map((s) => L.routineName(s.routineId)).join(' + ')}</div>
            ${doneToday.map((s) => { const st = L.sessionStats(s); return html`
              <button class="hero-stat-row" onClick=${() => open(s.id)}>${st.exercises} exercises · ${st.sets} sets · ${st.volume.toLocaleString()} kg <${Icon} name="right" size=${16} /></button>`; })}
            <p class="hero-note">Nice work. Up next: <b>${L.routineName(sch.planFor(addDays(today, 1)))}</b> tomorrow.</p>
          </div>`
        : plan === 'rest'
        ? html`<div class="hero rest">
            <div class="hero-label">Today</div>
            <div class="hero-title">Rest day</div>
            <p class="hero-note">Recover, eat, sleep. Tomorrow: <b>${L.routineName(sch.planFor(addDays(today, 1)))}</b>.</p>
            <div class="hero-actions">
              ${active
                ? html`<button class="btn primary" onClick=${() => open(active.id)}>Resume workout</button>`
                : html`<button class="btn outline" onClick=${() => nextTraining() && start(nextTraining())}>Train anyway (${L.routineName(nextTraining())})</button>`}
            </div>
          </div>`
        : html`<div class="hero" style=${{ '--rt': color }}>
            <div class="hero-label">${sch.skippedToday ? `Skipped · tomorrow: ${L.routineName(sch.planFor(addDays(today, 1)))}` : 'Today'}</div>
            <div class="hero-title">${rt?.name || 'Workout'}</div>
            ${rt?.free
              ? html`<p class="hero-note">Free session: pick your exercises as you go.</p>`
              : html`<ul class="plan-list">
                  ${(rt?.exerciseIds || []).map(L.exercise).filter((e) => e && !e.archived).map((ex) => { const c = L.currentNumbers(ex); return html`
                    <li key=${ex.id}><span>${ex.name}</span><span class="pl-num">${fmtW(c.w)}<small>kg</small> × ${ex.unilateral ? `${c.rL ?? c.r}/${c.rR ?? c.r}` : c.r}</span></li>`; })}
                </ul>`}
            <div class="hero-actions">
              <button class="btn primary big" onClick=${() => start(plan)}>
                <${Icon} name="bolt" /> ${active ? 'Resume workout' : 'Start workout'}
              </button>
              ${!active && html`<button class="btn ghost" onClick=${() => { sch.skippedToday ? L.unskipToday() : L.skipToday(); }}>
                <${Icon} name="skip" size=${18} /> ${sch.skippedToday ? 'Undo skip' : 'Skip'}</button>`}
            </div>
            ${!active && !sch.skippedToday && html`<button class="link small swap-day" onClick=${async () => {
                const rid = await pickRoutine(`Do instead of ${L.routineName(plan)}`, plan); if (!rid) return;
                const s = L.startSession(rid, today, plan); open(s.id);
                toast(`${L.routineName(rid)} today, counted as ${L.routineName(plan)}. Schedule stays the same.`, 'good');
              }}><${Icon} name="swap" size=${16} /> Do a different workout today</button>`}
          </div>`}

      <button class="link small" onClick=${() => setChanging(!changing)}>${changing ? 'Cancel' : 'Not right? Change today’s workout'}</button>
      ${changing && html`
        <div class="change-box">
          <p class="hint">Pick what you’re on today. The rest of your loop follows on from it.</p>
          <div class="chips-wrap">
            ${sch.cycle.map((id, i) => html`<button class=${'chip' + (i === sch.todayIdx ? ' strong' : '')} onClick=${() => { L.setTodayTo(i); setChanging(false); toast('Schedule updated'); }}>
              ${L.routineName(id)}${sch.cycle.filter((x) => x === id).length > 1 ? ` (${i + 1})` : ''}</button>`)}
          </div>
        </div>`}

      <div class="section-label">Coming up</div>
      <div class="week-strip">
        ${upcoming.map((d) => { const p = sch.planFor(d); return html`
          <div class=${'ws-day' + (p === 'rest' ? ' rest' : '')} style=${{ '--rt': L.routineColor(p) }}>
            <span class="ws-dow">${dayShort(d)}</span>
            <span class="ws-name">${p === 'rest' ? 'Rest' : L.routineName(p)}</span>
          </div>`; })}
      </div>

      <${HealthCards} />

      ${recent.length > 0 && html`
        <div class="section-label">Recent</div>
        <div class="list">
          ${recent.map((s) => { const st = L.sessionStats(s); return html`
            <button class="row" key=${s.id} onClick=${() => open(s.id)}>
              <span class="dot" style=${{ background: L.routineColor(s.routineId) }}></span>
              <span class="row-main"><b>${L.routineName(s.routineId)}</b><small>${relDay(s.date)} · ${st.sets} set${st.sets === 1 ? '' : 's'} · ${st.volume.toLocaleString()} kg</small></span>
              <${Icon} name="right" size=${18} />
            </button>`; })}
        </div>`}
    </div>`;
}

function SyncBadge() {
  const st = store.status;
  const pend = store.pendingCount();
  let cls = 'ok', text = 'Synced';
  if (store.DEMO) { cls = 'warn'; text = 'Demo'; }
  else if (st.syncing) { cls = 'busy'; text = 'Syncing'; }
  else if (st.error) { cls = 'warn'; text = st.online ? 'Sync issue' : 'Offline'; }
  else if (pend) { cls = 'busy'; text = 'Saving'; }
  return html`<span class=${'sync ' + cls} title=${st.error || ''}><${Icon} name="cloud" size=${14} /> ${text}</span>`;
}

// ================= Calendar =================
function CalendarTab({ open }) {
  const sch = L.schedule();
  const t = parseDate(sch.today);
  const [ym, setYm] = useState({ y: t.getFullYear(), m: t.getMonth() });
  const [sel, setSel] = useState(sch.today);
  const first = new Date(ym.y, ym.m, 1);
  const startPad = (first.getDay() + 6) % 7; // Monday first
  const daysIn = new Date(ym.y, ym.m + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < startPad; i++) cells.push(null);
  for (let d = 1; d <= daysIn; d++) cells.push(dateStr(new Date(ym.y, ym.m, d)));
  const shift = (n) => { const d = new Date(ym.y, ym.m + n, 1); setYm({ y: d.getFullYear(), m: d.getMonth() }); };

  const info = (d) => {
    const done = (sch.byDate[d] || []).filter((s) => s.status !== 'deleted');
    if (d < sch.today) return { kind: done.length ? 'done' : 'none', id: done[0]?.routineId, sessions: done };
    if (d === sch.today && done.length) return { kind: 'done', id: done[0].routineId, sessions: done };
    return { kind: 'plan', id: sch.planFor(d), sessions: done };
  };
  // past sessions logged before the schedule anchor are not in byDate; include them
  const allByDate = {};
  L.sessions().forEach((s) => (allByDate[s.date] ||= []).push(s));
  const getInfo = (d) => {
    const i = info(d);
    if (d < sch.today && allByDate[d]) return { kind: 'done', id: allByDate[d][0].routineId, sessions: allByDate[d] };
    return i;
  };

  const selInfo = getInfo(sel);

  return html`
    <div class="page">
      <header class="page-head"><h1>Calendar</h1></header>
      <div class="cal-nav">
        <button class="icon-btn" onClick=${() => shift(-1)} aria-label="Previous month"><${Icon} name="left" /></button>
        <div class="cal-month">${MONTHS_LONG[ym.m]} ${ym.y}</div>
        <button class="icon-btn" onClick=${() => shift(1)} aria-label="Next month"><${Icon} name="right" /></button>
      </div>
      <div class="cal-grid">
        ${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => html`<div class="cal-dow">${d}</div>`)}
        ${cells.map((d) => {
          if (!d) return html`<div></div>`;
          const i = getInfo(d);
          const isRest = i.id === 'rest';
          return html`
            <button class=${['cal-day', i.kind, isRest ? 'rest' : '', d === sch.today ? 'today' : '', d === sel ? 'sel' : ''].join(' ')}
              style=${{ '--rt': i.id ? L.routineColor(i.id) : 'transparent' }} onClick=${() => setSel(d)}>
              <span class="cd-n">${parseDate(d).getDate()}</span>
              ${i.id && i.kind !== 'none' && html`<span class="cd-tag">${isRest ? '·' : L.routineName(i.id)}</span>`}
              ${i.kind === 'done' && html`<span class="cd-check"><${Icon} name="check" size=${10} stroke=${4} /></span>`}
            </button>`;
        })}
      </div>
      <div class="cal-legend"><span><i class="lg done"></i> Done</span><span><i class="lg plan"></i> Planned</span></div>

      <div class="section-label">${relDay(sel) === niceDate(sel) ? niceDateLong(sel) : `${relDay(sel)} · ${niceDateLong(sel)}`}</div>
      ${selInfo.sessions.length
        ? html`<div class="list">${selInfo.sessions.map((s) => { const st = L.sessionStats(s); return html`
            <button class="row" key=${s.id} onClick=${() => open(s.id)}>
              <span class="dot" style=${{ background: L.routineColor(s.routineId) }}></span>
              <span class="row-main"><b>${L.routineName(s.routineId)}${s.status === 'active' ? ' (in progress)' : ''}</b>
                <small>${st.exercises} exercises · ${st.sets} sets · ${st.volume.toLocaleString()} kg${s.notes ? ' · 📝' : ''}</small></span>
              <${Icon} name="right" size=${18} />
            </button>`; })}</div>`
        : selInfo.kind === 'plan'
        ? html`<${PlannedDay} id=${selInfo.id} />`
        : html`<p class="hint">Nothing logged.</p>`}
      ${sel < sch.today && html`<button class="btn wide outline" onClick=${async () => {
          const rid = await pickRoutine(); if (!rid) return;
          const s = L.startSession(rid, sel); store.put('session', { ...s, status: 'done', finishedAt: s.startedAt });
          open(s.id);
        }}><${Icon} name="plus" /> Log a past workout on this day</button>`}
    </div>`;
}

function PlannedDay({ id }) {
  if (id === 'rest') return html`<p class="hint">Rest day.</p>`;
  const rt = L.routine(id);
  if (!rt) return null;
  if (rt.free) return html`<p class="hint"><b style=${{ color: rt.color }}>${rt.name}</b> — free session, pick exercises on the day.</p>`;
  return html`<div class="list">${rt.exerciseIds.map(L.exercise).filter((e) => e && !e.archived).map((ex) => { const c = L.currentNumbers(ex); return html`
    <div class="row static" key=${ex.id}><span class="row-main"><b>${ex.name}</b>
      <small>${fmtW(c.w)}kg × ${ex.unilateral ? `${c.rL ?? c.r}L/${c.rR ?? c.r}R` : c.r} · ${ex.repMin === ex.repMax ? ex.repMax : `${ex.repMin}–${ex.repMax}`} reps</small></span></div>`; })}</div>`;
}

// simple routine chooser using the dialog host
async function pickRoutine(title = 'Which workout?', excludeId = null) {
  const rts = L.routines().filter((r) => r.id !== excludeId);
  return new Promise((resolve) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const close = (v) => { render(null, host); host.remove(); resolve(v); };
    render(html`
      <div class="dialog-backdrop" onClick=${() => close(null)}>
        <div class="dialog" onClick=${(e) => e.stopPropagation()}>
          <h3>${title}</h3>
          <div class="chips-wrap">${rts.map((r) => html`<button class="chip big" style=${{ borderColor: r.color }} onClick=${() => close(r.id)}>${r.name}</button>`)}</div>
          <div class="dialog-actions"><button class="btn ghost" onClick=${() => close(null)}>Cancel</button></div>
        </div>
      </div>`, host);
  });
}

// ================= Settings =================
function SettingsTab() {
  const s = store.settings();
  const u = store.getUser();
  const st = store.status;
  const exportIt = () => {
    const blob = new Blob([JSON.stringify(store.exportBackup(), null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `gym-backup-${todayStr()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const importIt = (e) => {
    const file = e.target.files[0]; if (!file) return;
    file.text().then(async (t) => {
      const ok = await confirmDialog({ title: 'Restore backup?', message: 'Records in the backup will be added back / overwrite matching ones.', ok: 'Restore' });
      if (!ok) return;
      try { const n = store.importBackup(JSON.parse(t)); toast(`Restored ${n} items`, 'good'); } catch (x) { toast(x.message, 'bad'); }
    });
    e.target.value = '';
  };
  return html`
    <div class="page">
      <header class="page-head"><h1>Settings</h1></header>

      <div class="group-label">Rest timer</div>
      <div class="chips-wrap">
        ${[60, 90, 120, 150, 180, 240, 300].map((sec) => html`
          <button class=${'chip' + (s.restSeconds === sec ? ' strong' : '')} onClick=${() => store.saveSettings({ restSeconds: sec })}>${sec % 60 ? `${Math.floor(sec / 60)}:30` : `${sec / 60} min`}</button>`)}
      </div>

      <${HealthSettings} />

      <div class="group-label">Your data</div>
      <div class="card-plain">
        <p><b>Where it's stored:</b> on this device (so it works with no signal) and in your Supabase database online, which keeps your phone and laptop in sync.</p>
        <p class="sync-line">${store.DEMO ? 'Demo mode — this device only.' : st.error ? `⚠️ ${st.error}` : st.lastSync ? `✓ Last synced ${st.lastSync.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Not synced yet'}</p>
        <div class="btn-row">
          <button class="btn outline" onClick=${() => store.sync().then(() => toast(store.status.error ? store.status.error : 'Synced', store.status.error ? 'bad' : 'good'))}>Sync now</button>
          <button class="btn outline" onClick=${exportIt}>Export backup</button>
          <label class="btn outline">Restore<input type="file" accept="application/json,.json" hidden onChange=${importIt} /></label>
        </div>
      </div>

      <div class="group-label">Account</div>
      <div class="card-plain">
        <p>Signed in as <b>${u?.email}</b></p>
        ${!store.DEMO && html`<button class="btn outline" onClick=${async () => { if (await confirmDialog({ title: 'Sign out?', message: 'Your data stays safe online. Sign back in any time.', ok: 'Sign out' })) store.signOut(); }}>Sign out</button>`}
      </div>

      <p class="hint center">Gym Dashboard · v4</p>
    </div>`;
}

render(html`<${App} />`, document.getElementById('root'));

if ('serviceWorker' in navigator && !store.DEMO && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
