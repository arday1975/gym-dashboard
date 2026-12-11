// Small shared UI pieces: icons, sheets, confirm dialogs, toasts.
import { html, useState, useEffect } from '../vendor/preact-htm.js';

const P = {
  home: 'M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  cal: 'M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  lib: 'M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11',
  cog: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14.5 3h-4l-.4 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z',
  check: 'M5 12.5 10 17.5 19 7',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  x: 'M6 6l12 12M18 6 6 18',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  up: 'M12 19V5M5 12l7-7 7 7',
  down: 'M12 5v14M19 12l-7 7-7-7',
  timer: 'M12 8v5l3 2M9 2h6M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16z',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  skip: 'M5 5l9 7-9 7zM17 5v14',
  cloud: 'M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19.5 11 3.5 3.5 0 0 1 18 18z',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5',
  note: 'M5 4h10l4 4v12H5zM15 4v4h4M8 12h8M8 16h6',
  chart: 'M4 4v16h16M8 15l3-4 3 2 5-6',
  swap: 'M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7',
  flame: 'M12 22c4 0 7-3 7-7 0-5-5-7-5-12-3 2-5 5-5 8-1-1-2-2-2-4-2 2-2 5-2 8 0 4 3 7 7 7z',
};
export const Icon = ({ name, size = 22, stroke = 2, cls = '' }) => html`
  <svg class=${'icon ' + cls} width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width=${stroke} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${P[name]} /></svg>`;

// ---------- full-screen sheet ----------
// `after` renders outside the scrolling body: iPhone hides fixed screens opened inside a scrolling area.
export const Sheet = ({ title, onClose, right, children, cls = '', after = null }) => html`
  <div class=${'sheet ' + cls}>
    <header class="sheet-head">
      <button class="icon-btn" onClick=${onClose} aria-label="Back"><${Icon} name="left" /></button>
      <h2>${title}</h2>
      <div class="sheet-right">${right}</div>
    </header>
    <div class="sheet-body">${children}</div>
    ${after}
  </div>`;

// ---------- confirm dialog (promise based) ----------
let setDialog = null;
export function confirmDialog({ title, message, ok = 'OK', cancel = 'Cancel', danger = false }) {
  return new Promise((resolve) => setDialog?.({ title, message, ok, cancel, danger, resolve }));
}
export function DialogHost() {
  const [d, setD] = useState(null);
  setDialog = setD;
  if (!d) return null;
  const close = (v) => { setD(null); d.resolve(v); };
  return html`
    <div class="dialog-backdrop" onClick=${() => close(false)}>
      <div class="dialog" onClick=${(e) => e.stopPropagation()}>
        <h3>${d.title}</h3>
        ${d.message && html`<p>${d.message}</p>`}
        <div class="dialog-actions">
          ${d.cancel && html`<button class="btn ghost" onClick=${() => close(false)}>${d.cancel}</button>`}
          <button class=${'btn ' + (d.danger ? 'danger' : 'primary')} onClick=${() => close(true)}>${d.ok}</button>
        </div>
      </div>
    </div>`;
}

// ---------- toasts ----------
let pushToast = null;
export const toast = (text, kind = '') => pushToast?.({ text, kind, id: Math.random() });
export function ToastHost() {
  const [items, setItems] = useState([]);
  pushToast = (t) => {
    setItems((x) => [...x, t]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== t.id)), 3200);
  };
  return html`<div class="toasts">${items.map((t) => html`<div class=${'toast ' + t.kind} key=${t.id}>${t.text}</div>`)}</div>`;
}

// ---------- hooks ----------
export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
