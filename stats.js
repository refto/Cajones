// Works out records and fun stats from a list of games. Nothing is typed in by hand, so it all moves as games are added.
const num = x => Number.isInteger(x) ? x : +x.toFixed(2);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);
const by = (o, f) => Object.entries(o).map(([n, v]) => [n, f(v, n)]);

export function people(G) {
  const P = {};
  G.forEach((g, i) => {
    const v = Object.values(g.scores), low = Math.min(...v), size = v.length;
    for (const n in g.scores) {
      const s = g.scores[n], p = P[n] ||= { games: [], wins: 0, second: 0, last: 0, over: 0, close: 0, eleven: 0, luck: 0, pts: 0 };
      const win = g.winners.includes(n), place = 1 + v.filter(x => x > s).length, last = !win && s === low && size > 2, next = Math.max(...Object.entries(g.scores).filter(([m]) => m !== n).map(([, x]) => x));
      p.games.push({ g, i, s, win, place, last }); p.pts += s; p.luck += g.winners.length / size;
      if (win) { p.wins++; if (s >= 13) p.over++; if (s - next > 0 && s - next <= 1) p.close++; }
      if (place === 2) p.second++; if (last) p.last++; if (s === 11 && !win) p.eleven++;
    }
  });
  for (const n in P) { const p = P[n]; p.avg = p.pts / p.games.length; p.rate = p.wins / p.games.length; p.sd = Math.sqrt(p.games.reduce((a, x) => a + (x.s - p.avg) ** 2, 0) / p.games.length); }
  return P;
}

// Longest stretch of a player's own games where ok() holds: {k, from, to, live}
export function run(games, ok) {
  let best = { k: 0 }, k = 0, from = 0;
  games.forEach(x => { if (ok(x)) { if (!k) from = x.g.no; k++; if (k >= best.k) best = { k, from, to: x.g.no }; } else k = 0; });
  return { ...best, now: k };
}
const best10 = p => { let b = null; for (let i = 0; i + 10 <= p.games.length; i++) { const w = p.games.slice(i, i + 10), a = w.reduce((t, x) => t + x.s, 0) / 10; if (!b || a >= b.a) b = { a, wins: w.filter(x => x.win).length, from: w[0].g.no, to: w[9].g.no }; } return b; };

export function versus(G) {
  const R = {};
  G.forEach(g => { const n = Object.keys(g.scores).sort(); n.forEach((a, i) => n.slice(i + 1).forEach(b => { const r = R[a + '|' + b] ||= { a, b, x: 0, y: 0, t: 0 }; g.scores[a] > g.scores[b] ? r.x++ : g.scores[a] < g.scores[b] ? r.y++ : r.t++; })); });
  return Object.values(R);
}

export function records(G, leagues, minGames, whole) {
  const P = people(G), out = [], size = g => Object.keys(g.scores).length;
  const add = (group, title, who, value, text, next) => { if (who.length) out.push({ group, title, who: [...new Set(who)], value, text, next }); };
  // Who is closest behind the holder.
  const after = (pairs, v) => { const t = top(pairs.filter(x => x[1] < v)); return t.v > 0 && t.who.length < 3 ? `${list(t.who)}, ${t.v}` : ''; };
  // Everyone tied on the best value. Pairs of [name, number].
  const top = (pairs, low) => { const p = pairs.filter(x => x[1] != null && Number.isFinite(x[1])); if (!p.length) return { who: [], v: 0 }; const v = (low ? Math.min : Math.max)(...p.map(x => x[1])); return { who: p.filter(x => Math.abs(x[1] - v) < 1e-9).map(x => x[0]), v }; };
  const count = (group, title, f, unit, text) => { const p = by(P, f), t = top(p); if (t.v > 0) add(group, title, t.who, plural(t.v, unit), text, after(p, t.v)); };
  const streak = (group, title, ok, text, unit) => {
    const r = by(P, p => run(p.games, ok)), t = top(r.map(([n, x]) => [n, x.k])); if (t.v < 2) return;
    const x = r.find(q => q[0] === t.who[0])[1]; add(group, title, t.who, `${t.v} ${unit}`, t.who.length > 1 ? text : `${text} Games ${x.from} to ${x.to}${x.now === x.k ? ', and still going' : ''}.`, after(r.map(([n, q]) => [n, q.k]), t.v));
  };
  const game = (g, f) => `Game ${g.no}: ${Object.entries(g.scores).sort((a, b) => b[1] - a[1]).map(([n, s]) => `${n} ${num(s)}`).join(', ')}.`;
  const pick = (f, low) => { const v = G.map(f), b = (low ? Math.min : Math.max)(...v), hits = G.filter((g, i) => v[i] === b); return { b, hits, g: hits.at(-1) }; };
  const often = (h, w) => h.length > 1 ? ` It has happened ${h.length === 2 ? 'twice' : h.length + ' times'}.` : '';
  const regular = Object.fromEntries(Object.entries(P).filter(([, p]) => p.games.length >= minGames));

  count('Winning', 'Most wins', p => p.wins, 'win', 'More than anyone else.');
  streak('Winning', 'Longest winning run', x => x.win, 'Won every game they played in that stretch.', 'in a row');
  { const t = top(by(regular, p => p.wins - p.luck)); if (t.v >= 1) add('Winning', 'Beats the odds', t.who, plural(Math.round(t.v), 'extra win'), `Won ${P[t.who[0]].wins}. With an equal chance for everyone at the table, it would be about ${Math.round(P[t.who[0]].luck)}.`); }
  { const b = by(regular, best10), t = top(b.map(([n, x]) => [n, x?.a])); if (t.v) { const x = b.find(q => q[0] === t.who[0])[1]; add('Winning', 'Hottest ten games', t.who, `${num(t.v)} average`, `Won ${x.wins} of the ten. Games ${x.from} to ${x.to}.`); } }
  count('Winning', 'Won it by a point', p => p.close, 'win', 'Finished just one point ahead of second place.');
  count('Winning', 'Overkill', p => p.over, 'time', 'Won with 13 points or more.');
  { const m = pick(g => { const s = Object.values(g.scores).sort((a, b) => b - a); return s[0] - (s[1] ?? s[0]); }); add('Winning', 'Biggest thrashing', m.g.winners, `Won by ${num(m.b)}`, game(m.g) + often(m.hits)); }
  { const m = pick(g => size(g) > 2 && g.winners.length === 1 ? g.max : 99, true); if (m.b < 12) add('Winning', 'Lowest winning score', m.g.winners, `${num(m.b)} points`, game(m.g) + often(m.hits)); }
  if (whole) for (const goal of [50, 100, 150, 200]) { const r = by(P, p => { let w = 0; for (let i = 0; i < p.games.length; i++) if (p.games[i].win && ++w === goal) return i + 1; return null; }), t = top(r, true); if (t.who.length) add('Winning', `Fastest to ${goal} wins`, t.who, `${t.v} games`, 'Games they needed to get there.'); }

  { const m = pick(g => g.max); add('Scores', 'Highest score', m.hits.flatMap(g => g.winners), `${num(m.b)} points`, game(m.g) + often(m.hits)); }
  { const L = G.flatMap(g => Object.entries(g.scores).map(([n, s]) => ({ n, s, g }))), lo = Math.min(...L.map(x => x.s)), h = L.filter(x => x.s === lo); add('Scores', 'Lowest score', h.map(x => x.n), `${num(lo)} points`, game(h.at(-1).g) + often(h)); }
  { const t = top(by(regular, p => p.sd), true); if (t.who.length) add('Scores', 'Steadiest', t.who, `Within ${t.v.toFixed(1)}`, `Usually lands within ${t.v.toFixed(1)} points of their average, closer than anyone.`); }
  { const t = top(by(regular, p => p.sd)); if (t.who.length) add('Scores', 'Wildcard', t.who, `Swings ${t.v.toFixed(1)}`, 'Scores jump around the most from game to game.'); }
  streak('Scores', 'Longest run of 10 or more', x => x.s >= 10, 'Scored at least 10 every time.', 'in a row');

  count('Heartbreak', 'Always second', p => p.second, 'time', 'Finished second, ties included.');
  count('Heartbreak', 'Stuck on 11', p => p.eleven, 'time', 'Finished on 11 while somebody else won.');
  streak('Heartbreak', 'Longest wait for a win', x => !x.win, 'Played all of these without winning one.', 'games');
  count('Heartbreak', 'Wooden spoon', p => p.last, 'time', 'Finished last, or tied for last.');
  streak('Heartbreak', 'Longest run in last place', x => x.last, 'Last every time.', 'in a row');
  streak('Heartbreak', 'Hardest to put last', x => !x.last, 'Never finished last in that stretch.', 'games');

  { const m = pick(g => size(g) > 2 ? Math.max(...Object.values(g.scores)) - Math.min(...Object.values(g.scores)) : 99, true); add('The table', 'Closest game', m.g.winners, `${plural(num(m.b), 'point')} between first and last`, game(m.g) + often(m.hits)); }
  { const f = G.filter(g => size(g) >= 6), t = top(by(people(f), p => p.wins)); if (f.length > 1 && t.v) add('The table', 'Boss of the full table', t.who, plural(t.v, 'win'), `From ${f.length} games with six players.`, after(by(people(f), p => p.wins), t.v)); }
  { const m = pick(g => size(g) > 3 ? Object.values(g.scores).reduce((a, b) => a + b, 0) / size(g) : 0); if (m.b) add('The table', 'Best standard of play', m.g.winners, `${num(m.b)} points each`, `The average across the whole table. ${game(m.g)}`); }
  { const r = by(P, p => { let b = { k: 0 }, k = 0, last = -2, from; for (const x of p.games) { if (x.i === last + 1) k++; else { k = 1; from = x.g.no; } last = x.i; if (k > b.k) b = { k, from, to: x.g.no }; } return b; }), t = top(r.map(([n, x]) => [n, x.k])), x = r.find(q => q[0] === t.who[0])?.[1]; if (t.v > 1) add('The table', 'Never misses a game', t.who, `${t.v} in a row`, t.who.length > 1 ? 'Turned up every single time.' : `Turned up every single time. Games ${x.from} to ${x.to}.`); }
  { const v = versus(G).filter(r => r.x + r.y + r.t >= minGames), e = v.map(r => ({ ...r, d: Math.abs(r.x - r.y) / (r.x + r.y || 1) })).sort((a, b) => a.d - b.d || (b.x + b.y) - (a.x + a.y));
    if (e.length > 1) { const c = e[0], l = e.at(-1), [w, o, a, b] = l.x > l.y ? [l.a, l.b, l.x, l.y] : [l.b, l.a, l.y, l.x];
      add('The table', 'Tightest rivalry', [c.a, c.b], `${c.x} to ${c.y}`, `${c.a} and ${c.b}, counting who finishes ahead when they both play.`);
      add('The table', 'Most one-sided rivalry', [w], `${a} to ${b}`, `${w} finishing ahead of ${o}.`); } }
  if (whole) {
    const l = leagues.flatMap(l => l.table.filter(s => s.in).map(s => ({ n: s.n, v: s.avg, w: s.wins, no: l.no, done: l.done })));
    const a = l.filter(x => x.done).sort((p, q) => q.v - p.v)[0], w = [...l].sort((p, q) => q.w - p.w)[0], gaps = leagues.filter(x => x.done).map(x => { const t = x.table.filter(s => s.in); return { n: t[0].n, o: t[1]?.n, d: t[0].avg - (t[1]?.avg ?? 0), no: x.no }; }).sort((p, q) => p.d - q.d)[0];
    if (a) add('Leagues', 'Best league average', [a.n], a.v.toFixed(2), `Points a game in league ${a.no}.`);
    if (w) add('Leagues', 'Most wins in one league', [w.n], plural(w.w, 'win'), `In league ${w.no}.`);
    if (gaps) add('Leagues', 'Closest league', [gaps.n], `Won by ${gaps.d.toFixed(2)}`, `Just ahead of ${gaps.o} on average points in league ${gaps.no}.`);
    const mile = G.filter(g => g.no % 100 === 0); if (mile.length) add('Leagues', 'Won the big ones', mile.flatMap(g => g.winners), `Games ${mile[0].no} to ${mile.at(-1).no}`.replace(/^Games (\d+) to \1$/, 'Game $1'), `Every hundredth game. ${mile.map(g => `${g.no} went to ${list(g.winners)}`).join(', ')}.`);
  }
  return out;
}

export function fun(G, minGames) {
  const P = people(G), R = Object.entries(P).filter(([, p]) => p.games.length >= minGames).map(([n, p]) => ({ n, ...p }));
  const boss = [...R].sort((a, b) => b.wins - a.wins)[0], away = G.filter(g => boss && !(boss.n in g.scores)), A = people(away);
  const sizes = [3, 4, 5, 6].map(k => { const g = G.filter(x => Object.keys(x.scores).length === k), t = people(g); return { k, games: g.length, top: Object.entries(t).filter(([, p]) => p.games.length >= Math.max(5, g.length * .25)).map(([n, p]) => ({ n, rate: p.rate, wins: p.wins, of: p.games.length })).sort((a, b) => b.rate - a.rate).slice(0, 3) }; }).filter(x => x.games >= 5 && x.top.length);
  const win = {}; G.forEach(g => { const k = Math.round(g.max); win[k] = (win[k] || 0) + 1; });
  return {
    form: R.map(p => { const l = p.games.slice(-10); return { n: p.n, k: l.length, avg: l.reduce((a, x) => a + x.s, 0) / l.length, wins: l.filter(x => x.win).length, diff: l.reduce((a, x) => a + x.s, 0) / l.length - p.avg, res: l.map(x => x.place) }; }).sort((a, b) => b.avg - a.avg),
    luck: R.map(p => ({ n: p.n, wins: p.wins, luck: p.luck, d: p.wins - p.luck })).sort((a, b) => b.d - a.d),
    boss: boss?.n, away: away.length, awayTop: Object.entries(A).map(([n, p]) => ({ n, wins: p.wins, of: p.games.length })).filter(x => x.wins).sort((a, b) => b.wins - a.wins),
    sizes, win,
    podium: R.map(p => ({ n: p.n, one: p.wins / p.games.length, two: p.games.filter(x => !x.win && x.place <= 2).length / p.games.length, last: p.last / p.games.length })).sort((a, b) => (b.one + b.two) - (a.one + a.two))
  };
}
