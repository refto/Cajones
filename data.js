import { SHEET_ID, TAB, WRITE_URL } from './config.js';
import { NAMES, GAMES, TAKEN } from './snapshot.js';

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};

// The colours we play with. Drop-ins take the next spare one.
const COLORS = { Izu: '#e5342a', Umar: '#2f74ea', Asim: '#ffffff', Nabee: '#ff8a1c', Refty: '#36b558', Hud: '#a06a42',
  Nunnu: '#1fbdb4', Naahy: '#a56be6', Pupoo: '#ff8fc0', Luppu: '#ffdc3d' };
const SPARE = ['#c3e34a', '#8fa3ad', '#7a4fd0', '#f7b59a', '#8c1f3f', '#0f7f6a', '#d9c7ff', '#5c6b12'];
export const color = n => COLORS[n] || SPARE[Math.max(0, names().filter(x => !COLORS[x]).indexOf(n)) % SPARE.length];

// Photos, by name. Anyone without one shows as a playing piece.
const FACES = ['Refty', 'Nabee', 'Izu', 'Umar', 'Asim', 'Hud'];
export const photo = n => FACES.includes(n) ? `faces/${n.toLowerCase()}.jpg` : null;

function fromSnapshot() {
  return {
    names: Object.values(NAMES), at: null,
    rows: GAMES.trim().split('\n').map(l =>
      Object.fromEntries([...l.matchAll(/([a-z])([\d.]+)/g)].map(m => [NAMES[m[1]], +m[2]])))
  };
}

let base = store.get('cajones.sheet', null) || fromSnapshot();
let pending = store.get('catan.pending', []); // not in the sheet yet
let sent = [];                                // written, waiting to show up when we read the sheet
let live = false;
const listeners = [];
export const onChange = f => listeners.push(f);
const emit = () => listeners.forEach(f => f());

// Everyone with a column, then anyone new who is still waiting to be sent.
export const names = () => [...new Set([...base.names, ...[...sent, ...pending].flatMap(g => Object.keys(g.scores))])];
export const canWrite = () => !!WRITE_URL;
export function status() {
  return { live, at: base.at, taken: TAKEN, waiting: pending.length };
}

// Every game, oldest first: {no, scores, max, winners, id?}
export function games() {
  const rows = base.rows.map(scores => ({ scores }));
  for (const g of sent) if (rows.length < g.row - 1) rows.push({ scores: g.scores, id: g.id });
  for (const g of pending) rows.push({ scores: g.scores, id: g.id, waiting: true });
  return rows.map((g, i) => {
    const v = Object.values(g.scores), max = Math.max(...v);
    return { ...g, no: i + 1, max, winners: Object.keys(g.scores).filter(n => g.scores[n] === max) };
  }).filter(g => g.winners.length);
}

// Players run from column B to the divider: a blank or "Column 1" heading, or a name showing up again in the totals.
export function playersEnd(cols) {
  const i = cols.findIndex((c, i) => i > 0 && (!c || /^column \d+$/i.test(c) || cols.indexOf(c) < i));
  return i < 0 ? cols.length : i;
}

// Reads the sheet with a script tag, so it works from any host with no key.
let n = 0;
export function refresh() {
  return new Promise(done => {
    const cb = 'catanSheet' + ++n, s = document.createElement('script');
    const end = ok => { clearTimeout(t); s.remove(); window[cb] = () => {}; if (!ok) live = false; emit(); done(ok); };
    const t = setTimeout(() => end(false), 12000);
    window[cb] = r => {
      try {
        const cols = r.table.cols.map(c => (c.label || '').trim());
        const at = cols.map((c, i) => [c, i]).slice(1, playersEnd(cols));
        const rows = r.table.rows.map(row => Object.fromEntries(at
          .map(([c, i]) => [c, row.c[i]?.v]).filter(([, v]) => typeof v === 'number')));
        while (rows.length && !Object.keys(rows.at(-1)).length) rows.pop();
        if (!rows.length || !at.length) return end(false);
        base = { names: at.map(a => a[0]), rows, at: Date.now() };
        sent = sent.filter(g => rows.length < g.row - 1);
        store.set('cajones.sheet', base);
        live = true;
        end(true);
      } catch { end(false); }
    };
    s.onerror = () => end(false);
    s.src = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json;responseHandler:${cb}` +
      `&sheet=${encodeURIComponent(TAB)}&headers=1&range=A1:AZ&_=${Date.now()}`;
    document.head.append(s);
  });
}

async function post(body) {
  // Plain text keeps the browser from sending a preflight, which Apps Script can't answer.
  const r = await fetch(WRITE_URL, { method: 'POST', body: JSON.stringify(body) });
  return r.json();
}

export function add(scores) {
  const g = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), scores };
  pending.push(g);
  store.set('catan.pending', pending);
  emit();
  return g.id;
}

let busy = false;
export async function flush() {
  if (!WRITE_URL || busy || !pending.length) return;
  busy = true;
  try {
    while (pending.length) {
      const g = pending[0], r = await post(g);
      if (!r.ok) throw new Error(r.error);
      sent.push({ ...g, row: r.row });
      pending = pending.filter(p => p.id !== g.id);
      store.set('catan.pending', pending);
    }
    emit();
    setTimeout(refresh, 1500);
  } catch (e) { return e.message || 'The sheet did not answer'; }
  finally { busy = false; }
}

export async function undo(id) {
  if (pending.some(g => g.id === id) && !busy) {
    pending = pending.filter(g => g.id !== id);
    store.set('catan.pending', pending);
    emit();
    return true;
  }
  try {
    const r = await post({ undo: id });
    if (!r.ok) return false;
    sent = sent.filter(g => g.id !== id);
    await refresh();
    return true;
  } catch { return false; }
}
