// Stage 2: progress graphs, personal bests, weekly volume, bodyweight.
import { html, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import * as store from './store.js';
import * as L from './logic.js';
import { MUSCLES, normMuscle } from './seed.js';
import { Icon, Sheet, confirmDialog, toast } from './ui.js';
import { ExerciseEditor } from './library.js';
import { todayStr, addDays, parseDate, dateStr, niceDate, relDay, fmtW, fmtSet, num, setReps, e1rm, daysBetween } from './util.js';

const C1 = '#ff5a1f'; // main series
const C2 = '#4f9dde'; // comparison series (validated pair on the dark surface)
const GRID = '#232327', TICK = '#8b8b93';
export const PB_MIN_REPS = 5;

// ---------- per-session numbers for one exercise ----------
const repsTotal = (s, uni) => (uni ? (num(s.rL) || 0) + (num(s.rR) || 0) : num(s.r) || 0);

export function exerciseHistory(ex) {
  const out = [];
  let best = baselinePB(ex);
  for (const ses of L.doneSessions()) {
    const e = ses.entries?.find((x) => x.exerciseId === ex.id);
    const sets = (e?.sets || []).filter((s) => s.done && num(s.w) != null);
    if (!sets.length) continue;
    const top = Math.max(...sets.map((s) => num(s.w) || 0));
    const atTop = sets.filter((s) => (num(s.w) || 0) === top);
    const reps = Math.max(...atTop.map((s) => setReps(s, ex.unilateral)));
    const est = Math.max(...sets.map((s) => e1rm(num(s.w) || 0, setReps(s, ex.unilateral))));
    const vol = sets.reduce((a, s) => a + (num(s.w) || 0) * repsTotal(s, ex.unilateral), 0);
    const pbW = Math.max(0, ...sets.filter((s) => setReps(s, ex.unilateral) >= PB_MIN_REPS).map((s) => num(s.w) || 0));
    const isPB = pbW > 0 && pbW > best;
    if (isPB) best = pbW;
    out.push({ date: ses.date, sessionId: ses.id, sets, top, reps, e1rm: Math.round(est * 10) / 10, volume: Math.round(vol), isPB, pbW });
  }
  return out;
}

// Your starting numbers count as the first PB to beat.
function baselinePB(ex) {
  const r = ex.unilateral ? Math.min(ex.startL ?? ex.startReps ?? 0, ex.startR ?? ex.startReps ?? 0) : ex.startReps ?? 0;
  return r >= PB_MIN_REPS ? num(ex.startWeight) || 0 : 0;
}

// Heaviest weight lifted for 5+ reps, not counting one session.
export function bestPB(ex, excludeSessionId) {
  let best = baselinePB(ex);
  for (const ses of L.doneSessions()) {
    if (ses.id === excludeSessionId) continue;
    const e = ses.entries?.find((x) => x.exerciseId === ex.id);
    for (const s of e?.sets || []) if (s.done && setReps(s, ex.unilateral) >= PB_MIN_REPS) best = Math.max(best, num(s.w) || 0);
  }
  return best;
}

export function currentPB(ex) {
  const h = exerciseHistory(ex);
  for (let i = h.length - 1; i >= 0; i--) if (h[i].isPB) {
    const s = h[i].sets.filter((x) => (num(x.w) || 0) === h[i].pbW && setReps(x, ex.unilateral) >= PB_MIN_REPS)
      .sort((a, b) => setReps(b, ex.unilateral) - setReps(a, ex.unilateral))[0];
    return { w: h[i].pbW, set: s, date: h[i].date };
  }
  const base = baselinePB(ex);
  return base ? { w: base, set: null, date: null } : null;
}

// ---------- line chart (Chart.js) ----------
function LineChart({ labels, series, yLabel, height = 220, pbIdx = [] }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!window.Chart || !ref.current) return;
    const ch = new window.Chart(ref.current, {
      type: 'line',
      data: {
        labels,
        datasets: series.map((s, i) => ({
          label: s.label,
          data: s.data,
          borderColor: s.color,
          backgroundColor: s.color,
          borderWidth: s.points ? 0 : 2,
          showLine: !s.points,
          tension: 0.25,
          spanGaps: true,
          pointRadius: s.points ? 3.5 : (ctx) => (pbIdx.includes(ctx.dataIndex) ? 8 : s.data.length > 24 ? 0 : 4),
          pointHoverRadius: 7,
          pointHitRadius: 14,
          pointBackgroundColor: s.points ? s.color : (ctx) => (pbIdx.includes(ctx.dataIndex) ? '#ffc53d' : s.color),
          pointBorderColor: '#141416',
          pointBorderWidth: 2,
          pointStyle: (ctx) => (!s.points && pbIdx.includes(ctx.dataIndex) ? 'rectRot' : 'circle'),
          order: s.points ? 2 : 1,
        })),
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: 250 },
        interaction: { mode: 'index', intersect: false },
        layout: { padding: { top: 8, right: 6 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#26262a', borderColor: '#3a3a40', borderWidth: 1, padding: 10, displayColors: true, boxWidth: 10, boxHeight: 2,
            titleColor: '#8b8b93', bodyColor: '#f4f4f5', bodyFont: { weight: '600', size: 14 },
            callbacks: { label: (c) => ` ${c.parsed.y == null ? '–' : fmtW(c.parsed.y)}${yLabel ? ' ' + yLabel : ''}  ${c.dataset.label || ''}${!series[c.datasetIndex].points && pbIdx.includes(c.dataIndex) ? '  🏆 PB' : ''}` },
          },
        },
        scales: {
          x: { grid: { display: false }, border: { color: GRID }, ticks: { color: TICK, maxRotation: 0, autoSkip: true, maxTicksLimit: 5, font: { size: 11 } } },
          y: { grid: { color: GRID }, border: { display: false }, ticks: { color: TICK, maxTicksLimit: 5, font: { size: 11 }, callback: (v) => fmtW(v) }, grace: '8%' },
        },
      },
    });
    return () => ch.destroy();
  }, [JSON.stringify(labels), JSON.stringify(series.map((s) => s.data)), JSON.stringify(pbIdx)]);
  return html`<div class="chart-box" style=${{ height: height + 'px' }}><canvas ref=${ref}></canvas></div>`;
}

const RANGES = [['1M', 31], ['3M', 92], ['1Y', 366], ['All', 99999]];
function RangePicker({ value, onChange }) {
  return html`<div class="seg mini">${RANGES.map(([k]) => html`<button class=${value === k ? 'on' : ''} onClick=${() => onChange(k)}>${k}</button>`)}</div>`;
}
const inRange = (date, k) => daysBetween(date, todayStr()) <= (RANGES.find((r) => r[0] === k)?.[1] ?? 99999);

// ---------- exercise progress sheet ----------
const METRICS = [
  ['top', 'Top weight', 'kg', 'Heaviest weight you lifted that session'],
  ['reps', 'Reps', 'reps', 'Most reps at your top weight that session'],
  ['e1rm', 'Est. 1RM', 'kg', 'Estimated one-rep max: the most you could lift once (from weight × reps)'],
  ['volume', 'Volume', 'kg', 'Weight × reps, added up over all your sets'],
];

export function ExerciseProgress({ id, onClose }) {
  const ex = L.exercise(id);
  const [metric, setMetric] = useState('top');
  const [range, setRange] = useState('3M');
  const [editing, setEditing] = useState(false);
  if (!ex) return null;
  const hist = exerciseHistory(ex);
  const shown = hist.filter((h) => inRange(h.date, range));
  const m = METRICS.find((x) => x[0] === metric);
  const pb = currentPB(ex);
  const bestE = hist.length ? Math.max(...hist.map((h) => h.e1rm)) : 0;
  const first = shown[0], last = shown[shown.length - 1];
  const change = first && last && shown.length > 1 ? last[metric] - first[metric] : null;
  const pbIdx = shown.map((h, i) => (h.isPB ? i : -1)).filter((i) => i >= 0);

  return html`
    <${Sheet} title=${ex.name} onClose=${onClose} cls="over" after=${editing && html`<${ExerciseEditor} cls="over" id=${ex.id} onClose=${() => setEditing(false)} />`} right=${html`<button class="icon-btn" onClick=${() => setEditing(true)} aria-label="Edit exercise"><${Icon} name="edit" /></button>`}>
      <div class="tiles">
        <div class="tile gold"><span>PB (${PB_MIN_REPS}+ reps)</span><b>${pb ? fmtW(pb.w) : '–'}<small>kg</small></b>
          <em>${pb?.set ? `× ${ex.unilateral ? `${pb.set.rL}L/${pb.set.rR}R` : pb.set.r} · ${niceDate(pb.date)}` : pb ? 'starting point' : 'not set yet'}</em></div>
        <div class="tile"><span>Best est. 1RM</span><b>${bestE ? fmtW(Math.round(bestE)) : '–'}<small>kg</small></b><em>${hist.length} session${hist.length === 1 ? '' : 's'} logged</em></div>
      </div>

      ${(() => { const st = L.stallInfo(ex); return st && html`
        <div class="stall-card">
          <div class="stall-head">⚠ Stalled for ${st.weeks} weeks</div>
          <p>No new best since ${niceDate(st.since)} (${fmtW(st.bestW)} kg × ${st.bestR}). Try one:</p>
          <ol>${L.stallTips(ex, st).map((t) => html`<li>${t}</li>`)}</ol>
        </div>`; })()}
      <div class="seg metric">${METRICS.map(([k, label]) => html`<button class=${metric === k ? 'on' : ''} onClick=${() => setMetric(k)}>${label}</button>`)}</div>
      <div class="chart-card">
        <div class="chart-head">
          <div><div class="chart-title">${m[1]}</div><div class="chart-sub">${m[3]}</div></div>
          <${RangePicker} value=${range} onChange=${setRange} />
        </div>
        ${shown.length === 0
          ? html`<div class="chart-empty">${hist.length ? 'No sessions in this time range.' : 'Log this exercise and your progress graph appears here.'}</div>`
          : html`<${LineChart} labels=${shown.map((h) => niceDate(h.date))} series=${[{ label: m[1], data: shown.map((h) => h[metric]), color: C1 }]} yLabel=${m[2]} pbIdx=${pbIdx} />`}
        ${change != null && html`<div class=${'chart-foot ' + (change > 0 ? 'up' : change < 0 ? 'down' : '')}>
          ${change > 0 ? '▲' : change < 0 ? '▼' : '■'} ${change > 0 ? '+' : ''}${fmtW(Math.round(change * 10) / 10)} ${m[2]} over this period</div>`}
        ${pbIdx.length > 0 && html`<div class="chart-key"><span class="star">◆</span> Gold diamond = new PB that session</div>`}
      </div>

      <div class="group-label">History</div>
      ${hist.length === 0 && html`<p class="hint">Nothing logged yet.</p>`}
      <div class="list">
        ${[...hist].reverse().map((h) => html`
          <div class="row static hist" key=${h.sessionId}>
            <span class="row-main"><b>${relDay(h.date)}${h.isPB ? html` <span class="pb-badge">🏆 PB</span>` : ''}</b>
              <small>${h.sets.map((s) => fmtSet(s, ex.unilateral)).join('  ·  ')}</small></span>
            <span class="hist-e1">${fmtW(Math.round(h.e1rm))}<small>e1RM</small></span>
          </div>`)}
      </div>
    <//>`;
}

// ---------- weekly volume ----------
const weekStart = (d) => { const x = parseDate(d); const dow = (x.getDay() + 6) % 7; x.setDate(x.getDate() - dow); return dateStr(x); };

function weekVolume(start) {
  const end = addDays(start, 7);
  const sets = {}, out = { sets: 0, kg: 0, sessions: 0, byMuscle: sets };
  for (const ses of L.doneSessions()) {
    if (ses.date < start || ses.date >= end) continue;
    out.sessions++;
    for (const e of ses.entries || []) {
      const ex = L.exercise(e.exerciseId); if (!ex) continue;
      for (const s of e.sets || []) {
        if (!s.done) continue;
        const m = normMuscle(ex.muscle);
        sets[m] = (sets[m] || 0) + 1;
        out.sets++;
        out.kg += (num(s.w) || 0) * repsTotal(s, ex.unilateral);
      }
    }
  }
  out.kg = Math.round(out.kg);
  return out;
}

function WeeklyVolume() {
  const [offset, setOffset] = useState(0);
  const thisStart = addDays(weekStart(todayStr()), -7 * offset);
  const cur = weekVolume(thisStart);
  const prev = weekVolume(addDays(thisStart, -7));
  const muscles = MUSCLES.filter((m) => cur.byMuscle[m] || prev.byMuscle[m]);
  const max = Math.max(1, ...muscles.map((m) => Math.max(cur.byMuscle[m] || 0, prev.byMuscle[m] || 0)));
  const label = offset === 0 ? 'This week' : offset === 1 ? 'Last week' : `Week of ${niceDate(thisStart)}`;
  const diff = (a, b) => (b ? Math.round(((a - b) / b) * 100) : null);
  const dk = diff(cur.kg, prev.kg);
  return html`
    <div class="chart-card">
      <div class="chart-head">
        <div><div class="chart-title">Weekly volume</div><div class="chart-sub">${label} · ${niceDate(thisStart)}–${niceDate(addDays(thisStart, 6))}</div></div>
        <div class="row-btns">
          <button class="icon-btn sm" onClick=${() => setOffset(offset + 1)} aria-label="Previous week"><${Icon} name="left" size=${18} /></button>
          <button class="icon-btn sm" disabled=${offset === 0} onClick=${() => setOffset(Math.max(0, offset - 1))} aria-label="Next week"><${Icon} name="right" size=${18} /></button>
        </div>
      </div>
      <div class="tiles three">
        <div class="tile"><span>Workouts</span><b>${cur.sessions}</b></div>
        <div class="tile"><span>Sets</span><b>${cur.sets}</b><em>${prev.sets ? `${cur.sets - prev.sets >= 0 ? '+' : ''}${cur.sets - prev.sets} vs week before` : ''}</em></div>
        <div class="tile"><span>Moved</span><b>${(cur.kg / 1000).toFixed(1)}<small>t</small></b><em>${dk != null ? `${dk >= 0 ? '+' : ''}${dk}%` : ''}</em></div>
      </div>
      ${muscles.length === 0
        ? html`<div class="chart-empty">No sets logged this week yet.</div>`
        : html`
          <div class="legend"><span><i style=${{ background: C1 }}></i>${label}</span><span><i style=${{ background: C2 }}></i>Week before</span></div>
          <div class="vbars">
            ${muscles.map((m) => { const a = cur.byMuscle[m] || 0, b = prev.byMuscle[m] || 0; return html`
              <div class="vb-row" title=${`${m}: ${a} sets (week before: ${b})`}>
                <span class="vb-name">${m}</span>
                <div class="vb-track">
                  <div class="vb-bar" style=${{ width: `${(a / max) * 100}%`, background: C1 }}></div>
                  <div class="vb-bar thin" style=${{ width: `${(b / max) * 100}%`, background: C2 }}></div>
                </div>
                <span class="vb-val">${a}<small> sets</small></span>
              </div>`; })}
          </div>
          <p class="hint small">Counts your working sets (ticked ✓) for each muscle group. Change an exercise's group in Library.</p>`}
    </div>`;
}

// ---------- bodyweight ----------
function Bodyweight() {
  const entries = store.all('bodyweight').sort((a, b) => (a.date < b.date ? -1 : 1));
  const [val, setVal] = useState('');
  const [date, setDate] = useState(todayStr());
  const [range, setRange] = useState('3M');
  const [showAll, setShowAll] = useState(false);
  const save = () => {
    const kg = num(String(val).replace(',', '.'));
    if (!kg || kg < 20 || kg > 400) { toast('Enter your weight in kg', 'bad'); return; }
    store.put('bodyweight', { id: `bw_${date}`, date, kg });
    setVal(''); toast(`Logged ${fmtW(kg)} kg`, 'good');
  };
  // 7-day rolling average (by calendar days)
  const avg = entries.map((e) => {
    const win = entries.filter((x) => x.date <= e.date && daysBetween(x.date, e.date) < 7);
    return Math.round((win.reduce((a, x) => a + x.kg, 0) / win.length) * 10) / 10;
  });
  const idx = entries.map((e, i) => i).filter((i) => inRange(entries[i].date, range));
  const latest = entries[entries.length - 1];
  const latestAvg = avg[avg.length - 1];
  // compare against the average a week ago
  const weekAgoI = entries.findLastIndex?.((e) => daysBetween(e.date, latest?.date || todayStr()) >= 7) ?? -1;
  const delta = latest && weekAgoI >= 0 ? Math.round((latestAvg - avg[weekAgoI]) * 10) / 10 : null;
  // weekly rate of change of the 7-day average, scaled to exactly 7 days
  const rate = latest && weekAgoI >= 0 ? (latestAvg - avg[weekAgoI]) / daysBetween(entries[weekAgoI].date, latest.date) * 7 : null;

  return html`
    <div class="chart-card">
      <div class="chart-head">
        <div><div class="chart-title">Bodyweight</div><div class="chart-sub">Daily weigh-ins jump around. The 7-day average is the trend that matters.</div></div>
      </div>
      <div class="tiles">
        <div class="tile"><span>Latest</span><b>${latest ? fmtW(latest.kg) : '–'}<small>kg</small></b><em>${latest ? relDay(latest.date) : 'log your first weigh-in'}</em></div>
        <div class="tile"><span>7-day average</span><b>${latestAvg ? fmtW(latestAvg) : '–'}<small>kg</small></b>
          <em>${delta != null ? `${delta > 0 ? '▲ +' : delta < 0 ? '▼ ' : ''}${fmtW(delta)} kg vs last week` : ''}</em></div>
      </div>
      <${BodyGoal} latestAvg=${latestAvg} rate=${rate} />
      <div class="bw-log">
        <input class="num big" inputmode="decimal" placeholder=${latest ? fmtW(latest.kg) : 'kg'} value=${val} onInput=${(e) => setVal(e.target.value)} onKeyDown=${(e) => e.key === 'Enter' && save()} aria-label="Bodyweight in kg" />
        <input class="date-in" type="date" value=${date} max=${todayStr()} onChange=${(e) => setDate(e.target.value || todayStr())} aria-label="Date" />
        <button class="btn primary" onClick=${save}>Log</button>
      </div>
      ${entries.length > 1 && html`
        <div class="chart-head tight">
          <div class="legend"><span><i class="ln" style=${{ background: C1 }}></i>7-day avg</span><span><i class="dt" style=${{ background: C2 }}></i>Weigh-in</span></div>
          <${RangePicker} value=${range} onChange=${setRange} />
        </div>
        <${LineChart} labels=${idx.map((i) => niceDate(entries[i].date))} yLabel="kg" height=${200}
          series=${[{ label: '7-day avg', data: idx.map((i) => avg[i]), color: C1 }, { label: 'weigh-in', data: idx.map((i) => entries[i].kg), color: C2, points: true }]} />`}
      ${entries.length > 0 && html`
        <div class="list inset">
          ${[...entries].reverse().slice(0, showAll ? 999 : 4).map((e) => html`
            <div class="row static" key=${e.id}>
              <span class="row-main"><b>${fmtW(e.kg)} kg</b><small>${relDay(e.date)}</small></span>
              <button class="icon-btn sm" aria-label="Delete" onClick=${async () => { if (await confirmDialog({ title: 'Delete weigh-in?', message: `${fmtW(e.kg)} kg on ${niceDate(e.date)}`, ok: 'Delete', danger: true })) store.remove(e.id); }}><${Icon} name="trash" size=${16} /></button>
            </div>`)}
        </div>
        ${entries.length > 4 && html`<button class="link small" onClick=${() => setShowAll(!showAll)}>${showAll ? 'Show less' : `Show all ${entries.length}`}</button>`}`}
    </div>`;
}

// ---------- Progress tab ----------
export function ProgressTab({ openExercise }) {
  const [q, setQ] = useState('');
  const exs = L.exercises();
  // recent PBs
  const pbs = [];
  for (const ex of exs) for (const h of exerciseHistory(ex)) if (h.isPB) pbs.push({ ex, h });
  pbs.sort((a, b) => (a.h.date < b.h.date ? 1 : -1));
  const recentPBs = pbs.slice(0, 5);
  const list = exs.filter((e) => e.name.toLowerCase().includes(q.toLowerCase()));
  return html`
    <div class="page">
      <header class="page-head"><h1>Progress</h1></header>
      <${WeeklyVolume} />
      <${Bodyweight} />

      ${(() => { const stalled = L.stalledExercises(); return stalled.length > 0 && html`
        <div class="section-label">Needs a change ⚠</div>
        <div class="list">${stalled.map(({ ex, info }) => html`
          <button class="row" key=${ex.id} onClick=${() => openExercise(ex.id)}>
            <span class="pb-dot stall-dot">⚠</span>
            <span class="row-main"><b>${ex.name}</b><small>No progress for ${info.weeks} weeks · try ${fmtW(info.drop)} kg and build back</small></span>
            <${Icon} name="right" size=${18} />
          </button>`)}</div>`; })()}

      <div class="section-label">Recent PBs 🏆</div>
      ${recentPBs.length === 0
        ? html`<p class="hint">Beat your heaviest weight for ${PB_MIN_REPS}+ reps on any exercise and it shows up here.</p>`
        : html`<div class="list">${recentPBs.map(({ ex, h }) => html`
            <button class="row" key=${ex.id + h.date} onClick=${() => openExercise(ex.id)}>
              <span class="pb-dot">★</span>
              <span class="row-main"><b>${ex.name}</b><small>${fmtW(h.pbW)} kg for ${PB_MIN_REPS}+ reps · ${relDay(h.date)}</small></span>
              <${Icon} name="right" size=${18} />
            </button>`)}</div>`}

      <div class="section-label">Exercises</div>
      <div class="search"><${Icon} name="search" size=${18} /><input placeholder="Search exercises" value=${q} onInput=${(e) => setQ(e.target.value)} /></div>
      <div class="list" style=${{ marginTop: '10px' }}>
        ${list.map((ex) => { const h = exerciseHistory(ex); const last = h[h.length - 1], prev = h[h.length - 2];
          const trend = last && prev ? Math.sign(last.e1rm - prev.e1rm) : 0;
          return html`
          <button class="row" key=${ex.id} onClick=${() => openExercise(ex.id)}>
            <span class="row-main"><b>${ex.name}</b><small>${last ? `${fmtW(last.top)}kg × ${last.reps} · ${relDay(last.date)}` : 'Not logged yet'}</small></span>
            ${trend !== 0 && html`<span class=${'trend ' + (trend > 0 ? 'up' : 'down')}>${trend > 0 ? '▲' : '▼'}</span>`}
            <${Icon} name="right" size=${18} />
          </button>`; })}
      </div>
    </div>`;
}

// ---------- Update 4: bulk / cut tracker ----------
const PACES = { bulk: [0.15, 0.25, 0.5], cut: [0.25, 0.5, 0.75, 1], maintain: [] };
const DEFAULT_PACE = { bulk: 0.25, cut: 0.5, maintain: 0 };

export function paceStatus(goal, rate, avgNow) {
  if (!goal || rate == null) return null;
  const r = Math.round(rate * 100) / 100;
  const toGo = goal.kg ? Math.round((goal.kg - avgNow) * 10) / 10 : null;
  if (goal.dir === 'maintain') {
    if (Math.abs(r) <= 0.2) return { cls: 'good', text: 'Holding steady ✓', tip: 'Weight is stable. Keep doing what you’re doing.' };
    return r > 0 ? { cls: 'warn', text: 'Creeping up', tip: 'Trim a little (about 200 kcal a day).' } : { cls: 'warn', text: 'Drifting down', tip: 'Add a little food (about 200 kcal a day).' };
  }
  const sign = goal.dir === 'bulk' ? 1 : -1;
  if (toGo != null && toGo * sign <= 0) return { cls: 'good', text: 'Goal reached 🎉', tip: 'Set a new goal or switch to maintain.' };
  const want = goal.rate || DEFAULT_PACE[goal.dir];
  const got = r * sign; // progress in the right direction, kg/week
  let res;
  if (got < want * 0.5) res = { cls: 'warn', text: 'Behind pace', tip: goal.dir === 'bulk' ? 'Eat a bit more (about +200 kcal a day).' : 'Trim a bit more (about −200 kcal a day) or add steps.' };
  else if (got > want * 1.6) res = { cls: 'warn', text: 'Too fast', tip: goal.dir === 'bulk' ? 'Ease off a little to keep fat gain down.' : 'Eat a little more to protect your muscle.' };
  else res = { cls: 'good', text: 'On pace ✓', tip: goal.dir === 'bulk' ? 'Nice steady gain.' : 'Nice steady loss.' };
  if (toGo != null && got > 0.05) res.eta = Math.ceil(Math.abs(toGo) / got);
  res.toGo = toGo;
  return res;
}

function BodyGoal({ latestAvg, rate }) {
  const goal = store.settings().bwGoal || null;
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState(null);
  const open = () => { setF({ dir: goal?.dir || 'bulk', kg: goal?.kg ?? '', rate: goal?.rate ?? DEFAULT_PACE[goal?.dir || 'bulk'] }); setEdit(true); };
  const save = () => {
    const kg = num(String(f.kg).replace(',', '.'));
    if (f.dir !== 'maintain' && (!kg || kg < 20 || kg > 400)) { toast('Enter a goal weight in kg', 'bad'); return; }
    store.saveSettings({ bwGoal: { dir: f.dir, kg: kg || null, rate: f.dir === 'maintain' ? 0 : f.rate, setOn: todayStr() } });
    setEdit(false); toast('Goal saved', 'good');
  };
  const clear = async () => {
    if (!(await confirmDialog({ title: 'Remove goal?', message: 'Your weigh-ins are kept.', ok: 'Remove', danger: true }))) return;
    const s = { ...store.settings() }; delete s.bwGoal; store.put('settings', s); setEdit(false);
  };

  if (edit) return html`
    <div class="goal-box">
      <div class="seg">${['bulk', 'cut', 'maintain'].map((d) => html`<button class=${f.dir === d ? 'on' : ''} onClick=${() => setF({ ...f, dir: d, rate: DEFAULT_PACE[d] })}>${d[0].toUpperCase() + d.slice(1)}</button>`)}</div>
      ${f.dir !== 'maintain' && html`
        <label class="field"><span>Goal weight (kg)</span><input inputmode="decimal" value=${f.kg} placeholder=${latestAvg ? fmtW(latestAvg) : 'kg'} onInput=${(e) => setF({ ...f, kg: e.target.value })} aria-label="Goal weight" /></label>
        <div class="field"><span>Target pace (kg per week)</span>
          <div class="chips-wrap">${PACES[f.dir].map((p) => html`<button class=${'chip' + (f.rate === p ? ' strong' : '')} onClick=${() => setF({ ...f, rate: p })}>${f.dir === 'bulk' ? '+' : '−'}${p}</button>`)}</div>
        </div>
        <p class="hint small">${f.dir === 'bulk' ? 'A lean bulk is usually +0.25 kg a week.' : 'A steady cut is usually −0.5 kg a week.'}</p>`}
      <div class="btn-row goal-actions">
        ${goal && html`<button class="btn ghost danger-text" onClick=${clear}>Remove</button>`}
        <button class="btn ghost" onClick=${() => setEdit(false)}>Cancel</button>
        <button class="btn primary" onClick=${save}>Save goal</button>
      </div>
    </div>`;

  if (!goal) return html`<button class="btn wide outline goal-set" onClick=${open}><${Icon} name="flame" size=${18} /> Set a bulk / cut goal</button>`;

  const st = paceStatus(goal, rate, latestAvg);
  const dirName = goal.dir === 'bulk' ? 'Bulking' : goal.dir === 'cut' ? 'Cutting' : 'Maintaining';
  return html`
    <button class=${'goal-box show ' + (st?.cls || '')} onClick=${open} aria-label="Edit goal">
      <div class="goal-top">
        <span class="goal-dir">${dirName}${goal.kg ? html` → <b>${fmtW(goal.kg)} kg</b>` : ''}</span>
        ${st && html`<span class=${'goal-status ' + st.cls}>${st.text}</span>`}
      </div>
      <div class="goal-nums">
        <span><b>${rate == null ? '–' : `${rate > 0 ? '+' : rate < 0 ? '−' : ''}${fmtW(Math.abs(Math.round(rate * 100) / 100))}`}</b> kg/week now</span>
        ${goal.dir !== 'maintain' && html`<span>target ${goal.dir === 'bulk' ? '+' : '−'}${fmtW(goal.rate)}</span>`}
        ${st?.toGo != null && goal.dir !== 'maintain' && st.text !== 'Goal reached 🎉' && html`<span>${fmtW(Math.abs(st.toGo))} kg to go${st.eta ? ` · ~${st.eta} wk` : ''}</span>`}
      </div>
      <div class="goal-tip">${rate == null ? 'Log weigh-ins for at least a week to see your rate.' : st?.tip}</div>
    </button>`;
}
