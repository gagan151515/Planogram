// Better items for the shelves: what to exchange a product for, what fits an empty spot, the suggestions after planning, and what
// all the changes do to the sales. Worked out from the sales list and a few shop rules, no AI service. All limits are GUESSes to adjust with use.
// The yardstick everywhere is sales $ a week in an average store: the last 2 months of every store that sold the item, divided by those stores.
import { P, PIDS, salesRows, salesWeeks, salesWhen, goodsState, state } from './data.js';
import { fits, carried } from './goods.js';
import { SEASONAL } from './suggest.js';
import { kindOf as filedAs, topOf, stackOf } from './autofill.js';
import { rightPlace } from './checks.js';
import { stackFits } from './shelves.js';
import { wideOf } from './flow.js';
import { el, esc, $, $$, dialog, toast } from './util.js';
import { icon } from './icons.js';

const BETTER = 1.5;   // an exchange has to sell this many times as much
const STRONG = 2;     // the same for swapping places with a product at eye level
const PROVEN = 2;     // stores that sell it, before it is suggested. The list to pick from shows all of them
const GAP = 9;        // cm: smaller empty spots are left alone
const MOST = 8;       // suggestions shown of each kind

// ---------- sales ----------
// plu -> { avg ($ a week in an average store), units (the same in units), here: [$ a week per store], stores, recent, no, of (its place in its subcategory) }
export function pacesOf(rows, weeks) {
  const out = new Map(), by = new Map();
  rows.forEach(r => {
    const n = r[4].filter(u => u > 0).length; if (!n) return;
    const sum = l => l.reduce((a, b) => a + b, 0), x = { avg: sum(r[5]) / n / weeks, units: sum(r[4]) / n / weeks, here: r[5].map(v => v / weeks), stores: n, recent: r[6] };
    out.set(r[0], x); const k = r[2] + '|' + r[3]; by.set(k, [...(by.get(k) || []), x]);
  });
  by.forEach(l => l.sort((a, b) => b.avg - a.avg).forEach((x, i) => { x.no = i + 1; x.of = l.length; }));
  return out;
}
let paces = null, from = null;
const paceOf = p => { if (from !== salesRows()) { from = salesRows(); paces = pacesOf(from, salesWeeks()); } return p && paces.get(p.plu); };

// The category an item belongs to. LBoss has some in the wrong one, like a butter under yogurt.
const places = new Map();
const kindOf = p => { const k = filedAs(p), key = p.name + k; if (!places.has(key)) { const to = rightPlace(p.name, p.cat, p.sub); places.set(key, to ? to.replace(' > ', '|') : k); } return places.get(key); };

// Everything that could go on, the best seller first: not placed in this store yet, sold lately, not only for a season.
const pool = (scope, placed) => PIDS.map(id => ({ p: P[id], s: paceOf(P[id]) })).filter(x => x.s && x.s.recent > 0 && fits(x.p, scope) && !placed.has(x.p.id) && !SEASONAL.test(x.p.name)).sort((a, b) => b.s.avg - a.s.avg);
const fitsOn = (p, sh, room, lies) => p.w <= room + .01 && (lies || stackFits(p, sh, 1));
// ids: what stands on these shelves, for the top 10%
const blockOf = (p, sh, room, lies, ids) => { const f = 2 * p.w <= room + .01 && topOf([...ids, p.id]).has(p.id) ? 2 : 1, s = lies ? 1 : stackOf(p, sh); return { id: p.id, f, ...(s > 1 ? { s } : {}) }; };
// Heavy packs (1.5 kg or L and up) belong on the two lowest shelves.
export const heavy = name => { const m = name.match(/([\d.]+)\s*(kg|g|ml|l)\b[^()]*\)\s*$/i), n = +(name.match(/(\d+)\s*(?:ct|pk|pack)\b[^()]*\)\s*$/i) || [])[1] || 1; return !!m && m[1] * n * (/^k?g$|^ml$/i.test(m[2]) && !/^kg$/i.test(m[2]) ? .001 : 1) >= 1.5; };
const lowEnough = (p, sec, i) => i >= sec.shelves.length - 2 || !heavy(p.name);
const nounOf = p => p.name.replace(/\s*\(.*$/, '').toLowerCase().split(' ').pop(); // "… Whipped Cream (225 g)": cream. Yogurt for yogurt, so buttermilk isn't dropped for milk
// What belongs next to it: the same shelf, else the same section.
const kindsAt = (sec, i) => { const of = l => new Set(l.flatMap(sh => sh.blocks.map(b => P[b.id]).filter(Boolean).map(kindOf))); const on = of([sec.shelves[i]]); return on.size ? on : of(sec.shelves); };

// ---------- the suggestions ----------
// secs: the shelves. c: { scope(i), lies(i), placed: Set, store, eye(sec), gap(si, i) }. Returns { change, fill, move, more, less }, most sales first. more, less: to2 = the facings they should get.
export function reviewOf(secs, c) {
  const pools = new Map(), poolAt = i => { const k = c.scope(i); if (!pools.has(k)) pools.set(k, pool(k, c.placed)); return pools.get(k); };
  const all = secs.flatMap((sec, si) => sec.shelves.flatMap((sh, i) => sh.blocks.map((b, bi) => { const p = P[b.id], s = paceOf(p); return { si, i, bi, b, p, s, sh, sec, worth: s ? Math.max(s.avg, s.here[c.store]) : 0 }; }))).filter(x => x.p);
  const ids = all.map(x => x.b.id), top2 = topOf(ids), most = id => (top2.has(id) ? 2 : 1), but = x => ids.filter(id => id !== x.p.id);
  const used = new Set(), change = [], fill = [], move = [];
  all.slice().sort((a, b) => a.worth - b.worth).forEach(x => { // the weakest gets the best one
    const room = c.gap(x.si, x.i) + x.p.w * x.b.f, k = kindOf(x.p);
    const to = poolAt(x.i).find(o => nounOf(o.p) === nounOf(x.p) && o.s.stores >= PROVEN && lowEnough(o.p, x.sec, x.i) && !used.has(o.p.id) && kindOf(o.p) === k && o.s.avg >= Math.max(1, x.worth * BETTER) && (!(o.s.here[c.store] > 0) || o.s.here[c.store] > x.worth) && fitsOn(o.p, x.sh, room, c.lies(x.i)));
    if (to) { used.add(to.p.id); change.push({ ...x, to: to.p, ts: to.s, gain: to.s.avg - (x.s ? x.s.avg : 0), block: blockOf(to.p, x.sh, room, c.lies(x.i), but(x)) }); }
    else if (!x.s) change.push({ ...x, to: null, gain: 0 });
  });
  secs.forEach((sec, si) => sec.shelves.forEach((sh, i) => {
    const room = c.gap(si, i); if (room < GAP) return;
    const kinds = kindsAt(sec, i), ok = o => o.s.stores >= PROVEN && lowEnough(o.p, sec, i) && !used.has(o.p.id) && fitsOn(o.p, sh, room, c.lies(i)), to = poolAt(i).find(o => (!kinds.size || kinds.has(kindOf(o.p))) && ok(o));
    if (to) { used.add(to.p.id); fill.push({ si, i, bi: sh.blocks.length, room, to: to.p, ts: to.s, gain: to.s.avg, block: blockOf(to.p, sh, room, c.lies(i), ids) }); }
  }));
  // Eye level is for what sells: the strongest product elsewhere in the section and the weakest at eye level, of the same kind, swap places.
  secs.forEach((sec, si) => {
    const eye = c.eye(sec), mine = all.filter(x => x.si === si && x.s), low = mine.filter(x => eye.includes(x.i)).sort((a, b) => a.worth - b.worth), high = mine.filter(x => !eye.includes(x.i)).sort((a, b) => b.worth - a.worth);
    const goes = (x, y) => { const room = c.gap(y.si, y.i) + y.p.w * y.b.f; return fitsOn(x.p, y.sh, room, c.lies(y.i)) ? Math.min(x.b.f, Math.floor((room + .01) / x.p.w)) : 0; };
    for (const x of high) { const y = low.find(q => lowEnough(x.p, sec, q.i) && c.scope(q.i) === c.scope(x.i) && kindOf(q.p) === kindOf(x.p) && x.worth >= STRONG * q.worth && goes(x, q) && goes(q, x)); if (y) { move.push({ ...x, y, f: goes(x, y), yf: goes(y, x), gain: x.worth - y.worth }); break; } }
  });
  const rest = secs.map((sec, si) => sec.shelves.map((sh, i) => c.gap(si, i)));
  const more = all.filter(x => x.b.f < most(x.p.id)).sort((a, b) => b.worth - a.worth).filter(x => x.p.w <= rest[x.si][x.i] + .01 && (rest[x.si][x.i] -= x.p.w, true));
  const less = all.filter(x => x.b.f > most(x.p.id)).sort((a, b) => b.b.f - a.b.f || a.worth - b.worth);
  const top = l => l.sort((a, b) => b.gain - a.gain || (b.s ? 1 : 0) - (a.s ? 1 : 0));
  [...more, ...less].forEach(x => { x.to2 = most(x.p.id); });
  return { change: top(change), fill: top(fill), move: top(move), more, less };
}

// ---------- sales lost and gained ----------
// was, now: Sets of product ids. pairs: [[out, in]] as they were exchanged. Returns { rows: [{ out, in, lost, gain }], lost, gain }.
export function reportOf(was, now, pairs, worth) {
  const outs = new Set([...was].filter(id => !now.has(id))), ins = [...now].filter(id => !was.has(id)), back = new Map(pairs.map(([o, i]) => [i, o])), rows = [];
  ins.forEach(id => { // A for B, then B for C: that is A for C
    let o = back.get(id), n = 0; while (o && !was.has(o) && n++ < 50) o = back.get(o);
    if (outs.has(o)) outs.delete(o); else o = null;
    rows.push({ out: o, in: id, lost: o ? worth(o) : 0, gain: worth(id) });
  });
  outs.forEach(id => rows.push({ out: id, in: null, lost: worth(id), gain: 0 }));
  rows.sort((a, b) => (b.gain - b.lost) - (a.gain - a.lost));
  return { rows, lost: rows.reduce((t, r) => t + r.lost, 0), gain: rows.reduce((t, r) => t + r.gain, 0) };
}
const idsIn = secs => new Set(secs.flatMap(s => s.shelves.flatMap(sh => sh.blocks.map(b => b.id))));
// Where the counting started, for each shelf address. shortcut: forgotten when the page is loaded again, keep it on the planogram if staff want it for longer.
const starts = new Map();

// ---------- how it looks ----------
const usd = v => '$' + (v >= 10 || v === 0 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString('en');
const pic = p => (p ? `<img src="${p.src}" alt="" decoding="sync">` : '<i class="bt-none"></i>');
const listed = (p, store) => (carried(p, store) ? '<span class="bt-tag on">Listed here</span>' : '<span class="bt-tag">Not listed here</span>');
const hereOf = (p, s, store) => (carried(p, store) ? `${usd(s.here[store])} here, sold in ${s.stores} of ${s.here.length} stores` : `sold in ${s.stores} other store${s.stores > 1 ? 's' : ''}`);
const said = (p, s, store) => (s ? `${usd(s.avg)} a week in an average store, ${hereOf(p, s, store)}. No. ${s.no} of ${s.of} in ${esc(p.sub || p.cat)}` : 'No sales in any store in the last 2 months');
const HOW = () => `<b>How this works</b><p>Items are ranked by <b>sales $ a week in an average store</b>: the ${esc(salesWhen())}, from every store that sold the item, divided by the number of those stores.</p>
  <p>Only items that fit the space, belong on these shelves, sold last month and have no place in this store yet are offered. Seasonal items are left out.</p><p>What a new item will sell in this store is an <b>estimate</b>.</p>`;
export const help = '<button class="bt-q" data-how aria-label="How this works" aria-expanded="false" title="How this works">?</button>';
export const bindHelp = box => $('[data-how]', box).addEventListener('click', e => { const h = $('.bt-how', box); h.hidden = !h.hidden; e.currentTarget.setAttribute('aria-expanded', !h.hidden); });

let close = () => {};
// How the list is ranked. The choice stays until the page is loaded again.
const RANKS = { like: 'Most alike', cat: 'Best in category' };
let picked = 'like';
// The list beside a product (swap: true) or an empty spot (gone: the product that was just taken off it, if any).
export function showBetter(ed, cfg, at, { swap, gone } = {}) {
  close();
  const c = cfg.better, sec = cfg.getSecs()[at.si], sh = sec.shelves[at.i], b = swap && sh.blocks[at.bi], old = b ? P[b.id] : null, lies = !!(cfg.lies && cfg.lies(at.i)), ids = [...idsIn(cfg.getSecs())].filter(id => !old || id !== old.id);
  const room = ed.gap(at.si, at.i) + (old ? old.w * b.f : 0), store = cfg.store, like = old || gone, s0 = paceOf(like);
  if (goodsState !== 'ready' || !salesRows().length) { if (!gone) toast('The sales have not loaded yet. Try again in a moment', 'ac'); return; }
  if (!old && room < 4) { if (!gone) toast('This shelf is full. Click a product to exchange it'); return; }
  const taken = c.placed(); if (gone) taken.add(gone.id);
  const kinds = like ? new Set([kindOf(like)]) : kindsAt(sec, at.i), sc = c.scope(at.i), ok = pool(like && sc === 'cooler' && fits(like, 'drinks') ? 'drinks' : sc, taken).filter(o => fitsOn(o.p, sh, room, lies));
  const first = o => (like && nounOf(o.p) === nounOf(like) ? 2 : 0) + (o.s.stores >= PROVEN); // yogurt for yogurt, then what sells in more than one store
  const mine = kinds.size ? ok.filter(o => kinds.has(kindOf(o.p))) : ok, alike = mine.slice().sort((a, b) => first(b) - first(a)), name = [...kinds].map(k => k.split('|').pop()).join(', ');
  const rank = () => (like ? picked : 'cat');
  let n = 5;
  const box = el(`<div class="card bt" role="dialog" aria-label="${old ? 'Exchange ' + esc(old.name) : 'What fits here'}"><div class="sl-hd"><b>${old ? 'Exchange' : gone ? 'Fill the empty space' : 'What fits here'}</b><span>${help}<button data-x aria-label="Close">${icon('x')}</button></span></div>
    <div class="bt-how" hidden>${HOW()}</div>
    ${like ? `<div class="bt-now">${pic(like)}<div><small>${old ? 'On the shelf now' : 'Taken off'}</small><b>${esc(like.name)}</b><span>${said(like, s0, store)}</span></div></div>` : ''}
    <div class="mut">${Math.floor(room)} cm of space. <span data-say></span></div>${like ? `<div class="bt-rank"><div class="seg-tg" role="group" aria-label="How to rank">${Object.keys(RANKS).map(k => `<button data-rank="${k}">${RANKS[k]}</button>`).join('')}</div><button class="bt-q" data-why aria-label="What do these mean?" aria-expanded="false" title="What do these mean?">?</button></div>
    <div class="bt-how" data-means hidden><p><b>${RANKS.like}:</b> the same type of item first, such as yogurt for yogurt or butter for butter. The best seller of that type is on top. Then the rest of the category.</p><p><b>${RANKS.cat}:</b> everything in ${esc(name)}, whatever type it is, the best seller on top.</p><p>Both show only items from ${esc(name)} that fit this space.</p></div>` : ''}${old && s0 && mine.length && !mine.some(o => o.s.avg > s0.avg) ? '<div class="sl-best">Keep it: nothing that fits here sells more.</div>' : ''}<div class="bt-list"></div></div>`);
  const row = o => { const d = o.s.avg - (s0 ? s0.avg : 0), f = blockOf(o.p, sh, room, lies, ids).f; return `<div class="bt-row">${pic(o.p)}<div><b>${esc(o.p.name)}</b><span>${hereOf(o.p, o.s, store)} · No. ${o.s.no} of ${o.s.of} in ${esc(o.p.sub || o.p.cat)}</span>${listed(o.p, store)}</div><div class="bt-n"><b>${usd(o.s.avg)}</b><small>a week, average</small>${like ? `<em class="${d < 0 ? 'dn' : 'up'}">${d < 0 ? '−' : '+'}${usd(Math.abs(d))}</em>` : ''}</div><button class="pill sm" data-put="${o.p.id}" title="Goes on with ${f} facing${f > 1 ? 's' : ''}">${old ? 'Exchange' : 'Add'}</button></div>`; };
  const draw = () => {
    const k = rank(), list = $('.bt-list', box), a = (k === 'cat' ? mine : alike).slice(0, n);
    $('[data-say]', box).textContent = !name ? 'Best sellers that fit:' : k === 'like' ? `The same type of item first, only from ${name}:` : `Best sellers in ${name}:`;
    $$('[data-rank]', box).forEach(x => { const on = x.dataset.rank === k; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
    list.innerHTML = (a.map(row).join('') || `<p class="mut">Nothing to offer. Every other item ${name ? `from ${esc(name)} ` : ''}that fits and still sells already has a place in this store.</p>`) + (mine.length > n ? '<button class="pill sm" data-more>Show more</button>' : '');
  };
  draw(); bindHelp(box);
  document.body.appendChild(box);
  // beside the spot, so the spot itself stays in sight
  const spot = $(old ? `.blk[data-key="${at.si}:${at.i}:${at.bi}"]` : `.shf[data-loc="${at.si}:${at.i}"]`, cfg.root), r = spot.getBoundingClientRect(), w = box.offsetWidth;
  if (old) spot.classList.add('hint');
  box.style.left = Math.max(80, r.right + 14 + w < innerWidth ? r.right + 14 : r.left - w - 14) + 'px';
  const settle = () => { box.style.top = Math.max(8, Math.min(innerHeight - box.offsetHeight - 8, r.top - 60)) + 'px'; }; // again when it gets longer, or its end is below the screen
  settle(); $('[data-how]', box).addEventListener('click', settle);
  if (like) $('[data-why]', box).addEventListener('click', e => { const h = $('[data-means]', box); h.hidden = !h.hidden; e.currentTarget.setAttribute('aria-expanded', !h.hidden); settle(); });
  const off = e => { if (e.type === 'keydown' ? e.key === 'Escape' : !box.contains(e.target)) close(); }, evs = ['pointerdown', 'keydown', 'wheel', 'hashchange'];
  close = () => { box.remove(); spot.classList.remove('hint'); evs.forEach(k => removeEventListener(k, off, true)); close = () => {}; };
  evs.forEach(k => addEventListener(k, off, true));
  box.addEventListener('click', e => {
    if (e.target.closest('[data-x]')) return close();
    if (e.target.closest('[data-more]')) { n += 15; draw(); return settle(); }
    const by = e.target.closest('[data-rank]'); if (by) { picked = by.dataset.rank; n = 5; draw(); $('.bt-list', box).scrollTop = 0; return settle(); }
    const go = e.target.closest('[data-put]'); if (!go) return;
    const p = P[go.dataset.put]; close();
    exchange(ed, c, at, old, blockOf(p, sh, room, lies, ids), gone);
  });
}
function exchange(ed, c, at, old, block, gone) {
  c.start(); if (old || gone) c.pairs().push([(old || gone).id, block.id]);
  ed.put(at, block, !!old);
  toast(`${old ? `Exchanged for ${P[block.id].name}` : `Added ${P[block.id].name}`}. Undo brings it back`);
}

// The step after planning: a panel beside the shelves. o: { ed, cfg, eye(sec), where(si, i), title }. Returns { open(), refresh() }.
export function betterPanel(node, { ed, cfg, eye, where, title }) {
  const c = cfg.better, store = cfg.store, hidden = new Set(), wide = new Set(), key = location.hash;
  c.start = () => { if (!starts.has(key)) starts.set(key, { was: idsIn(cfg.getSecs()), pairs: [] }); };
  c.pairs = () => starts.get(key).pairs;
  c.restart = () => { starts.delete(key); if (on) c.start(); };
  let on = false, box = null, now = null;
  const setOn = v => { on = v; node.classList.toggle('better-on', v); $('[data-better]', node).setAttribute('aria-pressed', v); if (!v && box) { box.remove(); box = null; } dispatchEvent(new Event('resize')); if (v) { c.start(); draw(); } };
  const find = () => reviewOf(cfg.getSecs(), { scope: c.scope, lies: i => !!(cfg.lies && cfg.lies(i)), placed: c.placed(), store, eye, gap: ed.gap });
  const ref = x => `data-at="${x.si}:${x.i}:${x.bi}"`;
  const report = () => { const s = starts.get(key), w = id => { const x = paceOf(P[id]); return x ? x.avg : 0; }; return reportOf(s.was, idsIn(cfg.getSecs()), s.pairs, w); };
  const net = r => `<em class="${r.gain < r.lost ? 'dn' : 'up'}">${r.gain < r.lost ? '−' : '+'}${usd(Math.abs(r.gain - r.lost))}</em>`;
  const id = x => (x.to ? `${x.p ? x.p.id : `${x.si}:${x.i}`}>${x.to.id}` : x.y ? `${x.p.id}^${x.y.p.id}` : x.p.id);
  const ROW = {
    change: x => x.to ? `<div class="bt-pair">${pic(x.p)}${icon('arrow-right')}${pic(x.to)}</div><div><b>${esc(x.to.name)}</b> <span>instead of</span> <b>${esc(x.p.name)}</b><span>${usd(x.ts.avg)} a week in an average store (${x.ts.stores} sell it), now ${x.s ? `${usd(x.s.avg)}${x.s.here[store] > 0 ? ` (${usd(x.s.here[store])} here)` : ''}` : 'no sales'}. ${where(x.si, x.i)}</span>${listed(x.to, store)}</div>`
      : `<div class="bt-pair">${pic(x.p)}</div><div><b>${esc(x.p.name)}</b><span>No sales in any store in the last 2 months, and nothing better of its kind is left. ${where(x.si, x.i)}</span></div>`,
    fill: x => `<div class="bt-pair">${pic(x.to)}</div><div><b>${esc(x.to.name)}</b><span>${Math.floor(x.room)} cm is empty on ${where(x.si, x.i)}. It sells ${usd(x.ts.avg)} a week in an average store, No. ${x.ts.no} of ${x.ts.of} in ${esc(x.to.sub || x.to.cat)}</span>${listed(x.to, store)}</div>`,
    move: x => `<div class="bt-pair">${pic(x.p)}${icon('arrow-left-right')}${pic(x.y.p)}</div><div><b>${esc(x.p.name)}</b> <span>to eye level, in the place of</span> <b>${esc(x.y.p.name)}</b><span>It sells ${usd(x.worth)} a week, the other ${usd(x.y.worth)}. ${where(x.si, x.i)} to shelf ${x.y.i + 1}</span></div>`,
  };
  const HEAD = { change: ['Exchange', 'Slow items, and a better seller of the same kind'], fill: ['Fill empty space', 'The best seller that fits next to what is there'], move: ['Swap places', 'Best sellers belong at eye level'] };
  const DO = { change: x => (x.to ? 'Exchange' : 'Take off'), fill: () => 'Add', move: () => 'Swap' };
  function draw() {
    if (!on) return;
    if (!box) { box = el('<aside class="card bt-side" aria-label="Suggestions"></aside>'); node.appendChild(box); box.addEventListener('click', click); ['pointerover', 'pointerout'].forEach(k => box.addEventListener(k, point)); }
    const top = $('.bt-body', box) ? $('.bt-body', box).scrollTop : 0, open = $('.bt-how', box) && !$('.bt-how', box).hidden;
    if (goodsState !== 'ready' || !salesRows().length) { box.innerHTML = '<p class="mut">The sales have not loaded yet.</p>'; return; }
    now = find(); Object.keys(ROW).forEach(g => { now[g] = now[g].filter(x => !hidden.has(id(x))); });
    const r = report(), n = Object.keys(ROW).reduce((t, g) => t + now[g].length, 0) + !!now.less.length + !!now.more.length;
    const seen = new Set($$('details[open]', box).map(x => x.dataset.of));
    const face = (x, g, k) => `<div class="bt-sug bt-face" data-g="${g}" data-k="${k}" ${ref(x)}>${pic(x.p)}<div><b>${esc(x.p.name)}</b><span>${x.s ? `${usd(x.s.avg)} a week in an average store, No. ${x.s.no} of ${x.s.of} in ${esc(x.p.sub || x.p.cat)}` : 'No sales in any store in the last 2 months'}. ${where(x.si, x.i)}</span></div><b class="bt-to">${x.b.f} to ${x.to2}</b></div>`;
    const bulk = (g, t, why, does) => (now[g].length ? `<div class="bt-sug bt-bulk"><div><b>${t}</b><span>${why}</span></div><div class="bt-do"><button class="pill sm" data-all="${g}">${does}</button></div><details data-of="${g}" ${seen.has(g) ? 'open' : ''}><summary>See which item${now[g].length > 1 ? 's' : ''}</summary>${now[g].map((x, k) => face(x, g, k)).join('')}</details></div>` : ''), s = l => (l.length > 1 ? 's' : '');
    box.innerHTML = `<div class="sl-hd"><b class="bt-ttl">Suggestions <i>${n}</i></b><span>${help}<button data-x aria-label="Close">${icon('x')}</button></span></div><div class="bt-how" ${open ? '' : 'hidden'}>${HOW()}<p>Then the shop rules: best sellers at eye level, heavy packs on the two lowest shelves, 2 facings for the top 10% of each category and 1 for all others, no empty shelf. Only items that sell in at least ${PROVEN} stores are suggested by themselves.</p></div>
      <div class="bt-body">${Object.keys(ROW).map(g => (now[g].length ? `<h4>${HEAD[g][0]} <i>${now[g].length}</i></h4><small>${HEAD[g][1]}</small>` + now[g].slice(0, wide.has(g) ? 999 : MOST).map((x, k) => `<div class="bt-sug" data-g="${g}" data-k="${k}" ${ref(x)}${x.y ? ` data-at2="${x.y.si}:${x.y.i}:${x.y.bi}"` : ''}>${ROW[g](x)}<div class="bt-do"><button class="pill sm" data-do>${DO[g](x)}</button>${g === 'move' ? '' : '<button class="bt-l" data-other>Other items</button>'}<button class="bt-l" data-hide>No thanks</button>${x.to ? `<span class="bt-n"><em class="${x.gain < 0 ? 'dn' : 'up'}">${x.gain < 0 ? '−' : '+'}${usd(Math.abs(x.gain))}</em><small>a week, average</small></span>` : ''}</div></div>`).join('') + (now[g].length > MOST && !wide.has(g) ? `<button class="bt-l" data-all-of="${g}">Show all ${now[g].length}</button>` : '') : '')).join('')}
      ${now.less.length || now.more.length ? '<h4>Facings</h4><small>How many of an item stand side by side. On these shelves the top 10% of each category get 2, all others 1</small>' : ''}${bulk('more', `${now.more.length} top seller${s(now.more)} with only 1 facing`, 'In the top 10% of its category on these shelves, and there is room on the shelf for a second one', 'Give 2 facings')}${bulk('less', `${now.less.length} item${s(now.less)} with more facings than the rule`, 'Fewer facings make room for other items', 'Set to the rule')}
      ${n ? '' : `<p class="mut">Nothing to change. These shelves hold the best sellers that fit.</p>`}</div>
      <button class="bt-sum" data-report><span>Your changes: ${r.rows.length} item${r.rows.length === 1 ? '' : 's'}</span><span>${net(r)} a week, estimate</span>${icon('arrow-right')}</button>`;
    bindHelp(box); $('.bt-body', box).scrollTop = top;
  }
  const blk = k => k && $(`.blk[data-key="${k}"]`, node);
  function point(e) { // the products a suggestion is about light up on the shelves
    const x = e.target.closest('.bt-sug[data-at]'); $$('.hint', node).forEach(b => b.classList.remove('hint'));
    if (!x || e.type === 'pointerout') return;
    const b = blk(x.dataset.at) || $(`.shf[data-loc="${x.dataset.at.split(':').slice(0, 2).join(':')}"]`, node), b2 = blk(x.dataset.at2);
    [b, b2].forEach(q => q && q.classList.add('hint'));
  }
  function click(e) {
    const t = q => e.target.closest(q), card = t('.bt-sug'), x = card && card.dataset.g ? now[card.dataset.g][+card.dataset.k] : null;
    if (t('[data-x]')) setOn(false);
    else if (t('[data-report]')) showReport();
    else if (t('[data-all-of]')) { wide.add(t('[data-all-of]').dataset.allOf); draw(); }
    else if (t('[data-all]')) { const g = t('[data-all]').dataset.all, l = now[g]; c.start(); ed.edit(() => l.forEach(q => { const keep = ed.hold(q.si, q.i); q.b.f = q.to2; keep(); })); toast(`Facings changed on ${l.length} item${l.length > 1 ? 's' : ''}. Undo brings them back`); }
    else if (x && t('[data-hide]')) { hidden.add(id(x)); draw(); }
    else if (x && t('[data-other]')) showBetter(ed, cfg, x, x.p ? { swap: true } : {});
    else if (x && t('[data-do]')) {
      if (x.y) { ed.edit(() => { const { y } = x, keep = [ed.hold(x.si, x.i), ed.hold(y.si, y.i)], put = (a, q, f) => { const n = { id: q.id, f }; const s = cfg.lies && cfg.lies(a.i) ? 1 : stackOf(P[q.id], a.sh); if (s > 1) n.s = s; a.sh.blocks[a.bi] = n; }, [p, o] = [x.b, y.b]; put(x, o, x.yf); put(y, p, x.f); keep.forEach(k => k()); }); toast('Swapped places. Undo brings it back'); }
      else if (x.to) exchange(ed, c, x, x.p, x.block);
      else { c.start(); ed.edit(() => { const keep = ed.hold(x.si, x.i); x.sh.blocks.splice(x.bi, 1); keep(); }); toast('Taken off. Undo brings it back'); }
    }
    else if (x) { const b = blk(card.dataset.at); if (b) b.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); }
  }
  // Sales lost against sales gained by everything that was exchanged, added or taken off.
  function showReport() {
    c.start(); const r = report(), news = r.rows.filter(x => x.in && !carried(P[x.in], store)).length, gone = r.rows.filter(x => x.out && carried(P[x.out], store)).length;
    const cell = (q, v, sign) => { if (!q) return '<td class="none" colspan="2">–</td>'; const p = P[q], s = paceOf(p); return `<td><div class="bt-it">${pic(p)}<div><b>${esc(p.name)}</b><span>PLU ${esc(p.plu || '–')} · ${s && carried(p, store) ? `${usd(s.here[store])} a week here` : s ? `sold in ${s.stores} store${s.stores > 1 ? 's' : ''}` : 'no sales'}</span>${listed(p, store)}</div></div></td><td class="num">${v ? sign + usd(v) : usd(0)}</td>`; };
    dialog(`<div class="sl-hd"><h2>Sales lost and gained</h2>${help}</div><div class="mut">${esc(title)}, ${esc(state().stores[store].name)}. Dollars a week, average sales per store (${esc(salesWhen())})</div>
      <div class="bt-how" hidden><b>How this is worked out</b><p><b>Lost</b> is what the items you took off sell a week in an average store. <b>Gained</b> is the same for the items you put on. Both use every store that sold the item.</p><p>It is an estimate. Some shoppers of an item you take off will buy one next to it, and a new item takes some sales from the items around it, so the real change is usually smaller. Facings and moving items to eye level are not counted.</p></div>
      <div class="bt-tiles"><div><b class="dn">${r.lost ? '−' : ''}${usd(r.lost)}</b><span>sales lost</span></div><div><b class="up">${r.gain ? '+' : ''}${usd(r.gain)}</b><span>sales gained</span></div><div class="net"><b>${net(r)}</b><span>difference a week, estimate</span></div></div>
      ${r.rows.length ? `<div class="mut">${news} new listing${news === 1 ? '' : 's'} for this store · ${gone} listed item${gone === 1 ? '' : 's'} taken off</div><div class="bt-tab"><table><thead><tr><th>Taken off</th><th class="num">Lost</th><th>Put on</th><th class="num">Gained</th><th class="num">Difference</th></tr></thead><tbody>${r.rows.map(x => `<tr>${cell(x.out, x.lost, '−')}${cell(x.in, x.gain, '+')}<td class="num">${net(x)}</td></tr>`).join('')}</tbody></table></div>` : '<p style="margin:18px 0">No items were exchanged, added or taken off yet.</p>'}
      <div class="foot"><button class="pill flat" data-zero ${r.rows.length ? '' : 'disabled'}>Start counting from here</button><button class="pill ac" data-ok>Close</button></div>`, (d, shut) => {
      d.classList.add('bt-dlg'); bindHelp(d);
      $('[data-ok]', d).addEventListener('click', shut); $('[data-zero]', d).addEventListener('click', () => { starts.delete(key); c.start(); draw(); shut(); });
    });
  }
  $('[data-better]', node).addEventListener('click', () => setOn(!on));
  let t = 0;
  return { refresh() { clearTimeout(t); t = setTimeout(draw, 60); }, restart: () => c.restart() };
}
