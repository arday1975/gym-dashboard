export const pad = (n) => String(n).padStart(2, '0');
export const dateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayStr = () => dateStr(new Date());
export const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseDate(s); d.setDate(d.getDate() + n); return dateStr(d); };
export const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000);

export const uid = (p = 'id') => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dayShort = (s) => DAYS[parseDate(s).getDay()];
export const dayLong = (s) => DAYS_LONG[parseDate(s).getDay()];
export const niceDate = (s) => { const d = parseDate(s); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
export const niceDateLong = (s) => { const d = parseDate(s); return `${DAYS_LONG[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
export const relDay = (s) => {
  const n = daysBetween(todayStr(), s);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n < 0 && n > -7) return `${-n} days ago`;
  return niceDate(s);
};

export const fmtW = (w) => (w == null || w === '' || isNaN(w) ? '–' : String(Math.round(Number(w) * 100) / 100));
export const num = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));

// reps of a set (for single-arm exercises, the weaker side counts)
export const setReps = (s, uni) => (uni ? Math.min(num(s.rL) ?? 0, num(s.rR) ?? 0) : num(s.r) ?? 0);
export const fmtSet = (s, uni) => (uni ? `${fmtW(s.w)}×${s.rL ?? '–'}L/${s.rR ?? '–'}R` : `${fmtW(s.w)}×${s.r ?? '–'}`);

// Epley estimate of a one-rep max
export const e1rm = (w, r) => (!w || !r ? 0 : r === 1 ? w : w * (1 + r / 30));

export const fmtDuration = (sec) => {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
};
