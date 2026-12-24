import * as db from './data.js';
import { makeIsland } from './island.js?v=4';
import * as X from './stats.js?v=4';

const $ = id => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const num = x => Number.isInteger(x) ? x : +x.toFixed(2);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);
const ordinal = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const piece = (n, city) => `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="${city
  ? 'M5 42V18L15 7l10 11v7h18v17z' : 'M8 42V21L24 7l16 14v21z'}" fill="${db.color(n)}" stroke="#14323d" stroke-width="3" stroke-linejoin="round"/></svg>`;
const face = n => db.photo(n) ? `<span class="av" style="--p:${db.color(n)}"><img src="${db.photo(n)}" alt=""></span>` : piece(n);
const inkOn = hex => { const [r, g, b] = [1, 3, 5].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2); return .21 * r + .72 * g + .07 * b > .24 ? '#14323d' : '#fff'; };

const ROUNDS = 50, REGULAR = 20; // rounds in a league, games before a drop-in counts as a regular
let G = [], S = {}, L = [], island, at = -1, fresh = null;

function tally(games) {
  const T = {};
  games.forEach(g => { for (const n in g.scores) {
    const s = T[n] ||= { n, wins: 0, games: 0, pts: 0, best: 0, last: [], titles: 0 }, w = g.winners.includes(n);
    s.games++; s.pts += g.scores[n]; s.wins += w; s.best = Math.max(s.best, g.scores[n]); s.last.push(w);
  } });
  for (const n in T) { const s = T[n]; s.rate = s.wins / s.games; s.avg = s.pts / s.games; }
  return T;
}
function crunch() {
  G = db.games(); S = tally(G); L = [];
  for (let i = 0; i < G.length; i += ROUNDS) {
    const games = G.slice(i, i + ROUNDS), t = Object.values(tally(games)).sort((a, b) => b.avg - a.avg), done = games.length === ROUNDS;
    const table = [...t.filter(s => s.games * 2 >= games.length), ...t.filter(s => s.games * 2 < games.length)];
    table.forEach(s => s.in = s.games * 2 >= games.length);
    const top = table.filter(s => s.in && Math.abs(s.avg - table[0].avg) < 1e-9).map(s => s.n);
    L.push({ no: L.length + 1, games, table, top, done });
    if (done) top.forEach(n => S[n].titles++);
  }
}
const ranked = k => Object.values(S).sort((a, b) => b[k] - a[k] || b.wins - a.wins || b.games - a.games);
const regular = n => (S[n]?.games || 0) >= REGULAR;
const recent = n => G.slice(-30).reduce((a, g) => a + (n in g.scores), 0) + (S[n]?.games || 0) / 1e4;

/* The board */
function hero(newGame) {
  const l = L[at], w = l.table[0];
  $('lead').textContent = l.done ? `${list(l.top)} won league ${l.no}` : `${list(l.top)} ${l.top.length > 1 ? 'lead' : 'leads'} league ${l.no}`;
  $('sub').textContent = `Averaging ${w.avg.toFixed(2)} points. ` + (l.done ? `Games ${l.games[0].no} to ${l.games.at(-1).no}.` : `Round ${l.games.length} of ${ROUNDS}.`);
  const on = l.table.filter(s => s.in).slice(0, 6);
  $('key').innerHTML = on.map(s => `<li><button data-go="player-${esc(s.n)}"><i style="background:${db.color(s.n)}"></i>${esc(s.n)} ${s.avg.toFixed(1)}</button></li>`).join('');
  $('which').textContent = `League ${l.no}`; $('older').disabled = !at; $('newer').disabled = at === L.length - 1;
  const lo = Math.min(...on.map(s => s.avg)) - 1.5, hi = on[0].avg;
  $('eq').innerHTML = on.slice(0, 5).map((s, i) => `<i style="--i:${i};--h:${Math.round((s.avg - lo) / (hi - lo) * 90)};background:${db.color(s.n)}"></i>`).join('');
  island?.setBoard({ key: 'L' + l.no, seed: l.no, players: on.map(s => ({ n: s.n, points: Math.max(2, Math.round(s.avg)) })) }, db.color, newGame);
}
function status1() {
  const s = db.status(), t = s.at && new Date(s.at);
  $('status').textContent = s.waiting ? `${plural(s.waiting, 'game')} not in the sheet yet`
    : s.live ? 'Live from the sheet' : t ? `Sheet as of ${t.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}, ${t.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}` : 'Saved copy of the sheet, 24 Dec 2026';
}
$('older').onclick = () => { at--; hero(); };
$('newer').onclick = () => { at++; hero(); };
$('which').onclick = () => go('league-' + (at + 1));

/* Getting around. Each page has its own address, so the phone's back button works. */
const SECTIONS = ['players', 'leagues', 'duel', 'records', 'fun', 'games'];
const go = h => { if (h) location.hash = h; else { try { history.replaceState(null, '', location.pathname + location.search); } catch { location.hash = 'home'; } route(); } };
let under = false;
function route() {
  let h = ''; try { h = decodeURIComponent(location.hash.slice(1)); } catch {}
  const p = /^player-(.+)$/.exec(h), l = /^league-(\d+)$/.exec(h), detail = p && S[p[1]] ? () => playerPage(p[1]) : l && L[l[1] - 1] ? () => leaguePage(+l[1]) : null;
  const sec = SECTIONS.includes(h), stats = h === 'stats' || sec || (detail && under);
  if (h === 'stats' || sec) under = true; else if (!detail) under = false;
  show($('stats'), stats); show($('detail'), !!detail);
  $('home').inert = stats || !!detail; if (detail) $('stats').inert = true;
  island?.run(!stats && !detail);
  if (stats || detail) { if (step) shut(); }
  if (detail) { detail(); $('detail').scrollTop = 0; $('detail').querySelector('h2').focus({ preventScroll: true }); }
  else if (stats) tab(sec ? h : 'overview');
}
let tabbed = '';
function tab(id) {
  for (const x of $('stats').querySelectorAll('section')) x.classList.toggle('on', x.id === id);
  for (const l of $('tabs').querySelectorAll('a')) l.hash === (id === 'overview' ? '#stats' : '#' + id) ? l.setAttribute('aria-current', 'page') : l.removeAttribute('aria-current');
  if (tabbed !== id) $('stats').scrollTop = 0; tabbed = id;
  if (id === 'overview') draw();
}
function show(el, on) { el.classList.toggle('open', on); el.inert = !on; }
addEventListener('hashchange', route);
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });
$('stat').onclick = () => flood($('stat'));
function flood(from) {
  const b = from.getBoundingClientRect(), s = $('stats').style; s.setProperty('--x', b.left + b.width / 2 + 'px'); s.setProperty('--y', b.top + b.height / 2 + 'px');
  tabbed = ''; go('stats');
}

/* Ranked rows. Bars run from 0 to 12 points, so their lengths can be compared fairly. */
const rankRows = (rows, sub, line) => rows.map((s, i) => `<li><button data-go="player-${esc(s.n)}"><span class="pos">${i + 1}</span>${face(s.n)}<span class="nm">${esc(s.n)}</span><span class="num">${s.avg.toFixed(2)}${sub ? `<small>${sub(s)}</small>` : ''}</span><span class="track" aria-hidden="true"><i style="width:${Math.min(100, s.avg / 12 * 100)}%;background:${db.color(s.n)}"></i></span>${line ? `<span class="ln">${line(s)}</span>` : ''}</button></li>`).join('');

/* Who's best: every game together, or one league at a time */
let scope = 0; // 0 is all games, otherwise a league number
function pickers() {
  if (scope > L.length) scope = 0;
  const btn = (n, t, label) => `<button data-s="${n}" aria-pressed="${n === scope}"${label ? ` aria-label="${label}"` : ''}>${t}</button>`;
  const html = btn(0, 'All games') + '<span>Or pick a league</span><div>' + L.map(x => btn(x.no, x.done ? x.no : `${x.no}<small>now</small>`, `League ${x.no}${x.done ? '' : ', being played now'}`)).join('') + '</div>';
  for (const e of document.querySelectorAll('.scope')) e.innerHTML = html;
}
const scoped = () => ({ l: L[scope - 1], G: L[scope - 1]?.games || G, min: scope ? L[scope - 1].games.length / 2 : REGULAR });
function overview() {
  const l = L[scope - 1], all = ranked('avg'), rows = l ? l.table.filter(s => s.in) : all.filter(s => regular(s.n)), out = l ? l.table.filter(s => !s.in) : all.filter(s => !regular(s.n)), w = rows[0];
  $('nowh').textContent = !l ? `${w.n} is the best overall` : l.done ? `${list(l.top)} won league ${l.no}` : `${list(l.top)} ${l.top.length > 1 ? 'are' : 'is'} winning league ${l.no}`;
  $('nowp').textContent = `${w.n} scores ${w.avg.toFixed(2)} points a game on average and has won ${w.wins} of ${plural(w.games, 'game')}. ` + (!l ? `Counting all ${G.length} games.` : l.done ? '' : l.games.length < ROUNDS ? `${plural(ROUNDS - l.games.length, 'round')} to go.` : '');
  $('now').innerHTML = `<li class="cap" aria-hidden="true"><span>Player</span><span>Average points</span></li>` + rankRows(rows, null, s => `Won ${s.wins} of ${s.games} (${Math.round(s.rate * 100)}%)`);
  $('nown').textContent = 'Ranked by average points.' + (out.length ? ` Not ranked: ${list(out.map(s => s.n))}, who played too few games${l ? ' in this league' : ''}.` : '');
  $('nowmore').hidden = !l; $('nowmore').onclick = () => go('league-' + scope); $('alltime').hidden = !!l;
}
$('stats').addEventListener('click', e => { const b = e.target.closest('.scope button'); if (!b) return; const box = b.closest('.scope'); scope = +b.dataset.s; only = ''; everything(); box.querySelector('[aria-pressed=true]').focus({ preventScroll: true }); if (!scope) draw(); });
const everything = () => { pickers(); overview(); records(); funStats(); };

/* Leagues */
function leagues() {
  const t = ranked('titles').filter(s => s.titles);
  $('titles').innerHTML = t.length ? t.map(s => `<span><b>${esc(s.n)}</b> has won ${s.titles}</span>`).join('') : 'No league has finished yet.';
  $('lglist').innerHTML = [...L].reverse().map(l => {
    const on = l.table.filter(s => s.in);
    return `<div class="lg"><h3>League ${l.no}<small>Games ${l.games[0].no} to ${l.games.at(-1).no}</small></h3>
      <p class="lede">${l.done ? `Won by ${esc(list(l.top))}.` : `Being played now. ${esc(list(l.top))} ${l.top.length > 1 ? 'are' : 'is'} in front after ${plural(l.games.length, 'round')}.`}</p>
      <ol class="rank">${rankRows(on.slice(0, 3), () => 'average')}</ol><button class="mid" data-go="league-${l.no}">Full table and games</button></div>`;
  }).join('');
}

/* Players */
let sortBy = 'wins';
function flip(box, change) {
  const was = new Map([...box.children].map(c => [c.dataset.n, c.getBoundingClientRect()]));
  change(); if (calm) return;
  for (const c of box.children) {
    const a = was.get(c.dataset.n), b = c.getBoundingClientRect(); if (!a) continue; const x = a.left - b.left, y = a.top - b.top;
    if (x || y) c.animate([{ translate: `${x}px ${y}px` }, { translate: '0 0' }], { duration: 650, easing: 'cubic-bezier(.2,1.1,.3,1)' });
  }
}
function roll(el, to, fmt) {
  const from = el._v ?? 0; el._v = to; cancelAnimationFrame(el._r);
  if (calm || from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now(), f = t => { const k = Math.min(1, Math.max(0, (t - t0) / 700)); el.textContent = fmt(k < 1 ? from + (to - from) * (1 - (1 - k) ** 4) : to); if (k < 1) el._r = requestAnimationFrame(f); };
  el._r = requestAnimationFrame(f);
}
const playerRow = (s, k) => `<tr data-n="${esc(s.n)}" data-go="player-${esc(s.n)}"><td><button>${face(s.n)}${esc(s.n)}</button></td>${[['games', s.games], ['wins', s.wins], ['rate', Math.round(s.rate * 100) + '%'], ['avg', s.avg.toFixed(2)]].map(([c, v]) => `<td class="${c === k ? 'hi' : ''}">${v}</td>`).join('')}</tr>`;
function board() {
  const all = ranked(sortBy), box = $('board'), rows = all.filter(s => regular(s.n)), drops = ranked('games').filter(s => !regular(s.n));
  for (const b of $('ptable').querySelectorAll('th button')) { const on = b.dataset.k === sortBy; on ? b.parentNode.setAttribute('aria-sort', 'descending') : b.parentNode.removeAttribute('aria-sort'); }
  if (box.children.length === rows.length && rows.every(s => box.querySelector(`[data-n="${CSS.escape(s.n)}"]`))) flip(box, () => rows.forEach(s => {
    const tr = box.querySelector(`[data-n="${CSS.escape(s.n)}"]`); box.append(tr); [...tr.children].forEach((c, i) => i && c.classList.toggle('hi', ['games', 'wins', 'rate', 'avg'][i - 1] === sortBy));
  })); else box.innerHTML = rows.map(s => playerRow(s, sortBy)).join('');
  $('droph').hidden = $('dropp').hidden = $('dtable').hidden = !drops.length; $('drops').innerHTML = drops.map(s => playerRow(s)).join('');
}
$('ptable').tHead.onclick = e => { const b = e.target.closest('button'); if (b) { sortBy = b.dataset.k; board(); } };

/* One player */
const cols = (a, max, h = 130) => `<div class="cols">${a.map((c, i) => `<span class="${c.faint ? 'faint' : ''}">${c.v ? c.t : ''}<i style="--i:${i};height:${c.v ? Math.max(4, c.v / max * h) : 0}px;${c.v ? '' : 'border-width:0 0 2px'}${c.c ? `;background:${c.c}` : ''}"></i>${c.l}</span>`).join('')}</div>`;
const gameRows = gs => gs.map(g => `<li><span class="no">${g.no}</span><span class="ps">${Object.entries(g.scores).sort((a, b) => b[1] - a[1]).map(([n, v]) =>
  `<span class="${v === g.max ? 'won' : ''}"><i style="background:${db.color(n)}"></i>${esc(n)} ${num(v)}</span>`).join('')}</span>${g.waiting ? '<em>Not in the sheet yet</em>' : ''}</li>`).join('');
const topBar = `<nav class="bar"><button class="mid" id="up">Back</button></nav>`;
function openDetail(c, html) {
  const d = $('detail'); d.style.setProperty('--c', c); d.style.setProperty('--on', inkOn(c)); d.innerHTML = topBar + html;
  $('up').onclick = () => { if (under) go('stats'); else go(''); };
  d.querySelector('h2').tabIndex = -1;
}
function playerPage(n) {
  const s = S[n], mine = G.filter(g => n in g.scores), place = {}, hist = Array(17).fill(0), vs = {};
  let run = 0, road = 0, dry = 0, wait = 0;
  mine.forEach(g => {
    const v = g.scores[n], p = 1 + Object.values(g.scores).filter(x => x > v).length, w = g.winners.includes(n);
    place[p] = (place[p] || 0) + 1; hist[Math.min(16, Math.round(v))]++;
    run = w ? run + 1 : 0; dry = w ? 0 : dry + 1; road = Math.max(road, run); wait = Math.max(wait, dry);
    for (const o in g.scores) if (o !== n) { const r = vs[o] ||= { o, a: 0, b: 0, t: 0 }; v > g.scores[o] ? r.a++ : v < g.scores[o] ? r.b++ : r.t++; }
  });
  const by = L.map(l => { const x = l.table.find(t => t.n === n); return { v: x?.avg || 0, t: x?.avg.toFixed(1), l: l.no, faint: x && !x.in }; });
  const pl = Math.max(4, ...Object.keys(place).map(Number)), best = L.filter(l => l.table.some(t => t.n === n && t.in)).map(l => ({ no: l.no, a: l.table.find(t => t.n === n).avg })).sort((a, b) => b.a - a.a)[0];
  const lo = hist.findIndex(Boolean), hi = hist.findLastIndex(Boolean), rivals = Object.values(vs).sort((a, b) => (b.a + b.b + b.t) - (a.a + a.b + a.t));
  const mineR = held.filter(x => x.who.includes(n) && x.who.length < 4), facts = [], pp = X.people(G)[n], fo = X.fun(G, 1).form.find(x => x.n === n), rv = rivals.filter(r => r.a + r.b >= 15).map(r => ({ ...r, p: r.a / (r.a + r.b) })).sort((a, b) => b.p - a.p);
  if (mine.length >= 10) facts.push(`Averaging ${fo.avg.toFixed(1)} over the last ten games, with ${plural(fo.wins, 'win')}.`);
  if (rv.length > 1) facts.push(`Easiest rival: ${rv[0].o}. Finishes ahead ${Math.round(rv[0].p * 100)}% of the time.`, `Toughest rival: ${rv.at(-1).o}. Finishes ahead only ${Math.round(rv.at(-1).p * 100)}% of the time.`);
  if (regular(n)) { const d = Math.round(pp.wins - pp.luck); facts.push(d ? `${Math.abs(d)} ${d > 0 ? 'more' : 'fewer'} wins than an equal chance at every table would give.` : 'Wins exactly as often as an equal chance would give.'); }
  if (pp.close) facts.push(`${plural(pp.close, 'win')} by a single point.`);
  if (pp.last) facts.push(`Finished last ${plural(pp.last, 'time')}.`);
  openDetail(db.color(n), `<header><div class="in"><h2>${esc(n)}</h2>${db.photo(n) ? face(n) : piece(n, s.wins > 0)}
    <p>${s.titles ? `${plural(s.titles, 'league title')}. ` : ''}${best ? `Best league was ${best.no}, averaging ${best.a.toFixed(2)}.` : `Dropped in for ${plural(s.games, 'game')}.`}</p></div></header>
    <div class="body"><div class="in">
    <div class="four"><div><b>${s.wins}</b>${s.wins === 1 ? 'win' : 'wins'}</div><div><b>${s.avg.toFixed(2)}</b>average points</div><div><b>${Math.round(s.rate * 100)}%</b>of games won</div><div><b>${s.games}</b>${s.games === 1 ? 'game' : 'games'}</div></div>
    ${mineR.length ? `<h3>Records ${esc(n)} holds</h3><ul class="recs">${mineR.map(recCard).join('')}</ul>` : ''}
    ${facts.length ? `<h3>Good to know</h3><ul class="know">${facts.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    <h3>Average points in each league</h3><p class="lede">Leagues 1 to ${L.length}. Taller is better.</p>${cols(by, 13)}${by.some(b => b.faint) ? '<p class="note">Striped means they played too few rounds to be in the running.</p>' : ''}
    <h3>How often they come 1st, 2nd, 3rd</h3><p class="lede">Number of games.</p>${cols(Array.from({ length: pl }, (_, i) => ({ v: place[i + 1] || 0, t: place[i + 1], l: ordinal(i + 1) })), Math.max(...Object.values(place)))}
    <h3>Points they finish on</h3><p class="lede">Number of games ending on each score.</p>${cols(hist.slice(lo, hi + 1).map((v, i) => ({ v, t: v, l: lo + i })), Math.max(...hist))}
    <h3>Streaks</h3><p class="lede">Longest winning run: ${plural(road, 'game')}. Longest wait for a win: ${plural(wait, 'game')}. ${pp.eleven ? `Stuck on 11 while somebody else won: ${plural(pp.eleven, 'time')}.` : ''}</p>
    <h3>Against each player</h3><p class="lede">Games where ${esc(n)} finished ahead, then games where they did.</p><div class="rows">${rivals.map((r, i) => `<button data-go="player-${esc(r.o)}"><span class="who1">${face(r.o)}${esc(r.o)}</span><span class="split" aria-hidden="true"><span style="flex:${r.a || .001};background:${db.color(n)}"></span><span style="flex:${r.b || .001};background:${db.color(r.o)}"></span></span><span class="n">${r.a} to ${r.b}</span></button>`).join('')}</div>
    <h3>Latest games</h3><ol class="ledger">${gameRows(mine.slice(-10).reverse())}</ol>
    </div></div>`);
}

/* One league */
function leaguePage(no) {
  const l = L[no - 1], w = l.table[0], on = l.table.filter(s => s.in);
  // Running average, which is what decides it.
  const W = 340, H = 220, X = i => 26 + i / Math.max(1, l.games.length - 1) * (W - 90), run = on.map(s => { let p = 0, c = 0; return { n: s.n, y: l.games.map(g => s.n in g.scores ? (p += g.scores[s.n], p / ++c) : c ? p / c : null) }; });
  const from = Math.min(5, l.games.length - 1), vals = run.flatMap(r => r.y.slice(from)).filter(v => v != null), lo = Math.floor(Math.min(...vals)), hi = Math.ceil(Math.max(...vals)), Y = v => 8 + (hi - v) / (hi - lo || 1) * (H - 34);
  const tags = run.map(r => ({ n: r.n, y: Y(r.y.at(-1)) })).sort((a, b) => a.y - b.y); tags.forEach((t, i) => { if (i) t.y = Math.max(t.y, tags[i - 1].y + 15); }); const over = tags.at(-1).y - (H - 14); if (over > 0) tags.forEach(t => t.y -= over);
  const high = Math.max(...l.games.map(g => g.max)), hs = l.games.filter(g => g.max === high);
  openDetail('#f3bd33', `<header><div class="in"><h2>League ${no}</h2>${db.photo(l.top[0]) ? face(l.top[0]) : piece(l.top[0], true)}
    <p>${esc(list(l.top))} ${l.done ? 'won it' : l.top.length > 1 ? 'are in front' : 'is in front'}, averaging ${w.avg.toFixed(2)} points. ${l.done ? `Games ${l.games[0].no} to ${l.games.at(-1).no}.` : `Round ${l.games.length} of ${ROUNDS}.`}</p></div></header>
    <div class="body"><div class="in">
    <button class="mid" id="see">See this league's board</button>
    <h3>League table</h3><div class="scroll"><table><thead><tr><th>Player</th><th>Average</th><th>Wins</th><th>Games</th><th>Best</th></tr></thead><tbody>${l.table.map(s =>
      `<tr class="${s.in ? '' : 'few'}"><td><button data-go="player-${esc(s.n)}">${face(s.n)}${esc(s.n)}</button></td><td><b>${s.avg.toFixed(2)}</b></td><td>${s.wins}</td><td>${s.games}</td><td>${num(s.best)}</td></tr>`).join('')}</tbody></table></div>
    ${on.length < l.table.length ? `<p class="note">${esc(list(l.table.filter(s => !s.in).map(s => s.n)))} played fewer than half the rounds, so can't win it.</p>` : ''}
    ${l.games.length > 6 ? `<h3>How the averages changed</h3><p class="lede">Each player's average after every round.</p><svg class="line" viewBox="0 0 ${W} ${H}" role="img" aria-label="Running average points for each player across the league">${Array.from({ length: hi - lo + 1 }, (_, i) => `<path d="M26 ${Y(lo + i)}H${W - 64}" stroke="#14323d24"/><text class="ax" x="18" y="${Y(lo + i) + 5}" text-anchor="end">${lo + i}</text>`).join('')}
      ${run.map(r => { const d = r.y.map((v, i) => i < from || v == null ? '' : `${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).filter(Boolean).join('L'); return `<path d="M${d}" fill="none" stroke="#14323d" stroke-width="2.4" stroke-linejoin="round"/><path d="M${d}" fill="none" stroke="${db.color(r.n)}" stroke-width="1.4" stroke-linejoin="round"/>`; }).join('')}
      ${tags.map(t => `<text x="${W - 58}" y="${t.y + 5}">${esc(t.n)}</text>`).join('')}<text class="ax" x="${X(from)}" y="${H - 4}">Round ${from + 1}</text><text class="ax" x="${W - 64}" y="${H - 4}" text-anchor="end">Round ${l.games.length}</text></svg>` : ''}
    <h3>Highest score</h3><p class="lede">${num(high)} points, ${hs.length > 3 ? `reached ${hs.length} times` : 'by ' + esc(list(hs.map(g => `${g.winners[0]} in game ${g.no}`)))}.</p>
    <h3>Every round</h3><ol class="ledger">${gameRows([...l.games].reverse())}</ol>
    </div></div>`);
  $('see').onclick = () => { at = no - 1; hero(); go(''); };
}

/* Race */
let cum = {}, pos = 0, raf = 0;
const cv = $('chart'), cx = cv.getContext('2d');
function raceData() {
  cum = {}; for (const n in S) { let c = 0; cum[n] = G.map(g => c += g.winners.includes(n)); }
  cv.setAttribute('aria-valuemax', G.length); pos = G.length - 1;
}
function draw() {
  const W = cv.clientWidth, H = cv.clientHeight, d = Math.min(devicePixelRatio, 2); if (!W) return;
  if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
  cx.setTransform(d, 0, 0, d, 0, 0); cx.clearRect(0, 0, W, H);
  const N = Math.max(1, G.length - 1), i = Math.round(pos), who = ranked('wins').map(s => s.n), top = who.slice(0, 5);
  const max = Math.max(...who.map(n => cum[n].at(-1))), A = 30, R = 68, B = 28, T = 14, x = k => A + k / N * (W - A - R), y = v => H - B - v / max * (H - B - T);
  cx.font = '400 13px Rubik'; cx.textBaseline = 'middle'; cx.lineWidth = 1;
  for (let v = 0; v <= max; v += 25) { cx.strokeStyle = '#ffffff24'; cx.beginPath(); cx.moveTo(A, y(v)); cx.lineTo(W - R, y(v)); cx.stroke(); cx.fillStyle = '#ffffffc8'; cx.textAlign = 'right'; cx.fillText(v, A - 6, y(v)); }
  cx.textAlign = 'center'; const every = W < 500 ? 100 : 50;
  for (let g = every; g < G.at(-1).no; g += every) cx.fillText(g, x(G.findIndex(q => q.no >= g)), H - 10);
  const path = (n, a, b) => { cx.beginPath(); for (let k = a; k <= b; k++) k === a ? cx.moveTo(x(k), y(cum[n][k])) : cx.lineTo(x(k), y(cum[n][k])); cx.stroke(); };
  cx.lineJoin = cx.lineCap = 'round';
  [...who].reverse().forEach(n => {
    const dim = !top.includes(n); cx.strokeStyle = db.color(n);
    cx.globalAlpha = .3; cx.lineWidth = dim ? 1 : 1.25; if (i < N) path(n, i, G.length - 1);
    cx.globalAlpha = dim ? .35 : 1; cx.lineWidth = dim ? 1 : 1.75; path(n, 0, i);
  });
  cx.globalAlpha = 1; cx.strokeStyle = '#ffffff90'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(x(i), T); cx.lineTo(x(i), H - B); cx.stroke();
  const tags = top.map(n => ({ n, y: y(cum[n][i]) })).sort((a, b) => a.y - b.y), ty = tags.map(t => t.y);
  for (let k = 1; k < ty.length; k++) ty[k] = Math.max(ty[k], ty[k - 1] + 18);
  for (let k = ty.length - 1, lim = H - B - 6; k >= 0; k--) { ty[k] = Math.min(ty[k], lim); lim = ty[k] - 18; }
  tags.forEach((t, k) => {
    cx.fillStyle = db.color(t.n); cx.strokeStyle = '#0b4560'; cx.lineWidth = 2; cx.beginPath(); cx.arc(x(i), t.y, 4.5, 0, 7); cx.fill(); cx.stroke();
    cx.textAlign = 'left'; cx.font = '500 14px Rubik'; cx.lineWidth = 4; cx.strokeText(t.n, x(i) + 11, ty[k]); cx.fillStyle = '#fff'; cx.fillText(t.n, x(i) + 11, ty[k]);
  });
  const lead = Math.max(...who.map(n => cum[n][i])), ls = who.filter(n => cum[n][i] === lead), txt = `After game ${G[i].no}: ${top.map(n => [n, cum[n][i]]).sort((a, b) => b[1] - a[1]).map(([n, w]) => `${n} ${w}`).join(', ')}.`;
  if ($('when').textContent !== txt) { $('when').textContent = txt; cv.setAttribute('aria-valuenow', i + 1); cv.setAttribute('aria-valuetext', txt); }
}
const lim = v => Math.min(G.length - 1, Math.max(0, v));
const scrub = e => { const b = cv.getBoundingClientRect(); stop(); pos = lim((e.clientX - b.left - 30) / (b.width - 98) * (G.length - 1)); draw(); };
let dragging = false;
cv.addEventListener('pointerdown', e => { dragging = true; try { cv.setPointerCapture(e.pointerId); } catch {} scrub(e); });
cv.addEventListener('pointermove', e => { if (dragging || e.pointerType === 'mouse') scrub(e); });
for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, () => dragging = false);
cv.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1, PageDown: -20, PageUp: 20 }[e.key]; if (d) { e.preventDefault(); stop(); pos = lim(Math.round(pos) + d); draw(); } });
function stop() { cancelAnimationFrame(raf); raf = 0; $('play').textContent = 'Replay from game 1'; }
$('play').onclick = () => {
  if (raf) return stop();
  let p = 0; pos = 0; $('play').textContent = 'Stop';
  const f = t => { p ||= t; pos = lim((t - p) / 9000 * (G.length - 1)); draw(); if (pos < G.length - 1) raf = requestAnimationFrame(f); else stop(); };
  raf = requestAnimationFrame(f);
};
const ro = new ResizeObserver(() => G.length && draw()); ro.observe(cv);

/* Head to head */
let A, B;
function duel() {
  const ps = ranked('wins').map(s => s.n); if (!S[A]) A = ps[0]; if (!S[B] || A === B) B = ps.find(n => n !== A);
  const mk = (box, me, other) => box.innerHTML = ps.map(n => `<button data-n="${esc(n)}" aria-pressed="${n === me}" ${n === other ? 'disabled' : ''}>${face(n)}${esc(n)}</button>`).join('');
  mk($('pa'), A, B); mk($('pb'), B, A);
  let a = 0, b = 0, t = 0; G.forEach(({ scores: s }) => { if (A in s && B in s) s[A] > s[B] ? a++ : s[A] < s[B] ? b++ : t++; });
  roll($('sa'), a, Math.round); roll($('sb'), b, Math.round);
  $('na').textContent = `${A} ahead`; $('nb').textContent = `${B} ahead`;
  $('ta').style.cssText = `background:${db.color(A)};flex:${a || .001} 0 0`; $('tb').style.cssText = `background:${db.color(B)};flex:${b || .001} 0 0`;
  const all = a + b + t;
  $('dueltext').textContent = !all ? `${A} and ${B} have never sat at the same table.` : (a === b ? 'Dead even. ' : `${a > b ? A : B} finishes ahead of ${a > b ? B : A} more often. `) + `They've shared ${plural(all, 'game')}` + (t ? ` and tied ${t}.` : '.');
}
for (const id of ['pa', 'pb']) $(id).onclick = e => { const b = e.target.closest('button'); if (!b) return; id === 'pa' ? A = b.dataset.n : B = b.dataset.n; duel(); $(id).querySelector('[aria-pressed=true]').focus({ preventScroll: true }); };

/* Records */
let only = '', held = [];
const crowd = who => `<span class="crowd">${who.slice(0, 3).map(face).join('')}</span>`;
const recCard = x => `<li>${crowd(x.who)}<div><span class="rt">${esc(x.title)}</span><b>${esc(x.value)}</b><span class="rw">${esc(x.who.length > 4 ? `${x.who.length} players share it` : X.list(x.who))}</span><p>${esc(x.text)}</p>${x.next ? `<p class="nx">Next: ${esc(x.next)}</p>` : ''}</div></li>`;
function records() {
  held = X.records(G, L, REGULAR, true);
  const c = scoped(), all = scope ? X.records(c.G, L, c.min, false) : held, t = {};
  all.forEach(x => x.who.forEach(n => t[n] = (t[n] || 0) + 1));
  if (!t[only]) only = '';
  $('rech').textContent = scope ? `League ${scope} records` : 'All-time records';
  $('holders').innerHTML = Object.entries(t).sort((a, b) => b[1] - a[1]).map(([n, k]) => `<button data-n="${esc(n)}" aria-pressed="${n === only}">${face(n)}<b>${k}</b><span>${esc(n)}</span></button>`).join('');
  const show = all.filter(x => !only || x.who.includes(only));
  $('recs').innerHTML = [...new Set(show.map(x => x.group))].map(g => `<h3>${esc(g)}</h3><ul class="recs">${show.filter(x => x.group === g).map(recCard).join('')}</ul>`).join('');
}
$('holders').onclick = e => { const b = e.target.closest('button'); if (!b) return; only = only === b.dataset.n ? '' : b.dataset.n; records(); [...$('holders').children].find(x => x.dataset.n === b.dataset.n)?.focus({ preventScroll: true }); };

/* Fun stats */
const pct = v => Math.round(v * 100) + '%';
function funStats() {
  const c = scoped(), f = X.fun(c.G, c.min), D = Math.max(1, ...f.luck.map(x => Math.abs(x.d))), W = Object.keys(f.win).map(Number), lo = Math.min(...W), hi = Math.max(...W), who = n => `<span class="who1">${face(n)}${esc(n)}</span>`, open = n => `data-go="player-${esc(n)}"`;
  const hot = f.form[0], mood = d => Math.abs(d) < .25 ? 'about their usual' : `${Math.abs(d).toFixed(1)} ${d > 0 ? 'better' : 'worse'} than usual`;
  $('funs').innerHTML = `<h2>${scope ? `League ${scope}: who's hot` : "Who's hot right now"}</h2>
    <p class="lede">Average points over each player's last ten games${scope ? ' in this league' : ''}. The boxes show where they finished, newest on the right.</p>
    <ul class="form">${f.form.map(x => `<li><button ${open(x.n)}>${who(x.n)}<b>${x.avg.toFixed(1)}</b><span class="mood ${x.diff >= .25 ? 'up' : x.diff <= -.25 ? 'dn' : ''}">${mood(x.diff)}</span><span class="pl" role="img" aria-label="Finishing places: ${x.res.join(', ')}">${x.res.map(p => `<i class="p${Math.min(p, 3)}">${p}</i>`).join('')}</span></button></li>`).join('')}</ul>
    <h3>Skill or luck?</h3>
    <p class="lede">If everyone at the table had an equal chance, how many games would each player have won? This is how far above or below that they are.</p>
    <ul class="luck">${f.luck.map(x => { const d = Math.round(x.d); return `<li><button ${open(x.n)}>${who(x.n)}<span class="mid0" aria-hidden="true"><i style="${x.d < 0 ? 'right' : 'left'}:50%;width:${Math.abs(x.d) / D * 50}%;background:${db.color(x.n)}"></i></span><b>${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d)}</b></button></li>`; }).join('')}</ul>
    ${f.away > 2 && f.awayTop.length ? `<h3>When ${esc(f.boss)} isn't playing</h3><p class="lede">${esc(f.boss)} has the most wins${scope ? ' in this league' : ''}. In the ${f.away} games without ${esc(f.boss)}, these are the winners.</p>
      ${cols(f.awayTop.map(x => ({ v: x.wins, t: x.wins, l: esc(x.n), c: db.color(x.n) })), Math.max(...f.awayTop.map(x => x.wins)), 90)}` : ''}
    ${f.sizes.length ? `<h3>Small table or big table?</h3><p class="lede">Who wins most often, by how many are playing.</p>
      <div class="sizes">${f.sizes.map(z => `<div><h4>${z.k} players <small>${plural(z.games, 'game')}</small></h4>${z.top.map(t => `<button ${open(t.n)}>${who(t.n)}<b>${pct(t.rate)}</b></button>`).join('')}</div>`).join('')}</div>` : ''}
    <h3>First, second or last</h3><p class="lede">How often each player ends up there.</p>
    <table class="tbl"><thead><tr><th>Player</th><th>First</th><th>Second</th><th>Last</th></tr></thead><tbody>${f.podium.map(x => `<tr ${open(x.n)}><td><button>${face(x.n)}${esc(x.n)}</button></td><td class="hi">${pct(x.one)}</td><td>${pct(x.two)}</td><td>${pct(x.last)}</td></tr>`).join('')}</tbody></table>
    <h3>What it takes to win</h3><p class="lede">The winner's score, and how many games ended on it.</p>
    ${cols(Array.from({ length: hi - lo + 1 }, (_, i) => ({ v: f.win[lo + i] || 0, t: f.win[lo + i], l: lo + i, c: '#f3bd33' })), Math.max(...Object.values(f.win)), 120)}`;
}

/* Every game */
let shown = 20;
function ledger() { $('ledger').innerHTML = gameRows(G.slice(-shown).reverse()); $('more').hidden = shown >= G.length; }
$('more').onclick = () => { shown += 40; ledger(); };

/* The questions */
const sheet = $('sheet'), body = $('step');
let step = '', game = {}, added = [], opener;
function open(s) {
  if (sheet.hidden) opener = document.activeElement;
  document.documentElement.classList.add('asking'); sheet.hidden = false; void sheet.offsetHeight; sheet.classList.add('open'); ask(s);
}
function shut() {
  document.documentElement.classList.remove('asking'); sheet.classList.remove('open'); island?.cover(0); step = '';
  setTimeout(() => { if (!step) sheet.hidden = true; }, 340); opener?.focus?.({ preventScroll: true });
}
const cover = () => requestAnimationFrame(() => step && island?.cover(innerWidth >= 760 && innerWidth > innerHeight ? 0 : sheet.offsetHeight));

// Regulars as big pieces, drop-ins as small chips, and a way to add somebody new.
function people(skip, on, tap) {
  const all = [...new Set([...db.names(), ...added])].filter(n => n !== skip).sort((a, b) => recent(b) - recent(a)), press = n => on ? ` aria-pressed="${on.has(n)}"` : '';
  body.innerHTML = `<div class="who">${all.filter(regular).map(n => `<button data-n="${esc(n)}"${press(n)}>${face(n)}${esc(n)}</button>`).join('')}</div>
    <div class="chips">${all.filter(n => !regular(n)).map(n => `<button data-n="${esc(n)}"${press(n)}><i style="background:${tint(n)}"></i>${esc(n)}</button>`).join('')}<button class="new" id="new">New player</button></div>
    <form id="nf" hidden><input id="nn" aria-label="New player's name" placeholder="Name" maxlength="20" autocomplete="off" autocapitalize="words" enterkeyhint="done"><button class="mid">Add</button></form><p class="err" id="ne" role="alert"></p>`;
  body.onclick = e => { const b = e.target.closest('[data-n]'); if (b) tap(b.dataset.n, b); };
  $('new').onclick = () => { $('nf').hidden = false; $('new').hidden = true; $('nn').focus(); cover(); };
  $('nf').onsubmit = e => {
    e.preventDefault(); const n = $('nn').value.trim().replace(/\s+/g, ' '), had = [...db.names(), ...added].find(x => x.toLowerCase() === n.toLowerCase());
    if (!had && !/^[\p{L}\p{N}][\p{L}\p{N} .'-]{0,19}$/u.test(n)) { $('ne').textContent = n ? 'Use letters, numbers and spaces only.' : 'Type a name first.'; return; }
    if (had === skip && skip) { $('ne').textContent = `${had} is already down as the winner.`; return; }
    if (!had) added.push(n); tap(had || n, null);
  };
}
const tint = n => db.names().includes(n) ? db.color(n) : '#fff';

function ask(s) {
  step = s; body.onclick = null; $('back').hidden = !['table', 'points'].includes(s); $('close').textContent = s === 'who' ? 'Just looking' : 'Close';
  if (s === 'who') {
    game = { scores: {}, at: new Set() }; added = []; $('q').textContent = 'Who won?';
    people(null, null, (n, b) => {
      game.win = n; game.scores = { [n]: 12 }; game.at = new Set(Object.keys(G.at(-1)?.scores || {}).filter(x => x !== n && regular(x)));
      b?.setAttribute('aria-pressed', true); setTimeout(() => step === 'who' && ask('table'), calm || !b ? 0 : 240);
    });
  }
  if (s === 'table') {
    $('q').textContent = 'Who else played?';
    people(game.win, game.at, (n, b) => { if (!b) { game.at.add(n); ask('table'); return; } game.at.has(n) ? game.at.delete(n) : game.at.add(n); b.setAttribute('aria-pressed', game.at.has(n)); sync(); });
    body.insertAdjacentHTML('beforeend', '<button class="big" id="next"></button>');
    const sync = () => { const k = game.at.size; $('next').disabled = !k || k > 9; $('next').textContent = !k ? 'Pick at least one' : k > 9 ? 'Ten players at most' : `Score ${k + 1} players`; };
    $('next').onclick = () => ask('points'); sync();
  }
  if (s === 'points') {
    for (const n in game.scores) if (n !== game.win && !game.at.has(n)) delete game.scores[n];
    $('q').textContent = 'First to 12';
    const ps = [game.win, ...[...game.at].sort((a, b) => recent(b) - recent(a))];
    body.innerHTML = ps.map((n, i) => `<div class="pt" data-n="${esc(n)}">${piece(n, !i).replace(/fill="[^"]*"/, `fill="${tint(n)}"`)}<label id="l${i}">${esc(n)}${i ? '' : ', winner'}</label><output></output>
      <div class="trk" role="slider" tabindex="0" aria-labelledby="l${i}" aria-valuemin="${i ? 0 : 3}" aria-valuemax="16" style="--c:${tint(n)}"><span class="goal"></span><span class="rail">${'<i></i>'.repeat(16)}</span></div></div>`).join('') + '<button class="big" id="save"></button>';
    const paint = () => {
      for (const el of body.querySelectorAll('.pt')) {
        const v = game.scores[el.dataset.n], t = el.querySelector('.trk'); el.querySelector('output').textContent = v ?? '–';
        if (v != null) t.setAttribute('aria-valuenow', v); t.setAttribute('aria-valuetext', v ?? 'not set');
        [...t.querySelector('.rail').children].forEach((c, k) => c.className = k < v ? 'on' + (k === v - 1 ? ' tip' : '') : '');
      }
      const left = ps.filter(n => game.scores[n] == null), b = $('save'); b.disabled = !!left.length; b.textContent = left.length ? `Slide ${left.length > 2 ? `${left.length} more scores` : list(left)}` : 'Add to the table';
    };
    const set = (n, v) => {
      v = Math.min(16, Math.max(n === game.win ? 3 : 0, v)); if (n !== game.win) v = Math.min(v, game.scores[game.win] - 1); if (v === game.scores[n]) return;
      game.scores[n] = v; navigator.vibrate?.(4); if (n === game.win) for (const k in game.scores) if (k !== n) game.scores[k] = Math.min(game.scores[k], v - 1); paint();
    };
    for (const el of body.querySelectorAll('.pt')) {
      const t = el.querySelector('.trk'), n = el.dataset.n; let d = false;
      const to = e => { const b = t.getBoundingClientRect(); set(n, Math.ceil((e.clientX - b.left) / b.width * 16)); };
      t.onpointerdown = e => { d = true; try { t.setPointerCapture(e.pointerId); } catch {} }; t.onpointermove = e => d && to(e); t.onpointerup = e => { if (d) to(e); d = false; }; t.onpointercancel = () => d = false;
      t.onkeydown = e => { const k = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (k) { e.preventDefault(); set(n, (game.scores[n] ?? 7) + k); } };
    }
    $('save').onclick = save; paint();
  }
  if (s === 'status') status2();
  sheet.scrollTop = 0; if (s !== 'who' || opener?.id === 'log') $('q').focus({ preventScroll: true }); cover();
}
$('back').onclick = () => ask(step === 'points' ? 'table' : 'who');
$('close').onclick = shut; $('log').onclick = () => open('who'); $('status').onclick = () => open('status');
addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (!champ.hidden) crownDown(); else if (step) shut(); else if ($('detail').classList.contains('open')) $('up').click(); else if ($('stats').classList.contains('open')) go(''); });
let y0 = null;
sheet.addEventListener('pointerdown', e => y0 = e.target.closest('.trk') || sheet.scrollTop > 0 ? null : e.clientY);
sheet.addEventListener('pointerup', e => { if (y0 != null && e.clientY - y0 > 90) shut(); y0 = null; });

function status2() {
  const s = db.status(); $('q').textContent = 'The sheet';
  const read = s.live ? 'Scores are coming straight from the Google Sheet.' : 'The Google Sheet did not answer, so this is the last copy.';
  const write = db.canWrite() ? (s.waiting ? `${plural(s.waiting, 'game')} still to send.` : 'New games are written straight into it.')
    : `Adding games to the sheet isn't switched on yet. Games you log stay on this phone${s.waiting ? ` (${s.waiting} so far)` : ''} and go in once it is.`;
  body.innerHTML = `<p>${read}</p><p>${write}</p><button class="big" id="again">Check again</button>`;
  $('again').onclick = async () => { $('again').disabled = true; $('again').textContent = 'Checking'; await db.flush(); await db.refresh(); if (step === 'status') status2(); };
}
async function save() {
  const scores = { ...game.scores }, win = game.win, leagues = L.length; shut(); fresh = win; at = -1;
  const id = db.add(scores), l = L.at(-1), w = S[win].wins;
  const msg = l.done ? `League ${l.no} is over. ${list(l.top)} won it, averaging ${l.table[0].avg.toFixed(2)}.` : L.length > leagues ? `League ${l.no} is under way. ${win} takes round 1.` : `${win}'s ${ordinal(w)} win, in round ${l.games.length} of league ${l.no}.`;
  toast(msg, 'Undo', async () => toast(await db.undo(id) ? 'Taken off the table.' : 'Could not undo. Clear that row in the sheet.'));
  const err = await db.flush(); if (err) toast(`Saved on this phone, but the sheet said: ${err}`);
}
let tt;
function toast(msg, act, fn) {
  const t = $('toast'); t.textContent = ''; const s = document.createElement('span'); s.textContent = msg; t.append(s);
  if (act) { const b = document.createElement('button'); b.textContent = act; b.onclick = fn; t.append(b); }
  t.classList.add('open'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('open'), act ? 9000 : 5000);
}

/* Who won last, crowned, when the site opens */
const CROWN = '<svg class="crown" viewBox="0 0 120 84" aria-hidden="true"><path d="M12 74L4 22l29 21L60 6l27 37 29-21-8 52z" fill="#f3bd33" stroke="#14323d" stroke-width="5" stroke-linejoin="round"/><path d="M14 62h92" stroke="#14323d" stroke-width="4"/><circle cx="60" cy="52" r="6" fill="#e5342a"/><circle cx="33" cy="55" r="4.500" fill="#2f74ea"/><circle cx="87" cy="55" r="4.500" fill="#36b558"/></svg>';
const champ = $('champ');
let crowned = null;
function fillChamp() {
  const g = G.at(-1), w = g.winners, rest = Object.entries(g.scores).filter(([n]) => !w.includes(n)).sort((a, b) => b[1] - a[1]);
  if (crowned === g.no + w.join()) return; crowned = g.no + w.join();
  champ.style.setProperty('--c', db.color(w[0])); champ.style.setProperty('--on', inkOn(db.color(w[0])));
  $('cf').innerHTML = w.map(n => `<div class="king">${CROWN}${face(n)}</div>`).join('');
  $('cw').textContent = `${list(w)} won the last game`;
  $('cs').textContent = `Game ${g.no}, on ${num(g.max)} points. ` + (w.length === 1 ? `That's win number ${S[w[0]].wins}. ` : '') + (rest.length ? `Beat ${list(rest.map(([n, v]) => `${n} on ${num(v)}`))}.` : '');
}
function crownUp() { fillChamp(); champ.hidden = false; void champ.offsetHeight; champ.classList.add('open'); $('home').inert = true; $('cw').focus({ preventScroll: true }); }
function crownDown() { champ.classList.remove('open'); $('home').inert = false; setTimeout(() => champ.hidden = true, calm ? 0 : 260); }
$('cx').onclick = crownDown; $('cstat').onclick = () => { crownDown(); flood($('cstat')); }; $('clog').onclick = () => { crownDown(); open('who'); };
champ.onclick = e => { if (e.target === champ) crownDown(); };
champ.addEventListener('keydown', e => { if (e.key === 'Tab') { e.preventDefault(); const b = [$('clog'), $('cstat'), $('cx')], i = b.indexOf(document.activeElement); b[(i + (e.shiftKey ? 2 : 1) + (i < 0 && e.shiftKey ? 1 : 0)) % 3].focus(); } });

/* Start */
let seen = '';
function render() {
  const latest = at < 0 || at === L.length - 1; crunch(); if (latest || at >= L.length) at = L.length - 1;
  const sig = JSON.stringify(G.map(g => [g.scores, g.waiting]));
  if (sig !== seen) {
    seen = sig; const f = fresh; fresh = null; $('board').textContent = '';
    hero(f); leagues(); raceData(); draw(); board(); duel(); everything(); ledger();
    if ($('detail').classList.contains('open')) route();
  }
  status1(); if (!champ.hidden) fillChamp();
}
db.onChange(render);
Promise.race([Promise.all(['700 40px Rubik', '500 16px Rubik', '400 16px Rubik'].map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 2500))]).catch(() => {}).then(() => {
  try { island = makeIsland($('sea'), { calm }); } catch { $('sea').hidden = true; } // no WebGL: everything else still works
  window.island = island; render(); route(); db.flush(); db.refresh();
  setTimeout(() => { if (!step && location.hash.length < 2) crownUp(); }, calm ? 200 : 2300);
});
addEventListener('resize', () => step && cover());
setInterval(() => { if (!document.hidden) db.flush().then(() => db.refresh()); }, 15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { db.flush(); db.refresh(); } });
