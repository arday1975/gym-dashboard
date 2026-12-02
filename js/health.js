// Stage 3: steps + nutrition (sent from Apple Health by an iPhone Shortcut).
import { html, useState } from '../vendor/preact-htm.js';
import * as store from './store.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { Icon, Sheet, confirmDialog, toast } from './ui.js';
import { todayStr, addDays, dayShort, relDay, niceDate, num } from './util.js';

const C1 = '#ff5a1f', C2 = '#4f9dde';
export const healthFor = (date) => store.get(`hl_${date}`);
const fmtInt = (n) => (n == null ? '–' : Math.round(n).toLocaleString());

const targets = () => {
  const s = store.settings();
  return { steps: s.stepGoal ?? 10000, kcal: s.kcalTarget ?? null, protein: s.proteinTarget ?? null, fat: s.fatTarget ?? null, carbs: s.carbsTarget ?? null };
};

// ---------- Today cards ----------
export function HealthCards() {
  const today = todayStr();
  const h = healthFor(today) || {};
  const t = targets();
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const week = days.map((d) => ({ d, h: healthFor(d) }));
  const anyData = store.all('health').length > 0;
  const [edit, setEdit] = useState(false);
  const stepsPct = Math.min(1, (h.steps || 0) / (t.steps || 10000));
  const R = 44, CIRC = 2 * Math.PI * R;
  const maxSteps = Math.max(t.steps, ...week.map((w) => w.h?.steps || 0));
  const logged = week.filter((w) => w.h?.steps != null);
  const avgSteps = logged.length ? logged.reduce((a, w) => a + w.h.steps, 0) / logged.length : null;
  const hitDays = week.filter((w) => (w.h?.steps || 0) >= t.steps).length;
  const nLogged = week.filter((w) => w.h?.kcal != null);
  const avg = (k) => { const l = week.filter((w) => w.h?.[k] != null); return l.length ? l.reduce((a, w) => a + w.h[k], 0) / l.length : null; };
  const synced = h.syncedAt ? new Date(h.syncedAt) : null;

  return html`
    <div class="section-label with-action">
      <span>Steps & food</span>
      <button class="link tiny" onClick=${() => setEdit(true)}>Edit today</button>
    </div>
    ${!anyData && html`<div class="card-plain muted connect-hint">
      <p>Connect Apple Health to see your steps and Cronometer food here automatically. Go to <b>Settings → Apple Health</b>.</p></div>`}

    <div class="health-card">
      <div class="steps-top">
        <svg class="ring" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r=${R} class="ring-bg" />
          <circle cx="50" cy="50" r=${R} class="ring-fg" style=${{ strokeDasharray: CIRC, strokeDashoffset: CIRC * (1 - stepsPct) }} />
        </svg>
        <div class="steps-num">
          <span class="lbl">Steps today</span>
          <b>${fmtInt(h.steps)}</b>
          <em>${h.steps != null ? (h.steps >= t.steps ? '✓ Goal hit!' : `${fmtInt(t.steps - h.steps)} to ${fmtInt(t.steps)}`) : `Goal ${fmtInt(t.steps)}`}</em>
        </div>
      </div>
      <div class="sbars" role="img" aria-label="Steps over the last 7 days">
        <div class="sb-goal" style=${{ bottom: `calc(18px + (100% - 18px) * ${t.steps / maxSteps})` }}><span>${fmtInt(t.steps)}</span></div>
        ${week.map(({ d, h: x }) => html`
          <div class="sb-col" title=${`${niceDate(d)}: ${x?.steps != null ? fmtInt(x.steps) + ' steps' : 'no data'}`}>
            <div class="sb-bar-wrap"><div class=${'sb-bar' + ((x?.steps || 0) >= t.steps ? ' hit' : '') + (d === today ? ' today' : '')} style=${{ height: `${((x?.steps || 0) / maxSteps) * 100}%` }}></div></div>
            <span class="sb-day">${d === today ? 'Today' : dayShort(d)}</span>
          </div>`)}
      </div>
      <div class="health-foot">
        <span>7-day avg <b>${avgSteps != null ? fmtInt(avgSteps) : '–'}</b></span>
        <span>Goal hit <b>${hitDays}/7</b> days</span>
      </div>
    </div>

    <div class="health-card">
      <div class="macro-head">
        <div><span class="lbl">Calories today</span><b class="kcal">${fmtInt(h.kcal)}<small> kcal</small></b></div>
        ${t.kcal && h.kcal != null && html`<em class=${h.kcal > t.kcal ? 'over' : ''}>${h.kcal > t.kcal ? `${fmtInt(h.kcal - t.kcal)} over` : `${fmtInt(t.kcal - h.kcal)} left`}</em>`}
      </div>
      ${t.kcal && html`<${MacroBar} value=${h.kcal} target=${t.kcal} />`}
      <div class="macros">
        ${[['protein', 'Protein'], ['fat', 'Fat'], ['carbs', 'Carbs']].map(([k, label]) => html`
          <div class="macro">
            <span class="lbl">${label}</span>
            <b>${h[k] != null ? Math.round(h[k]) : '–'}<small>${t[k] ? ` / ${t[k]}g` : 'g'}</small></b>
            ${t[k] ? html`<${MacroBar} value=${h[k]} target=${t[k]} small />` : null}
          </div>`)}
      </div>
      <div class="health-foot">
        <span>7-day avg <b>${avg('kcal') != null ? fmtInt(avg('kcal')) : '–'}</b> kcal · <b>${avg('protein') != null ? Math.round(avg('protein')) : '–'}</b>g protein</span>
      </div>
      ${synced && html`<div class="synced-line">From Apple Health · updated ${synced.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>`}
    </div>
    ${edit && html`<${HealthEditor} date=${today} onClose=${() => setEdit(false)} />`}`;
}

function MacroBar({ value, target, small }) {
  const pct = Math.min(1, (value || 0) / target);
  const over = (value || 0) > target;
  return html`<div class=${'mbar' + (small ? ' small' : '')}><div class=${over ? 'over' : ''} style=${{ width: `${pct * 100}%` }}></div></div>`;
}

// ---------- manual entry (handy on the laptop or if the Shortcut misses a day) ----------
function HealthEditor({ date: initial, onClose }) {
  const [date, setDate] = useState(initial);
  const cur = healthFor(date) || {};
  const [f, setF] = useState({ steps: cur.steps ?? '', kcal: cur.kcal ?? '', protein: cur.protein ?? '', fat: cur.fat ?? '', carbs: cur.carbs ?? '' });
  const changeDate = (d) => { setDate(d); const c = healthFor(d) || {}; setF({ steps: c.steps ?? '', kcal: c.kcal ?? '', protein: c.protein ?? '', fat: c.fat ?? '', carbs: c.carbs ?? '' }); };
  const save = () => {
    const data = { ...(healthFor(date) || {}), id: `hl_${date}`, date };
    for (const k of Object.keys(f)) { const v = num(String(f[k]).replace(',', '.')); if (v == null) delete data[k]; else data[k] = v; }
    store.put('health', data); toast('Saved', 'good'); onClose();
  };
  const field = (k, label, mode = 'numeric') => html`<label class="field"><span>${label}</span><input inputmode=${mode} value=${f[k]} onInput=${(e) => setF({ ...f, [k]: e.target.value })} /></label>`;
  return html`
    <${Sheet} title="Steps & food" onClose=${onClose} cls="over" right=${html`<button class="btn small primary" onClick=${save}>Save</button>`}>
      <p class="hint">Normally your iPhone Shortcut fills these in for you. Use this to fix a number or add a missed day.</p>
      <label class="field"><span>Date</span><input type="date" value=${date} max=${todayStr()} onChange=${(e) => changeDate(e.target.value || todayStr())} /></label>
      ${field('steps', 'Steps')}
      ${field('kcal', 'Calories (kcal)')}
      <div class="field-row">${field('protein', 'Protein (g)', 'decimal')}${field('fat', 'Fat (g)', 'decimal')}${field('carbs', 'Carbs (g)', 'decimal')}</div>
    <//>`;
}

// ---------- Settings: targets + Apple Health connection ----------
export function HealthSettings() {
  const s = store.settings();
  const [guide, setGuide] = useState(false);
  const t = targets();
  const setT = (k, v) => store.saveSettings({ [k]: num(v) });
  return html`
    <div class="group-label">Daily targets</div>
    <div class="card-plain">
      <div class="field-row">
        <label class="field"><span>Steps</span><input inputmode="numeric" value=${t.steps} onChange=${(e) => setT('stepGoal', e.target.value)} /></label>
        <label class="field"><span>Calories</span><input inputmode="numeric" placeholder="none" value=${t.kcal ?? ''} onChange=${(e) => setT('kcalTarget', e.target.value)} /></label>
      </div>
      <div class="field-row">
        <label class="field"><span>Protein g</span><input inputmode="numeric" placeholder="none" value=${t.protein ?? ''} onChange=${(e) => setT('proteinTarget', e.target.value)} /></label>
        <label class="field"><span>Fat g</span><input inputmode="numeric" placeholder="none" value=${t.fat ?? ''} onChange=${(e) => setT('fatTarget', e.target.value)} /></label>
        <label class="field"><span>Carbs g</span><input inputmode="numeric" placeholder="none" value=${t.carbs ?? ''} onChange=${(e) => setT('carbsTarget', e.target.value)} /></label>
      </div>
      <p class="hint" style=${{ margin: 0 }}>Leave a box empty for no target.</p>
    </div>

    <div class="group-label">Apple Health (steps & Cronometer)</div>
    <div class="card-plain">
      <p>${s.healthToken ? '✓ Your Shortcut key is set up.' : 'An iPhone Shortcut sends your steps and food from Apple Health to this app, a few times a day.'}</p>
      <button class="btn primary" onClick=${() => setGuide(true)}><${Icon} name="bolt" size=${18} /> ${s.healthToken ? 'Open setup guide' : 'Set up Apple Health'}</button>
    </div>
    ${guide && html`<${HealthGuide} onClose=${() => setGuide(false)} />`}`;
}

function Copy({ label, value }) {
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); toast(`Copied ${label}`, 'good'); }
    catch { window.prompt('Copy this:', value); }
  };
  return html`
    <div class="copy-row">
      <div class="copy-main"><span>${label}</span><code>${value}</code></div>
      <button class="btn small primary" onClick=${copy}>Copy</button>
    </div>`;
}

function HealthGuide({ onClose }) {
  const s = store.settings();
  const [busy, setBusy] = useState(false);
  const token = s.healthToken;
  const makeKey = async () => {
    if (token && !(await confirmDialog({ title: 'Make a new key?', message: 'Your old key stops working, so you would need to paste the new one into your Shortcut.', ok: 'New key' }))) return;
    setBusy(true);
    try {
      const { data, error } = await store.sb.rpc('new_health_token');
      if (error) throw error;
      store.saveSettings({ healthToken: data });
      toast('Key created', 'good');
    } catch (e) {
      const m = e?.message || String(e);
      toast(/new_health_token|function|schema cache/i.test(m) ? 'Run the Stage 3 SQL in Supabase first' : m, 'bad');
    } finally { setBusy(false); }
  };
  const url = `${SUPABASE_URL}/rest/v1/rpc/log_health`;
  const Step = ({ n, title, children }) => html`<div class="gstep"><div class="gstep-n">${n}</div><div class="gstep-body"><h4>${title}</h4>${children}</div></div>`;

  return html`
    <${Sheet} title="Apple Health setup" onClose=${onClose} cls="over">
      <p class="hint">Do this once, on your iPhone. Keep this page open and switch back and forth with the Shortcuts app.</p>

      <${Step} n="1" title="Create your key">
        <p>This key lets your Shortcut save to your account and nothing else.</p>
        ${token ? html`<${Copy} label="Your key" value=${token} />` : null}
        <button class="btn outline" disabled=${busy || store.DEMO} onClick=${makeKey}>${busy ? '…' : token ? 'Make a new key' : 'Create key'}</button>
      <//>

      <${Step} n="2" title="Cronometer → Apple Health">
        <p>In <b>Cronometer</b>, open <b>Settings</b> and find <b>Apple Health</b> (it may be under <i>Devices</i> or <i>Apps</i>). Turn it on and allow it to <b>write</b> Energy, Protein, Fat and Carbohydrates.</p>
        <p class="sub">Check: in the <b>Health</b> app → Browse → Nutrition → Dietary Energy, today's calories should show.</p>
      <//>

      <${Step} n="3" title="Make a new Shortcut">
        <p>Open the <b>Shortcuts</b> app → <b>+</b> (top right). Tap the name at the top and call it <b>Send to Gym</b>.</p>
      <//>

      <${Step} n="4" title="Add today's date">
        <p>Tap the search bar at the bottom, add <b>Format Date</b>. Tap <i>Date Format</i> → choose <b>ISO 8601</b>, and make sure <b>Include ISO 8601 Time</b> is <b>off</b>.</p>
        <p>Then add <b>Set Variable</b> → name it <b>day</b>.</p>
      <//>

      <${Step} n="5" title="Add steps">
        <p>Add <b>Find Health Samples</b>. Tap <i>Type</i> → <b>Steps</b>. Tap <i>Add Filter</i> → <b>Start Date</b> → <b>is today</b>. If you see <b>Group By</b>, set it to <b>Day</b> (stops iPhone + Watch steps being counted twice).</p>
        <p>Add <b>Calculate Statistics</b> → set it to <b>Sum</b>.</p>
        <p>Add <b>Set Variable</b> → name it <b>steps</b>.</p>
      <//>

      <${Step} n="6" title="Add food (same 3 actions, 4 times)">
        <p>Repeat step 5 for each of these. Only the <i>Type</i> and variable name change:</p>
        <table class="gtable">
          <tr><th>Type</th><th>Variable name</th></tr>
          <tr><td>Dietary Energy</td><td><b>kcal</b></td></tr>
          <tr><td>Protein</td><td><b>protein</b></td></tr>
          <tr><td>Total Fat</td><td><b>fat</b></td></tr>
          <tr><td>Carbohydrates</td><td><b>carbs</b></td></tr>
        </table>
        <p class="sub">Add each action fresh from the search bar. Don't use Duplicate: copies keep pointing at the first Health Samples, so the numbers would come out wrong.</p>
      <//>

      <${Step} n="7" title="Send it to the app">
        <p>Add <b>Get Contents of URL</b>. Tap the URL box and paste:</p>
        <${Copy} label="URL (key built in, no header needed)" value=${url + '?apikey=' + SUPABASE_KEY} />
        <${Copy} label="URL (plain)" value=${url} />
        <p>Tap <b>Show More</b> (the arrow ›):</p>
        <ul>
          <li><b>Method</b> → <b>POST</b></li>
          <li><b>Headers</b> → <i>Add new header</i>. Key: <code>apikey</code>. Text: paste this:</li>
        </ul>
        <${Copy} label="apikey" value=${SUPABASE_KEY} />
        <ul>
          <li><b>Request Body</b> → <b>JSON</b>. Add these fields with <i>Add new field</i>:</li>
        </ul>
        <table class="gtable">
          <tr><th>Field type</th><th>Key</th><th>Value</th></tr>
          <tr><td>Text</td><td><code>p_token</code></td><td>paste your key from step 1</td></tr>
          <tr><td>Text</td><td><code>p_date</code></td><td>variable <b>day</b></td></tr>
          <tr><td>Text</td><td><code>p_steps</code></td><td>variable <b>steps</b></td></tr>
          <tr><td>Text</td><td><code>p_kcal</code></td><td>variable <b>kcal</b></td></tr>
          <tr><td>Text</td><td><code>p_protein</code></td><td>variable <b>protein</b></td></tr>
          <tr><td>Text</td><td><code>p_fat</code></td><td>variable <b>fat</b></td></tr>
          <tr><td>Text</td><td><code>p_carbs</code></td><td>variable <b>carbs</b></td></tr>
        </table>
        <p class="sub">To put a variable in a box, tap the box, then tap the variable name in the bar above the keyboard (or <i>Select Variable</i>).</p>
        ${token && html`<${Copy} label="Your key (for p_token)" value=${token} />`}
      <//>

      <${Step} n="8" title="Test it">
        <p>Add <b>Show Notification</b> at the end (so you can see it worked). Tap <b>▶</b> to run. Allow Health access (<b>Turn On All</b>) and <b>Always Allow</b> sending to supabase.co.</p>
        <p>You should see <i>“Sent to Gym: … steps, … kcal”</i>. Come back here, and your numbers appear on the Today screen within a minute.</p>
      <//>

      <${Step} n="9" title="Make it automatic">
        <p>In Shortcuts, tap <b>Automation</b> (bottom) → <b>+</b> → <b>Time of Day</b>. Set <b>1:00 PM</b>, <b>Daily</b>, and choose <b>Run Immediately</b>. Tap <b>Next</b> and pick <b>Send to Gym</b>.</p>
        <p>Do the same for <b>7:00 PM</b> and <b>11:00 PM</b>. Done: it now runs by itself.</p>
      <//>
    <//>`;
}
