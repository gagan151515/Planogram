// Store layout ("plan"): the real floor plan of one store, in cm. No DOM here, so it can be tested.
// st.planDraft = the layout being worked on. st.plan = the final one, shown on the store map.
// plan.notes = text typed on the layout, [{ id, x, y, text }]. Only the editor shows them.
// A plan is { w, d, items }. Each item has its top-left corner (x, y), measured from the left and top walls
// (top = top of the plan, which can be the front or the back of the store).
//   Shelving (aisle, cooler, multideck): n sections of secW, `dep` deep, `shelves` shelves of `shelfH`.
//   Everything else: `len` × `dep`. A corner shelf also has `at` (the corner it fills: tl, tr, bl, br) and `front`.
//   v = it runs front to back on the plan (vertical).
// Links to the saved planograms, so products stay where they are:
//   aisle.heights = { A, B }: shelf heights per section read off photos, used once when the layout is made final.
//   aisle.from = aisle number now (null = new). cooler/multideck: from = first door now, had = how many.

const FT = 30.48;
export const CAP = 2 * FT; // GUESS: how far an endcap sticks out past the end of an aisle

// GUESS: starting sizes for a newly added fixture. Every one can be typed over.
export const KINDS = {
  aisle: { label: 'Aisle', unit: 'Section', n: 3, secW: 4 * FT, dep: 4 * FT, shelves: 5, shelfH: 34, v: true, sides: 2, capA: true, capB: true },
  cooler: { label: 'Cooler', unit: 'Door', n: 5, secW: 2.5 * FT, dep: 3 * FT, shelves: 5, shelfH: 40.1, v: false },
  multideck: { label: 'Multideck', unit: 'Bay', n: 1, secW: 8 * FT, dep: 3 * FT, shelves: 5, shelfH: 27.9, v: true },
  endcap: { label: 'Endcap', len: 4 * FT, dep: 2 * FT, v: false },
  checkout: { label: 'Checkout', len: 6 * FT, dep: 3 * FT, v: true },
  entrance: { label: 'Entrance', len: 8 * FT, dep: 1 * FT, v: false },
  corner: { label: 'Corner shelf', len: 4 * FT, dep: 4 * FT, v: false, shelves: 5, at: 'tl', front: 'straight' },
  box: { label: 'Other', len: 6 * FT, dep: 4 * FT, v: false, name: 'Produce table' },
};
// How a fixture looks when it is opened. `look` is picked in the layout editor; without it, the name decides.
export const LOOKS = {
  aisle: { shelves: 'Shelves', freezer: 'Glass-top freezer' },
  multideck: { fridge: 'Open fridge', counter: 'Service counter' },
  cooler: { glass: 'Glass doors' },
};
// Stores whose coolers, fridges and freezers open one by one and look like the real ones. The other stores keep one
// cooler wall and one multideck until they are visited and measured: add their id here then.
const REAL = ['s3']; // LFM Pitt Meadows
export const realFixtures = st => REAL.includes(st.id);
// Stores where every section of an aisle has its own shelf heights (js/heights.js).
const OWN_HEIGHTS = ['s4', 's5']; // LFM Maple Ridge (207 St) and LFM Maple Ridge (Lougheed)
export const ownHeights = st => OWN_HEIGHTS.includes(st.id);
// Stores that can add shelves that fill a corner.
const CORNERS = ['s4', 's5']; // LFM Maple Ridge (207 St) and LFM Maple Ridge (Lougheed)
export const cornerShelves = st => CORNERS.includes(st.id);
// Stores where a fixture can have curved corners.
const CURVES = ['s4']; // LFM Maple Ridge (207 St)
export const curvedCorners = st => CURVES.includes(st.id);
export const CORNER_AT = { tl: 'Top left', tr: 'Top right', br: 'Bottom right', bl: 'Bottom left' };
export const CORNER_FRONT = { straight: 'Straight across', curved: 'Curved in' };
export function lookOf(it) {
  if (it.look && Object.hasOwn(LOOKS[it.kind] || {}, it.look)) return it.look;
  if (it.kind === 'aisle') return /freezer|frozen/i.test(it.name || '') ? 'freezer' : 'shelves';
  if (it.kind === 'multideck') return /counter/i.test(it.name || '') ? 'counter' : 'fridge';
  return 'glass';
}
// Outline of a corner shelf in the box x, y, w, h: its back fills the corner `at`, its front faces the opposite one.
export function cornerPath(it, x, y, w, h) {
  const t = Math.min(w, h) * .5, right = it.at[1] === 'r', low = it.at[0] === 'b';
  const p = (a, b) => `${+(right ? x + w - a : x + a).toFixed(2)},${+(low ? y + h - b : y + b).toFixed(2)}`;
  return it.front === 'curved' ? `M${p(0, 0)} L${p(w, 0)} L${p(w, t)} Q${p(t, t)} ${p(t, h)} L${p(0, h)} Z` : `M${p(0, 0)} L${p(w, 0)} L${p(0, h)} Z`;
}
export const isShelving = it => it.n != null;
const near = (a, b) => Math.abs(a - b) < .05;

// ---------- measurements ----------
// "12 ft", 12'6", 150 in, 380 cm, 3.8 m. A plain number uses the unit on screen (inches for small sizes in ft mode).
export function parseLen(text, unit = 'ft', small = false) {
  const t = String(text).trim().toLowerCase().replace(/[’′]/g, "'").replace(/[”″]|''/g, '"').replace(/,/g, '.');
  const N = '(\\d+(?:\\.\\d+)?|\\.\\d+)';
  let m;
  if ((m = t.match(new RegExp(`^${N}$`)))) return +m[1] * (unit === 'cm' ? 1 : small ? 2.54 : FT);
  if ((m = t.match(new RegExp(`^${N}\\s*(cm|mm|m)$`)))) return +m[1] * { cm: 1, mm: .1, m: 100 }[m[2]];
  if ((m = t.match(new RegExp(`^${N}\\s*(?:"|in|inch|inches)$`)))) return +m[1] * 2.54;
  if ((m = t.match(new RegExp(`^${N}\\s*(?:'|ft|feet|foot)\\s*(?:${N}\\s*(?:"|in|inch|inches)?)?$`)))) return +m[1] * FT + (+m[2] || 0) * 2.54;
  return null;
}
export function fmtLen(cm, unit = 'ft', small = false) {
  if (unit === 'cm') return `${+cm.toFixed(1)} cm`;
  const inches = Math.round(cm / 2.54 * 4) / 4;
  if (small) return `${inches} in`;
  const ft = Math.floor(inches / 12), r = +(inches - ft * 12).toFixed(2);
  return r ? (ft ? `${ft} ft ${r} in` : `${r} in`) : `${ft} ft`;
}

// ---------- shapes ----------
export const runLen = it => isShelving(it) ? it.n * it.secW : it.len;
// Length, number of sections and section width depend on each other. The two typed last win: `f` is the one
// just typed, `other` the one typed before it (if any). Returns the new { n, secW }.
export function solveRun(it, f, v, other) {
  const two = f === 'secW' ? other || 'n' : other || 'secW', len = f === 'len' ? v : runLen(it), n = f === 'n' ? v : it.n;
  if (f === 'len' ? two === 'n' : f === 'n' && two === 'len') return { n, secW: len / n };
  if (f === 'len') { const m = Math.max(1, Math.round(len / it.secW)); return { n: m, secW: len / m }; }
  if (f === 'secW') return { n: two === 'len' ? Math.max(1, Math.round(len / v)) : n, secW: v };
  return { n, secW: it.secW };
}
export const body = it => ({ x: it.x, y: it.y, w: it.v ? it.dep : runLen(it), h: it.v ? runLen(it) : it.dep });
// Endcaps sit on the ends of an aisle: capA = top (or left) end, capB = bottom (or right) end.
export function caps(it) {
  if (it.kind !== 'aisle') return [];
  const b = body(it), out = [];
  if (it.capA) out.push(it.v ? { end: 'A', x: b.x, y: b.y - CAP, w: b.w, h: CAP } : { end: 'A', x: b.x - CAP, y: b.y, w: CAP, h: b.h });
  if (it.capB) out.push(it.v ? { end: 'B', x: b.x, y: b.y + b.h, w: b.w, h: CAP } : { end: 'B', x: b.x + b.w, y: b.y, w: CAP, h: b.h });
  return out;
}
export function bounds(it) {
  const r = [body(it), ...caps(it)];
  const x = Math.min(...r.map(a => a.x)), y = Math.min(...r.map(a => a.y));
  return { x, y, w: Math.max(...r.map(a => a.x + a.w)) - x, h: Math.max(...r.map(a => a.y + a.h)) - y };
}
// Which corners of a rectangle of `it` are curved: [top left, top right, bottom right, bottom left]. Only free outer
// corners are: one against a wall or another fixture stays square, and so does the end of an aisle under its endcap.
export function curves(plan, it, r) {
  if (!it.curved) return [false, false, false, false];
  const e = 5, own = [body(it), ...caps(it)].filter(o => o.x !== r.x || o.y !== r.y), others = [...own, ...plan.items.filter(o => o !== it).map(bounds)];
  return [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].map(([x, y]) =>
    x > e && y > e && x < plan.w - e && y < plan.d - e && !others.some(o => x > o.x - e && x < o.x + o.w + e && y > o.y - e && y < o.y + o.h + e));
}
// A rectangle with the corners in `on` rounded by R.
export function curvedPath(x, y, w, h, on, R) {
  const [a, b, c, d] = on.map(q => q ? Math.min(R, w / 2, h / 2) : 0), n = v => +v.toFixed(2), arc = (q, px, py) => q ? ` A${n(q)},${n(q)} 0 0 1 ${n(px)},${n(py)}` : '';
  return `M${n(x + a)},${n(y)} L${n(x + w - b)},${n(y)}${arc(b, x + w, y + b)} L${n(x + w)},${n(y + h - c)}${arc(c, x + w - c, y + h)} L${n(x + d)},${n(y + h)}${arc(d, x, y + h - d)} L${n(x)},${n(y + a)}${arc(a, x + a, y)} Z`;
}
// Keep a fixture inside the walls.
export function clampItem(plan, it) {
  const b = bounds(it);
  it.x += Math.max(0, -b.x) || Math.min(0, Math.max(-b.x, plan.w - b.x - b.w));
  it.y += Math.max(0, -b.y) || Math.min(0, Math.max(-b.y, plan.d - b.y - b.h));
}
const hit = (a, b, e = 1) => a.x + a.w > b.x + e && b.x + b.w > a.x + e && a.y + a.h > b.y + e && b.y + b.h > a.y + e;
// Ids of fixtures that stand on top of each other or do not fit inside the walls.
export function problems(plan) {
  const bs = plan.items.map(it => [it.id, bounds(it)]), overlap = new Set(), outside = new Set();
  bs.forEach(([id, b], i) => {
    if (b.x < -1 || b.y < -1 || b.x + b.w > plan.w + 1 || b.y + b.h > plan.d + 1) outside.add(id);
    bs.slice(i + 1).forEach(([id2, b2]) => { if (hit(b, b2)) { overlap.add(id); overlap.add(id2); } });
  });
  return { overlap, outside };
}
// Clear floor on each side of a fixture, up to the next fixture or the wall.
export function gaps(plan, it) {
  const b = bounds(it), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const others = plan.items.filter(o => o !== it).map(bounds);
  const inRow = others.filter(o => o.y < b.y + b.h - 1 && o.y + o.h > b.y + 1), inCol = others.filter(o => o.x < b.x + b.w - 1 && o.x + o.w > b.x + 1);
  const mid = (list, a, len, c) => { // measure at a height both fixtures share
    return o => o ? (Math.max(o[a], b[a]) + Math.min(o[a] + o[len], b[a] + b[len])) / 2 : c;
  };
  const my = mid(inRow, 'y', 'h', cy), mx = mid(inCol, 'x', 'w', cx);
  const best = (list, end) => list.reduce((p, o) => !p || end(o) > end(p) ? o : p, null);
  const l = best(inRow.filter(o => o.x + o.w <= b.x + 1), o => o.x + o.w), r = best(inRow.filter(o => o.x >= b.x + b.w - 1), o => -o.x);
  const t = best(inCol.filter(o => o.y + o.h <= b.y + 1), o => o.y + o.h), u = best(inCol.filter(o => o.y >= b.y + b.h - 1), o => -o.y);
  return [
    { x1: l ? l.x + l.w : 0, x2: b.x, y1: my(l), y2: my(l) },
    { x1: b.x + b.w, x2: r ? r.x : plan.w, y1: my(r), y2: my(r) },
    { y1: t ? t.y + t.h : 0, y2: b.y, x1: mx(t), x2: mx(t) },
    { y1: b.y + b.h, y2: u ? u.y : plan.d, x1: mx(u), x2: mx(u) },
  ].map(g => ({ ...g, len: Math.abs(g.x2 - g.x1) + Math.abs(g.y2 - g.y1) })).filter(g => g.len > 2);
}

export const aislesOf = plan => plan.items.filter(it => it.kind === 'aisle');
export const endcapsOf = plan => plan.items.filter(it => it.kind === 'endcap'); // the ones that stand on their own
export const aisleNo = (plan, it) => aislesOf(plan).indexOf(it) + 1;
// First door/bay number of a cooler or multideck (several coolers share one run of doors).
export const firstNo = (plan, it) => { let n = 1; for (const o of plan.items) { if (o === it) break; if (o.kind === it.kind) n += o.n; } return n; };
export function titleOf(plan, it) {
  if (it.kind === 'aisle') return `Aisle ${aisleNo(plan, it)}`;
  if (isShelving(it)) { const a = firstNo(plan, it), u = KINDS[it.kind].unit.toLowerCase(); return `${KINDS[it.kind].label} · ${u}${it.n > 1 ? `s ${a}–${a + it.n - 1}` : ` ${a}`}`; }
  return it.name || KINDS[it.kind].label;
}
// Give an aisle another number; the rest shift along.
export function renumber(plan, it, no) {
  const list = aislesOf(plan).filter(a => a !== it);
  list.splice(Math.max(0, Math.min(list.length, no - 1)), 0, it);
  plan.items = plan.items.map(o => o.kind === 'aisle' ? list.shift() : o);
}
export const newId = plan => 'f' + (Math.max(0, ...plan.items.map(i => +i.id.slice(1) || 0)) + 1);
export function newItem(plan, kind) {
  const { label, unit, ...k } = KINDS[kind];
  return { id: newId(plan), kind, name: '', x: 0, y: 0, ...k, ...(k.n ? { from: null } : {}) };
}
// Put a new fixture on the first clear spot (with a walkway around it if there is one), else in the middle.
export function placeFree(plan, it) {
  const others = plan.items.filter(o => o !== it).map(bounds), step = 15.24;
  for (const m of [120, 60, 0]) {
    it.x = 0; it.y = 0;
    const o = bounds(it);
    for (let y = 0; y + o.h <= plan.d; y += step) for (let x = 0; x + o.w <= plan.w; x += step) {
      const b = { x: x - m, y: y - m, w: o.w + 2 * m, h: o.h + 2 * m };
      if (!others.some(p => hit(b, p))) { it.x = x - o.x; it.y = y - o.y; return; }
    }
  }
  const o = bounds(it);
  it.x = (plan.w - o.w) / 2 - o.x; it.y = (plan.d - o.h) / 2 - o.y;
}

// ---------- plan <-> planograms ----------
const specOf = list => list.length ? { n: list.length, secW: list[0].w, shelves: list[0].shelves.length, shelfH: (list[0].shelves[0] || {}).h || 34 } : null;

// The sample layout the map has always shown, at real scale, as a starting point.
export function defaultPlan(st) {
  const plan = { w: 0, d: 0, items: [] }, walk = 6 * FT, gap = 5 * FT;
  const add = (kind, o) => { const it = Object.assign(newItem(plan, kind), o); plan.items.push(it); return it; };
  let x = KINDS.multideck.dep + walk;
  const top = KINDS.cooler.dep + walk + CAP;
  let long = 0;
  st.aisles.forEach(a => {
    const sp = specOf(a.sides.A), one = !a.sides.B.length;
    const it = add('aisle', { ...sp, x, y: top, from: a.num, name: a.name || '', sides: one ? 1 : 2, dep: one ? 2 * FT : 4 * FT });
    x += it.dep + gap; long = Math.max(long, runLen(it));
  });
  plan.w = x - gap + walk;
  const doors = specOf(st.cooler.doors), bays = specOf(st.multideck.sides.A);
  if (doors) { plan.w = Math.max(plan.w, doors.n * doors.secW); add('cooler', { ...doors, x: (plan.w - doors.n * doors.secW) / 2, y: 0, from: 1, had: doors.n }); }
  if (bays) add('multideck', { ...bays, x: 0, y: top, from: 1, had: bays.n });
  const front = top + long + CAP + walk;
  for (let i = 0; i < 4; i++) add('checkout', { x: 3 * FT + i * 7 * FT, y: front });
  plan.d = front + KINDS.checkout.len + walk;
  add('entrance', { x: plan.w * .7, y: plan.d - KINDS.entrance.dep });
  return plan;
}

// Resize a list of sections to what the plan says. Only what changed is touched, so products stay put.
// Shelves are added and taken off at the bottom, but on a glass-top freezer at the top: its lowest shelf is the freezer.
// `was` = the sizes to compare with, when the shelves of the first section don't speak for the others.
function fit(list, it, extra = {}, up = false, was = null) {
  const sp = was || specOf(list);
  const out = list.slice(0, it.n).map(s => {
    s = JSON.parse(JSON.stringify(s));
    if (!near(it.secW, sp.secW)) s.w = it.secW;
    if (it.shelves !== sp.shelves) { s.shelves = up ? s.shelves.slice(-it.shelves) : s.shelves.slice(0, it.shelves); while (s.shelves.length < it.shelves) s.shelves[up ? 'unshift' : 'push']({ h: it.shelfH, blocks: [] }); }
    if (!near(it.shelfH, sp.shelfH)) s.shelves.forEach(sh => { sh.h = it.shelfH; });
    return s;
  });
  while (out.length < it.n) out.push({ ...extra, w: it.secW, shelves: Array.from({ length: it.shelves }, () => ({ h: it.shelfH, blocks: [] })) });
  return out;
}
// Shelves nobody has measured: every one the first time a layout is made final, then the ones of new sections.
const unknown = (secs, from) => { secs.slice(from).forEach(s => s.shelves.forEach(sh => { sh.est = 'none'; })); return secs; };
// Put the shelf heights that came with a layout on the sections. A section that holds products keeps its own.
function useHeights(secs, heights) {
  (heights || []).forEach((hs, i) => {
    if (hs && secs[i] && !secs[i].shelves.some(sh => sh.blocks.length)) secs[i].shelves = hs.map(h => ({ h, blocks: [], est: 'photo' }));
  });
  return secs;
}
// Work out the planograms a layout needs. Changes nothing: returns { plan, aisles, doors, bays, ends }.
// Planograms on the ends of an aisle (aisle.ends) go along with the aisle; js/ends.js has the details.
export function buildStore(st, src) {
  const plan = JSON.parse(JSON.stringify(src)), doors = [], bays = [];
  const aisles = aislesOf(plan).map((it, i) => {
    const old = it.from ? st.aisles[it.from - 1] : null, sides = old ? old.sides : { A: [], B: [] };
    // sections with their own heights only change when this aisle's numbers were changed in the layout
    const own = ownHeights(st), was = own && old && st.plan ? aislesOf(st.plan)[it.from - 1] : null, hs = own && it.heights || {};
    const side = q => {
      const secs = fit(sides[q], it, {}, ice, was);
      return own ? useHeights(unknown(secs, st.plan ? sides[q].length : 0), hs[q]) : secs;
    };
    it.from = i + 1; delete it.heights;
    const ice = realFixtures(st) && lookOf(it) === 'freezer';
    return { ...(old || {}), num: i + 1, name: it.name || '', sides: { ...sides, A: side('A'), B: it.sides === 1 ? [] : side('B') } };
  });
  const run = (kind, list, out, extra) => plan.items.filter(it => it.kind === kind).forEach(it => {
    const old = it.from ? list.slice(it.from - 1, it.from - 1 + it.had) : [];
    it.from = out.length + 1; it.had = it.n;
    out.push(...fit(old, it, extra));
  });
  run('cooler', st.cooler.doors, doors, { zone: 'Chilled' });
  run('multideck', st.multideck.sides.A, bays);
  const before = st.plan ? endcapsOf(st.plan) : [];
  const ends = endcapsOf(plan).map(it => (st.ends || [])[before.findIndex(o => o.id === it.id)] || null);
  return { plan, aisles, doors, bays, ends };
}
const allSecs = (aisles, doors, bays, ends) => [...aisles.flatMap(a => [...a.sides.A, ...a.sides.B, ...Object.values(a.ends || {}).flatMap(e => e.sides.A)]), ...doors, ...bays, ...(ends || []).flatMap(e => e ? e.sides.A : [])];
const countBlocks = secs => secs.reduce((t, s) => t + s.shelves.reduce((u, sh) => u + sh.blocks.length, 0), 0);
const countOver = (secs, widthOf) => secs.reduce((t, s) => t + s.shelves.filter(sh => sh.blocks.reduce((u, b) => u + widthOf(b.id) * b.f, 0) > s.w + .01).length, 0);
// What making this layout final would do to the planograms.
export function changes(st, plan, widthOf) {
  const b = buildStore(st, plan), now = allSecs(st.aisles, st.cooler.doors, st.multideck.sides.A, st.ends), next = allSecs(b.aisles, b.doors, b.bays, b.ends);
  return {
    removed: countBlocks(now) - countBlocks(next),
    over: Math.max(0, countOver(next, widthOf) - countOver(now, widthOf)),
    aisles: [st.aisles.length, b.aisles.length], doors: [st.cooler.doors.length, b.doors.length], bays: [st.multideck.sides.A.length, b.bays.length],
  };
}
export function applyPlan(st, plan) {
  const b = buildStore(st, plan);
  st.aisles = b.aisles;
  st.cooler.doors = b.doors;
  st.multideck.sides.A = b.bays;
  if (b.ends.some(Boolean)) st.ends = b.ends; else delete st.ends;
  st.plan = { ...b.plan, finalAt: new Date().toISOString() };
  delete st.planDraft;
}

// A layout as text for a link: JSON, deflated, base64 with - and _ (no slash, so it fits in the address).
export async function packPlan(plan) {
  const buf = await new Response(new Blob([JSON.stringify(plan)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
  return btoa(String.fromCharCode(...new Uint8Array(buf))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
const unb64 = s => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
export async function unpackPlan(code) {
  const bytes = unb64(code);
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
}

// Short links: the packed layout sits locked (AES-GCM) in layouts/<name>.txt, and only the link has the key,
// so the store plan can't be read from this public site or its repository.
export async function lockPlan(plan, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), k = await crypto.subtle.importKey('raw', unb64(key), 'AES-GCM', false, ['encrypt']);
  const out = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(await packPlan(plan))));
  return btoa(String.fromCharCode(...iv, ...out));
}
export async function unlockPlan(text, key) {
  const b = unb64(text.trim()), k = await crypto.subtle.importKey('raw', unb64(key), 'AES-GCM', false, ['decrypt']);
  return unpackPlan(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, k, b.slice(12))));
}

// Read a layout file. Keeps only known fields with sensible values, and links aisles, doors and bays
// to this store's planograms by number. Throws if it is not a layout.
export function readPlan(text, st) {
  const src = JSON.parse(text), num = (v, lo, hi, dflt) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : dflt;
  const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
  if (!src || !Array.isArray(src.items) || !Number.isFinite(src.w) || !Number.isFinite(src.d)) throw new Error('not a layout file');
  const plan = { w: num(src.w, 300, 15000), d: num(src.d, 300, 15000), items: [], notes: [] };
  const seen = { aisle: 0, cooler: 0, multideck: 0 }, have = { aisle: st.aisles.length, cooler: st.cooler.doors.length, multideck: st.multideck.sides.A.length };
  src.items.slice(0, 400).forEach(o => {
    if (!o || !Object.hasOwn(KINDS, o.kind) || (o.kind === 'corner' && !cornerShelves(st))) return;
    const it = newItem(plan, o.kind);
    it.name = str(o.name, 40); it.v = !!o.v;
    if (Object.hasOwn(LOOKS[it.kind] || {}, o.look)) it.look = o.look;
    if (o.curved === true && curvedCorners(st)) it.curved = true;
    it.x = num(o.x, 0, 15000, 0); it.y = num(o.y, 0, 15000, 0); it.dep = num(o.dep, 10, 1500, it.dep);
    if (isShelving(it)) {
      it.n = Math.round(num(o.n, 1, 60, it.n)); it.secW = num(o.secW, 20, 610, it.secW);
      it.shelves = Math.round(num(o.shelves, 1, 12, it.shelves)); it.shelfH = num(o.shelfH, 8, 250, it.shelfH);
      const from = seen[it.kind] + 1;
      if (from <= have[it.kind]) { it.from = from; if (it.kind !== 'aisle') it.had = Math.min(it.n, have[it.kind] - from + 1); }
      seen[it.kind] += it.kind === 'aisle' ? 1 : it.n;
      if (it.kind === 'aisle') { it.sides = o.sides === 1 ? 1 : 2; it.capA = !!o.capA; it.capB = !!o.capB; }
      if (it.kind === 'aisle' && o.heights && ownHeights(st)) {
        const side = l => (Array.isArray(l) ? l : []).slice(0, it.n).map(hs => Array.isArray(hs) && hs.length && hs.length <= 12 && hs.every(h => h >= 8 && h <= 250) ? hs.map(Number) : null);
        it.heights = { A: side(o.heights.A), B: side(o.heights.B) };
      }
    } else {
      it.len = num(o.len, 30, 9000, it.len);
      if (it.kind === 'corner') {
        it.shelves = Math.round(num(o.shelves, 1, 12, it.shelves));
        if (Object.hasOwn(CORNER_AT, o.at)) it.at = o.at;
        if (Object.hasOwn(CORNER_FRONT, o.front)) it.front = o.front;
      }
    }
    plan.items.push(it);
  });
  (Array.isArray(src.notes) ? src.notes : []).slice(0, 200).forEach((n, i) => {
    if (n && str(n.text, 1000).trim()) plan.notes.push({ id: 'n' + (i + 1), x: num(n.x, 0, plan.w, 0), y: num(n.y, 0, plan.d, 0), text: str(n.text, 1000).trim() });
  });
  return plan;
}

// The fixture a note is on or closest to, to say where it is.
export function nearest(plan, n) {
  let best = null;
  plan.items.forEach(it => {
    const b = bounds(it), d = Math.hypot(Math.max(b.x - n.x, 0, n.x - b.x - b.w), Math.max(b.y - n.y, 0, n.y - b.y - b.h));
    if (!best || d < best.d) best = { it, d };
  });
  return best;
}

// Every measurement and note as plain text, to paste in a message.
export function planText(name, plan, unit) {
  const L = (v, s) => fmtLen(v, unit, s);
  return [`${name} layout`, `Store: ${L(plan.w)} wide × ${L(plan.d)} deep`, ...plan.items.map(it => {
    const size = isShelving(it) ? `${it.n} ${KINDS[it.kind].unit.toLowerCase()}${it.n > 1 ? 's' : ''} × ${L(it.secW)} = ${L(runLen(it))} long, ${L(it.dep)} deep, ${it.shelves} shelves ${L(it.shelfH, true)} apart` : `${L(it.len)} × ${L(it.dep)}${it.kind === 'corner' ? `, ${it.shelves} shelves, fills the ${CORNER_AT[it.at].toLowerCase()} corner, front ${CORNER_FRONT[it.front].toLowerCase()}` : ''}`;
    const extra = it.kind === 'aisle' ? `, ${it.sides === 1 ? 'one side' : 'two sides'}, endcaps: ${[it.capA && (it.v ? 'top' : 'left'), it.capB && (it.v ? 'bottom' : 'right')].filter(Boolean).join(' + ') || 'none'}` : '';
    return `${titleOf(plan, it)}${isShelving(it) && it.name ? ` (${it.name})` : ''}: ${size}${extra}, runs ${it.v ? 'top to bottom' : 'side to side'}, ${L(bounds(it).x)} from left wall, ${L(bounds(it).y)} from top wall`;
  }), ...(plan.notes || []).map((n, i) => {
    const c = nearest(plan, n);
    return `Note ${i + 1}${c ? ` (${c.d < 1 ? 'on' : 'near'} ${titleOf(plan, c.it)})` : ''}, ${L(n.x)} from left wall, ${L(n.y)} from top wall: ${n.text.replace(/\s*\n\s*/g, ' / ')}`;
  })].join('\n');
}
