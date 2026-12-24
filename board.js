// The extended board, set up the way the 5-6 player rules describe: rows of 3, 4, 5, 6, 5, 4 and 3,
// lettered number tokens in a spiral from a corner, the robber on a desert and eleven harbours.
const mix = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const shuffle = (a, r) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export const HEX = [3, 4, 5, 6, 5, 4, 3].flatMap((n, r) =>
  Array.from({ length: n }, (_, i) => ({ x: Math.sqrt(3) * (i - (n - 1) / 2), z: 1.5 * (r - 3), v: [] })));

// Intersections and paths, shared between neighbouring hexes.
export const V = [], E = [];
{
  const at = new Map(), ed = new Map();
  HEX.forEach((h, i) => {
    for (let k = 0; k < 6; k++) {
      const x = h.x + Math.sin(k * Math.PI / 3), z = h.z + Math.cos(k * Math.PI / 3), key = `${Math.round(x * 50)},${Math.round(z * 50)}`;
      if (!at.has(key)) { at.set(key, V.length); V.push({ x, z, hex: [], e: [] }); }
      h.v.push(at.get(key)); V[at.get(key)].hex.push(i);
    }
    h.v.forEach((a, k) => {
      const b = h.v[(k + 1) % 6], key = a < b ? a + '-' + b : b + '-' + a;
      if (!ed.has(key)) { ed.set(key, E.length); V[a].e.push(E.length); V[b].e.push(E.length); E.push({ a, b, hex: [] }); }
      E[ed.get(key)].hex.push(i);
    });
  });
}
const other = (e, v) => E[e].a === v ? E[e].b : E[e].a;
const near = v => V[v].e.map(e => other(e, v));

const SPIRAL = (() => {
  const out = []; let left = HEX.map((_, i) => i);
  const touch = (a, b) => Math.hypot(HEX[a].x - HEX[b].x, HEX[a].z - HEX[b].z) < 1.8;
  while (left.length) {
    const ring = left.filter(i => left.filter(j => j !== i && touch(i, j)).length < 6);
    const from = Math.atan2(6, -3); // the top left corner
    const turn = i => (Math.atan2(-HEX[i].z, HEX[i].x) - from + 4 * Math.PI + .02) % (2 * Math.PI);
    ring.sort((a, b) => turn(a) - turn(b));
    out.push(...ring); left = left.filter(i => !ring.includes(i));
  }
  return out;
})();
const TOKENS = [2, 5, 4, 6, 3, 9, 8, 11, 11, 10, 6, 3, 8, 4, 8, 10, 11, 12, 10, 5, 4, 9, 5, 9, 12, 3, 2, 6]; // A to Zc
const LAND = [...Array(6).fill(['forest', 'pasture', 'field']).flat(), ...Array(5).fill(['hill', 'mountain']).flat(), 'desert', 'desert'];

// Coast paths in order round the island, for the harbours.
const COAST = (() => {
  const c = E.map((e, i) => i).filter(i => E[i].hex.length === 1);
  return c.sort((a, b) => ang(a) - ang(b));
  function ang(i) { const { a, b } = E[i]; return Math.atan2(V[a].z + V[b].z, V[a].x + V[b].x); }
})();

export const pips = n => 6 - Math.abs(7 - n);

export function terrain(seed) {
  const r = mix(seed * 7919 + 13), land = shuffle(LAND, r), num = Array(30).fill(0);
  let t = 0; for (const i of SPIRAL) if (land[i] !== 'desert') num[i] = TOKENS[t++];
  const kinds = shuffle(['3:1', '3:1', '3:1', '3:1', '3:1', 'pasture', 'pasture', 'field', 'forest', 'hill', 'mountain'], r);
  return { land, num, robber: land.indexOf('desert'), harbours: kinds.map((k, i) => ({ k, e: COAST[Math.floor((i + .3) * COAST.length / 11)] })) };
}

// Settlements are worth 1 and cities 2, with the limits in the box: 5 and 4.
export const build = p => { const c = Math.max(0, Math.min(4, Math.floor((p - 1) / 2))); return { cities: c, settlements: Math.min(5, p - 2 * c) }; };

// Plays each player onto the board by the building rules: two apart, joined by roads, never through a rival.
export function settle(players, land, seed) {
  let s; // try a few openings until everybody's buildings fit and nobody needs more than 15 roads
  for (let k = 0; k < 60; k++) {
    s = attempt(players, land, seed + k * 1000);
    if (players.every(p => s.pieces.reduce((a, q) => a + (q.n === p.n) * (1 + q.city), 0) === p.points && s.roads.filter(q => q.n === p.n).length <= 15)) break;
  }
  return s;
}
function attempt(players, land, seed) {
  const r = mix(seed * 104729 + 7), order = shuffle(players.map(p => p.n).sort(), r), own = Array(V.length).fill(null), road = Array(E.length).fill(null);
  const worth = V.map(v => v.hex.reduce((s, h) => s + (land.num[h] ? pips(land.num[h]) : 0), 0) + r() * 2);
  const want = Object.fromEntries(players.map(p => { const b = build(p.points); return [p.n, b.cities + b.settlements]; }));
  const mine = Object.fromEntries(order.map(n => [n, []])), free = v => own[v] === null && near(v).every(u => own[u] === null);
  const claim = (n, v) => { own[v] = n; mine[n].push(v); };
  for (const n of [...order, ...[...order].reverse()]) {
    if (mine[n].length >= want[n]) continue;
    const v = V.map((_, i) => i).filter(free).sort((a, b) => worth[b] - worth[a])[0];
    claim(n, v);
    const e = V[v].e.filter(e => road[e] === null).sort((a, b) => worth[other(b, v)] - worth[other(a, v)])[0]; if (e != null) road[e] = n;
  }
  const grow = n => {
    const net = new Set(mine[n]); road.forEach((o, e) => { if (o === n) { net.add(E[e].a); net.add(E[e].b); } });
    const from = new Map([...net].map(v => [v, null])); let q = [...net].filter(v => own[v] === null || own[v] === n), hit = [];
    while (q.length && !hit.length) {
      const next = [];
      for (const v of q) for (const e of V[v].e) {
        const u = other(e, v); if (from.has(u) || road[e] !== null) continue;
        if (own[u] !== null) continue;
        from.set(u, e); next.push(u); if (free(u)) hit.push(u);
      }
      q = next;
    }
    const inNet = [...net].filter(free); if (inNet.length) hit = inNet;
    if (!hit.length) return false;
    let v = hit.sort((a, b) => worth[b] - worth[a])[0]; claim(n, v);
    for (let e = from.get(v); e != null; e = from.get(v)) { road[e] = n; v = other(e, v); }
    return true;
  };
  for (let more = true; more;) { more = false; for (const n of order) if (mine[n].length < want[n] && grow(n)) more = true; }
  const pieces = [];
  for (const p of players) {
    // If the board is too full for every settlement, what's there is upgraded instead.
    const at = mine[p.n]; let c = Math.min(4, at.length, Math.max(build(p.points).cities, p.points - at.length));
    at.forEach((v, i) => pieces.push({ n: p.n, city: i < c, v }));
  }
  return { pieces, roads: road.map((n, e) => ({ n, e })).filter(x => x.n) };
}
