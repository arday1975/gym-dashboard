// Data storage.
// Everything is saved on this device straight away (so the app works with no signal),
// then copied to your Supabase database in the background, which keeps phone + laptop in sync.

import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { SEED_EXERCISES, SEED_ROUTINES, SEED_CYCLE } from './seed.js';
import { todayStr, uid } from './util.js';

const K = {
  records: 'gym.records.v1',
  pending: 'gym.pending.v1',
  lastPull: 'gym.lastPull.v1',
  owner: 'gym.owner.v1',
};

const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn('save failed', e); } };

export const DEMO = new URLSearchParams(location.search).has('demo');

export const sb = (!DEMO && window.supabase)
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'gym.auth' } })
  : null;

let records = load(K.records, {});           // id -> { id, kind, data, deleted, v }
let pending = load(K.pending, {});           // id -> local version number awaiting upload
let lastPull = load(K.lastPull, null);
let user = null;
const listeners = new Set();
export const status = { syncing: false, lastSync: null, error: null, online: navigator.onLine };

export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
let notifyQueued = false;
const notify = () => {
  if (notifyQueued) return;
  notifyQueued = true;
  queueMicrotask(() => { notifyQueued = false; listeners.forEach((f) => f()); });
};

const persist = () => { save(K.records, records); save(K.pending, pending); };

// ---------- reading ----------
export const all = (kind) => Object.values(records).filter((r) => r.kind === kind && !r.deleted).map((r) => r.data);
export const get = (id) => { const r = records[id]; return r && !r.deleted ? r.data : null; };

// ---------- writing ----------
export function put(kind, data) {
  if (!data.id) data.id = uid(kind.slice(0, 2));
  const prev = records[data.id];
  const v = (prev?.v || 0) + 1;
  records[data.id] = { id: data.id, kind, data, deleted: false, v };
  pending[data.id] = v;
  persist(); notify(); scheduleSync();
  return data;
}
export function remove(id) {
  const prev = records[id];
  if (!prev) return;
  const v = (prev.v || 0) + 1;
  records[id] = { ...prev, deleted: true, v };
  pending[id] = v;
  persist(); notify(); scheduleSync();
}

// ---------- settings ----------
export function settings() {
  return get('settings') || defaultSettings();
}
function defaultSettings() {
  // Work out where today sits in the 7-day loop. Friday = Push (position 0).
  const dow = new Date().getDay(); // 0 = Sunday … 5 = Friday
  return {
    id: 'settings',
    cycle: SEED_CYCLE,
    anchor: { date: todayStr(), index: (dow - 5 + 7) % 7 },
    restSeconds: 180,
    units: 'kg',
  };
}
export const saveSettings = (s) => put('settings', { ...settings(), ...s, id: 'settings' });

export function seedIfEmpty() {
  if (Object.keys(records).length) return;
  SEED_EXERCISES.forEach((e) => put('exercise', { ...e }));
  SEED_ROUTINES.forEach((r) => put('routine', { ...r, exerciseIds: [...r.exerciseIds] }));
  put('settings', defaultSettings());
}

// ---------- auth ----------
export const getUser = () => user;

export async function initAuth() {
  if (DEMO) { user = { id: 'demo', email: 'demo (this device only)' }; seedIfEmpty(); return user; }
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  setUser(data.session?.user || null);
  sb.auth.onAuthStateChange((_e, session) => { setUser(session?.user || null); notify(); });
  return user;
}

function setUser(u) {
  const changed = (u?.id || null) !== (user?.id || null);
  user = u;
  if (u && changed) {
    const owner = load(K.owner, null);
    if (owner && owner !== u.id) {
      // A different person logged in on this device: start from a clean slate.
      records = {}; pending = {}; lastPull = null; persist(); save(K.lastPull, null);
    }
    save(K.owner, u.id);
    sync(true);
  }
}

export async function signIn(email, password) {
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
}
export async function signUp(email, password) {
  const { data, error } = await sb.auth.signUp({ email, password });
  if (error) throw error;
  if (!data.session) throw new Error('Account created, but Supabase wants the email confirmed first. Turn off "Confirm email" in Supabase (see instructions), then sign in.');
}
export async function signOut() {
  await sync();
  await sb?.auth.signOut();
  records = {}; pending = {}; lastPull = null;
  persist(); save(K.lastPull, null); save(K.owner, null);
  user = null; notify();
}

// ---------- sync ----------
let syncTimer = null;
function scheduleSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => sync(), 1200);
}

let syncing = null;
export function sync(first = false) {
  if (syncing) return syncing.then(() => doSync(first));
  syncing = doSync(first).finally(() => { syncing = null; });
  return syncing;
}

async function doSync(first) {
  if (!sb || !user || DEMO) return;
  if (!navigator.onLine) { status.online = false; notify(); return; }
  status.syncing = true; status.online = true; notify();
  try {
    // 1) download anything newer from the database
    let q = sb.from('records').select('id,kind,data,deleted,updated_at').order('updated_at', { ascending: true }).limit(5000);
    if (lastPull) q = q.gt('updated_at', new Date(new Date(lastPull).getTime() - 10000).toISOString());
    const { data: rows, error } = await q;
    if (error) throw error;
    for (const row of rows) {
      if (pending[row.id]) continue; // local edit not uploaded yet: keep ours
      records[row.id] = { id: row.id, kind: row.kind, data: row.data, deleted: row.deleted, v: records[row.id]?.v || 0 };
      if (!lastPull || row.updated_at > lastPull) lastPull = row.updated_at;
    }
    save(K.lastPull, lastPull);

    // brand-new account: put your starting exercises & routines in
    if (first && !lastPull && Object.keys(records).length === 0) seedIfEmpty();

    // 2) upload local changes
    const ids = Object.keys(pending);
    if (ids.length) {
      const sent = ids.map((id) => ({ id, v: pending[id] }));
      const payload = ids.filter((id) => records[id]).map((id) => {
        const r = records[id];
        return { user_id: user.id, id, kind: r.kind, data: r.data, deleted: !!r.deleted };
      });
      for (let i = 0; i < payload.length; i += 200) {
        const { error: e2 } = await sb.from('records').upsert(payload.slice(i, i + 200), { onConflict: 'user_id,id' });
        if (e2) throw e2;
      }
      for (const { id, v } of sent) if (pending[id] === v) delete pending[id];
    }
    persist();
    status.error = null;
    status.lastSync = new Date();
  } catch (e) {
    console.warn('sync error', e);
    status.error = friendlyError(e);
  } finally {
    status.syncing = false; notify();
  }
}

function friendlyError(e) {
  const m = e?.message || String(e);
  if (/relation .*records.* does not exist|Could not find the table/i.test(m)) return 'Database not set up yet: run the setup SQL in Supabase.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'No connection. Saved on this device; will sync later.';
  return m;
}

export const pendingCount = () => Object.keys(pending).length;

window.addEventListener('online', () => { status.online = true; sync(); });
window.addEventListener('offline', () => { status.online = false; notify(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
setInterval(() => { if (document.visibilityState === 'visible') sync(); }, 60000);

// ---------- backup ----------
export function exportBackup() {
  const live = Object.values(records).filter((r) => !r.deleted).map(({ id, kind, data }) => ({ id, kind, data }));
  return { app: 'gym-dashboard', version: 1, exportedAt: new Date().toISOString(), records: live };
}
export function importBackup(obj) {
  if (!obj || !Array.isArray(obj.records)) throw new Error('That file is not a gym-dashboard backup.');
  obj.records.forEach((r) => put(r.kind, r.data));
  return obj.records.length;
}
