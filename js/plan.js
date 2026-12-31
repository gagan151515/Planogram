// Store layout ("plan"): the real floor plan of one store, in cm. No DOM here, so it can be tested.
// st.planDraft = the layout being worked on. st.plan = the final one, shown on the store map.
// plan.notes = text typed on the layout, [{ id, x, y, text, to }]. Only the editor shows them.
//   to = what the note is about: the id of a fixture, or a spot [x, y]. Without it, the nearest fixture (spotOf).
// plan.shape = the outline of the store, else a rectangle. plan.draws = walls and shelves drawn by hand (js/shapes.js).
// A plan is { w, d, items }. Each item has its top-left corner (x, y), measured from the left and top walls
// (top = top of the plan). The entrance belongs at the bottom: entranceDown() turns a layout that has it elsewhere.
//   Shelving (aisle, cooler, multideck): n sections of secW, `dep` deep, `shelves` shelves of `shelfH`.
//   Everything else: `len` × `dep`. A corner shelf also has `at` (the corner it fills: tl, tr, bl, br) and `front`.
//   An aisle with `at` is a shelf around a corner that joins two wall shelves: its box is secW × dep, `at` the corner its back
//   fills, a and b how deep it is where it meets the shelf that runs side to side and the one that runs top to bottom.
//   With `one` it makes one aisle of itself and the wall shelves it touches (runOf): one number and one planogram.
//   v = it runs front to back on the plan (vertical). shape = its own outline, else a rectangle (js/shapes.js).
//   A cooler endcap also has `face`: the side it is open on (t, r, b, l).
//   pics = photos picked by hand for this fixture, instead of the ones that came with the set (js/itempics.js).
//   Side A of an aisle is its left (or top) side and end A its top (or left) end. After the layout was turned it can be
//   the other way round: flipS = side A is right (or bottom), flipE = end A is bottom (or right).
// Links to the saved planograms, so products stay where they are:
//   aisle.heights = { A, B }: shelf heights per section read off photos, used once when the layout is made final.
//   aisle.from = aisle number now (null = new). In a run also off = its first section in that planogram, and had = how many.
//   cooler/multideck: from = first door now, had = how many.

import { overRows } from './flow.js';
import { cornersOf, outlinePoly, inside, turnShape, readShape, readDraws, drawLen, DRAW_KINDS, DRAW_TYPES } from './shapes.js';
const FT = 30.48;
export const CAP = 2 * FT; // GUESS: how far an endcap sticks out past the end of an aisle

// GUESS: starting sizes for a newly added fixture. Every one can be typed over.
export const KINDS = {
  aisle: { label: 'Aisle', unit: 'Section', n: 3, secW: 4 * FT, dep: 4 * FT, shelves: 5, shelfH: 34, v: true, sides: 2, capA: true, capB: true },
  cooler: { label: 'Cooler', unit: 'Door', n: 5, secW: 2.5 * FT, dep: 3 * FT, shelves: 5, shelfH: 40.1, v: false },
  multideck: { label: 'Multideck', unit: 'Bay', n: 1, secW: 8 * FT, dep: 3 * FT, shelves: 5, shelfH: 27.9, v: true },
  endcap: { label: 'Endcap', len: 4 * FT, dep: 2 * FT, v: false },
  coldcap: { label: 'Cooler endcap', len: 4 * FT, dep: 91, v: false, face: 'b' }, // 4 ft is what the stores asked for; the depth is from a larger HALO model until theirs is known
  checkout: { label: 'Checkout', len: 6 * FT, dep: 3 * FT, v: true },
  entrance: { label: 'Entrance', len: 8 * FT, dep: 1 * FT, v: false },
  corner: { label: 'Corner shelf', len: 4 * FT, dep: 4 * FT, v: false, shelves: 5, at: 'tl', front: 'straight' },
  box: { label: 'Other', len: 6 * FT, dep: 4 * FT, v: false, name: 'Produce table' },
};
// How a fixture looks when it is opened. `look` is picked in the layout editor; without it, the name decides.
export const LOOKS = {
  aisle: { shelves: 'Shelves', freezer: 'Glass-top freezer' },
  multideck: { fridge: 'Open fridge', case: 'Open cooler, black case', counter: 'Service counter' },
  cooler: { glass: 'Glass doors' },
  box: { plain: 'Plain', cheese: 'Cheese island', bakery: 'Bakery steps' }, // js/islands.js
};
// What a shelf is for, picked by hand (item.goods). Without a pick it follows from the kind and the look (scopeOf in js/goods.js).
export const GOODS = { dry: 'Dry', cooler: 'Cooler', frozen: 'Frozen', produce: 'Produce' };
// The dry shelves over a frozen island have sizes of their own: dryL long, dryD deep (both sides together), dryH from shelf
// to shelf. GUESS until someone types them: as long as the freezers under them, 2 ft deep, the freezer's own height.
export const hasDry = it => it.kind === 'aisle' && !isBend(it) && it.sides !== 1 && lookOf(it) === 'freezer';
export const dryDepth = it => Math.min(it.dryD || Math.min(2 * FT, it.dep / 2), it.dep);
export const dryLen = it => it.dryL || runLen(it);
export const dryGap = it => it.dryH || it.shelfH;
// Put those sizes on the shelves: the lowest one of every section is the freezer. Without a length they are as wide as the freezer.
export function sizeDry(it, secs) {
  if (hasDry(it)) secs.forEach(s => s.shelves.forEach((sh, i, l) => {
    const dry = i < l.length - 1;
    sh.h = dry ? dryGap(it) : it.shelfH;
    if (dry && it.dryL) sh.w = it.dryL / it.n; else delete sh.w;
  }));
  return secs;
}
// Where the dry shelves hang over a frozen island or the cheese island, on the plan.
export function dryTop(it) {
  const look = lookOf(it), b = body(it);
  if (hasDry(it) && it.shelves > 1) { const d = dryDepth(it), l = dryLen(it); return it.v ? { x: b.x + (b.w - d) / 2, y: b.y + (b.h - l) / 2, w: d, h: l } : { x: b.x + (b.w - l) / 2, y: b.y + (b.h - d) / 2, w: l, h: d }; }
  if (it.kind === 'box' && look === 'cheese') { const c = Math.min(62, b.w * .34, b.h * .34); return { x: b.x + c, y: b.y + c, w: b.w - 2 * c, h: b.h - 2 * c }; }
  return null;
}
// Stores that have plain corner shapes on their layout, from before shelves around a corner had a planogram. New ones can't be added.
const CORNERS = ['s5']; // LFM Maple Ridge (Lougheed)
export const cornerShelves = st => CORNERS.includes(st.id);
export const isBend = it => it.kind === 'aisle' && !!it.at;
export const CORNER_AT = { tl: 'Top left', tr: 'Top right', br: 'Bottom right', bl: 'Bottom left' };
export const FACES = { t: 'top', r: 'right', b: 'bottom', l: 'left' };
export const CORNER_FRONT = { straight: 'Straight across', curved: 'Curved in' };
// A freezer without lids (item.open). It stays a freezer everywhere else; only the drawing and the words differ.
export const OPEN_TOP = 'Open-top freezer', openTop = it => !!it && !!it.open && it.kind === 'aisle' && lookOf(it) === 'freezer';
export function lookOf(it) {
  if (it.look && Object.hasOwn(LOOKS[it.kind] || {}, it.look)) return it.look;
  if (it.kind === 'aisle') return /freezer|frozen/i.test(it.name || '') ? 'freezer' : 'shelves';
  if (it.kind === 'multideck') return /counter/i.test(it.name || '') ? 'counter' : /dairy|drinks/i.test(it.name || '') ? 'case' : 'fridge';
  if (it.kind === 'box') return /cheese/i.test(it.name || '') ? 'cheese' : /^bakery$/i.test((it.name || '').trim()) ? 'bakery' : 'plain';
  return 'glass';
}
// Not every store uses these now, so the store map has a switch for each one. Off (item.idle): grey on the map, does not
// open and takes no part in counts, search and fills. Its shelves and products stay saved.
export const canOff = it => ['cheese', 'bakery', 'counter'].includes(lookOf(it)) || isProduce(it);
export const isOff = it => !!it.idle && canOff(it);
// Outline of a corner shelf in the box x, y, w, h: its back fills the corner `at`, its front faces the opposite one.
export function cornerPath(it, x, y, w, h) {
  const t = Math.min(w, h) * .5, right = it.at[1] === 'r', low = it.at[0] === 'b';
  const p = (a, b) => `${+(right ? x + w - a : x + a).toFixed(2)},${+(low ? y + h - b : y + b).toFixed(2)}`;
  return it.front === 'curved' ? `M${p(0, 0)} L${p(w, 0)} L${p(w, t)} Q${p(t, t)} ${p(t, h)} L${p(0, h)} Z` : `M${p(0, 0)} L${p(w, 0)} L${p(0, h)} Z`;
}
export const isShelving = it => it.n != null;
// Areas and tables can have any outline. Shelving keeps its straight sections; curved shelves are drawn by hand.
export const shapeable = it => it.kind === 'box' || it.kind === 'checkout';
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
// Which side (A or B) an aisle has at the left or top (far = false) or at the right or bottom (far = true). Same for its ends.
export const sideAt = (it, far) => !!it.flipS === !!far ? 'A' : 'B';
export const endAt = (it, far) => !!it.flipE === !!far ? 'A' : 'B';
// Endcaps sit on the ends of an aisle: capA = it has one on end A, capB = on end B. capD = how far they stick out: on a
// frozen island they are freezers that stand sideways across the ends.
export const capOf = it => it.capD || CAP;
export function caps(it) {
  if (it.kind !== 'aisle') return [];
  const b = body(it), out = [], CAP = capOf(it);
  const a = endAt(it, false), z = endAt(it, true);
  if (it['cap' + a]) out.push(it.v ? { end: a, x: b.x, y: b.y - CAP, w: b.w, h: CAP } : { end: a, x: b.x - CAP, y: b.y, w: CAP, h: b.h });
  if (it['cap' + z]) out.push(it.v ? { end: z, x: b.x, y: b.y + b.h, w: b.w, h: CAP } : { end: z, x: b.x + b.w, y: b.y, w: CAP, h: b.h });
  return out;
}
export function bounds(it) {
  const r = [body(it), ...caps(it)];
  const x = Math.min(...r.map(a => a.x)), y = Math.min(...r.map(a => a.y));
  return { x, y, w: Math.max(...r.map(a => a.x + a.w)) - x, h: Math.max(...r.map(a => a.y + a.h)) - y };
}
// Keep a fixture inside the walls.
export function clampItem(plan, it) {
  const b = bounds(it);
  it.x += Math.max(0, -b.x) || Math.min(0, Math.max(-b.x, plan.w - b.x - b.w));
  it.y += Math.max(0, -b.y) || Math.min(0, Math.max(-b.y, plan.d - b.y - b.h));
}
// The front edge of a shelf around a corner, from the end by the shelf that runs side to side to the other end, as points.
export function bendFront(it) {
  const { x, y, w, h } = body(it), right = it.at[1] === 'r', low = it.at[0] === 'b', a = Math.min(it.a, h), b = Math.min(it.b, w);
  const n = it.front === 'curved' ? 24 : 2; // straight: only its middle and its end
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, c = it.front === 'curved' ? [b, a] : [(w + b) / 2, (a + h) / 2], q = (p, m, z) => (1 - t) ** 2 * p + 2 * t * (1 - t) * m + t * t * z;
    const u = q(w, c[0], b), v = q(a, c[1], h);
    return { x: right ? x + w - u : x + u, y: low ? y + h - v : y + v };
  });
}
export const bendLen = it => bendFront(it).reduce((t, p, i, l) => i ? t + Math.hypot(p.x - l[i - 1].x, p.y - l[i - 1].y) : 0, 0);
export function bendPoly(it) {
  const { x, y, w, h } = body(it), X = [x, x + w], Y = [y, y + h], r = +(it.at[1] === 'r'), l = +(it.at[0] === 'b');
  return [{ x: X[r], y: Y[l] }, { x: X[1 - r], y: Y[l] }, ...bendFront(it), { x: X[r], y: Y[1 - l] }];
}
// The outline of a fixture that is not a plain box, else null.
export const polyOf = it => it.shape ? outlinePoly(cornersOf(it.shape, body(it))) : isBend(it) ? bendPoly(it) : null;
// Fit a shelf around a corner between two wall shelves that nearly meet in one, so the fronts run on from one to the next.
// `by`: a wall shelf it has to join, if that one has a corner. Else the closest corner once it stands somewhere. Returns whether there was one.
export function joinBend(plan, it, by, placed) {
  const walls = plan.items.filter(o => o.kind === 'aisle' && o.sides === 1 && !o.at), me = body(it), found = [];
  walls.filter(o => !o.v).forEach(H => walls.filter(o => o.v).forEach(V => Object.keys(CORNER_AT).forEach(at => {
    const h = body(H), v = body(V), right = at[1] === 'r', low = at[0] === 'b';
    const x1 = right ? h.x + h.w : v.x, x2 = right ? v.x + v.w : h.x, y1 = low ? v.y + v.h : h.y, y2 = low ? h.y + h.h : v.y;
    const box = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    if (box.w < V.dep - 1 || box.h < H.dep - 1 || box.w > 10 * FT || box.h > 10 * FT) return;
    const to = { at, v: false, n: 1, x: x1, y: y1, secW: box.w, dep: box.h, a: H.dep, b: V.dep, shelves: H.shelves, shelfH: H.shelfH }, len = bendLen({ ...it, ...to });
    if (len < 20 || plan.items.some(o => o.id !== it.id && o !== H && o !== V && hit(box, bounds(o)))) return;
    const far = placed ? Math.hypot(box.x + box.w / 2 - me.x - me.w / 2, box.y + box.h / 2 - me.y - me.h / 2) : 0;
    found.push({ to, cost: len + far - (H === by || V === by ? 1e5 : 0) });
  })));
  if (!found.length) return false;
  Object.assign(it, found.reduce((p, q) => q.cost < p.cost ? q : p).to);
  return true;
}
const hit = (a, b, e = 1) => a.x + a.w > b.x + e && b.x + b.w > a.x + e && a.y + a.h > b.y + e && b.y + b.h > a.y + e;
// Ids of fixtures that stand on top of each other or do not fit inside the walls.
export function problems(plan) {
  const bs = plan.items.map(it => [it.id, bounds(it)]), overlap = new Set(), outside = new Set();
  const poly = plan.items.map(polyOf), floor = plan.shape && outlinePoly(cornersOf(plan.shape, { x: 0, y: 0, w: plan.w, h: plan.d }));
  // with an outline of its own, a fixture may stand in the part that was cut away: look at points where the boxes meet
  const meet = (i, b, j, b2) => {
    if (!poly[i] && !poly[j]) return true;
    const x = Math.max(b.x, b2.x), y = Math.max(b.y, b2.y), w = Math.min(b.x + b.w, b2.x + b2.w) - x, h = Math.min(b.y + b.h, b2.y + b2.h) - y;
    for (let m = 0; m < 12; m++) for (let n = 0; n < 12; n++) { const px = x + w * (m + .5) / 12, py = y + h * (n + .5) / 12; if ((!poly[i] || inside(poly[i], px, py)) && (!poly[j] || inside(poly[j], px, py))) return true; }
    return false;
  };
  bs.forEach(([id, b], i) => {
    if (b.x < -1 || b.y < -1 || b.x + b.w > plan.w + 1 || b.y + b.h > plan.d + 1) outside.add(id);
    if (floor && (poly[i] || [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => ({ x: b.x + b.w * u, y: b.y + b.h * v }))).some(p => { const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 }; return !inside(floor, p.x + (c.x - p.x) * .04, p.y + (c.y - p.y) * .04); })) outside.add(id);
    bs.slice(i + 1).forEach(([id2, b2], j) => { if (hit(b, b2) && meet(i, b, i + 1 + j, b2)) { overlap.add(id); overlap.add(id2); } });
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

// ---------- turning the whole layout ----------
// A note is turned around the middle of its label, so it stays by the same fixture. The label's size is an estimate.
function turnNote(n, w, d) {
  const cm = Math.max(w, d) / 950, lw = Math.min(210, 20 + n.text.length * 6.3) * cm, lh = (12 + 17 * Math.ceil(n.text.length / 30)) * cm;
  return { ...n, x: d - n.y - lh / 2 - lw / 2, y: n.x + lw / 2 - lh / 2, ...(Array.isArray(n.to) ? { to: [d - n.to[1], n.to[0]] } : {}) };
}
// Turn one fixture a quarter turn clockwise around its middle. Four turns bring it back.
function turnKind(it) {
  if (it.kind === 'aisle') { const f = it.v ? 'flipE' : 'flipS'; if (it[f]) delete it[f]; else it[f] = true; }
  if (isBend(it)) [it.a, it.b] = [it.b, it.a];
  if (it.at) it.at = { tl: 'tr', tr: 'br', br: 'bl', bl: 'tl' }[it.at];
  if (it.kind === 'coldcap') it.face = { t: 'r', r: 'b', b: 'l', l: 't' }[it.face];
  if (it.shape) it.shape = turnShape(it.shape);
  it.v = !it.v;
}
export function turnItem(plan, it) {
  const b = body(it);
  turnKind(it);
  const c = body(it); it.x = b.x + (b.w - c.w) / 2; it.y = b.y + (b.h - c.h) / 2;
  clampItem(plan, it);
}
// A quarter turn clockwise. Every fixture keeps its size, number, sides and planograms. plan.turns counts the quarter turns.
export function turnPlan(plan) {
  const { w, d } = plan;
  plan.items.forEach(it => {
    const b = body(it);
    turnKind(it);
    it.x = d - b.y - b.h; it.y = b.x;
  });
  if (plan.notes) plan.notes = plan.notes.map(n => turnNote(n, w, d));
  if (plan.shape) plan.shape = turnShape(plan.shape);
  (plan.draws || []).forEach(o => { o.p = o.p.map(([x, y]) => [d - y, x]); });
  plan.w = d; plan.d = w; plan.turns = ((plan.turns || 0) + 1) % 4;
}
// Where a note at [x, y] of the layout as it was first drawn is now.
export function turnedAt(plan, text, [x, y], to) {
  let n = { text, x, y, to }, w = plan.w, d = plan.d;
  if (plan.turns % 2) [w, d] = [d, w];
  for (let i = 0; i < (plan.turns || 0); i++) { n = turnNote(n, w, d); [w, d] = [d, w]; }
  return n;
}
// Turn a layout so that its entrance is on the bottom wall. Returns whether it had to be turned.
export function entranceDown(plan) {
  const all = plan.items.filter(it => it.kind === 'entrance'), ins = all.filter(it => !/exit/i.test(it.name || ''));
  const wall = it => { const b = body(it), gap = [plan.d - b.y - b.h, plan.w - b.x - b.w, b.y, b.x]; return gap.indexOf(Math.min(...gap)); }; // bottom, right, top, left
  const walls = (ins.length ? ins : all).map(wall), n = walls.includes(0) ? 0 : walls[0] || 0;
  for (let i = 0; i < n; i++) turnPlan(plan);
  return n > 0;
}

// Wall shelves joined by corner shelves are one aisle. Each run lists its fixtures from left to right as a shopper
// facing them sees them, which is clockwise on the plan. Only shelves that touch the corner (within 6 in) belong to it.
// Endcaps would end up in the middle of the run, so a shelf that has one stays on its own.
function runsIn(plan) {
  const out = new Map(), bends = plan.items.filter(it => isBend(it) && it.one);
  if (!bends.length) return out;
  const walls = plan.items.filter(o => o.kind === 'aisle' && o.sides === 1 && !o.at && !o.capA && !o.capB && lookOf(o) !== 'freezer');
  const next = new Map(), prev = new Map(), close = (a, b) => Math.abs(a - b) < 15.24;
  const link = (p, q) => { if (p && q && !next.has(p) && !prev.has(q)) { next.set(p, q); prev.set(q, p); } };
  bends.forEach(c => {
    const b = body(c), right = c.at[1] === 'r', low = c.at[0] === 'b';
    const H = walls.find(o => { const h = body(o); return !o.v && close(right ? h.x + h.w : h.x, right ? b.x : b.x + b.w) && close(low ? h.y + h.h : h.y, low ? b.y + b.h : b.y); });
    const V = walls.find(o => { const v = body(o); return o.v && close(low ? v.y + v.h : v.y, low ? b.y : b.y + b.h) && close(right ? v.x + v.w : v.x, right ? b.x + b.w : b.x); });
    link(right !== low ? H : V, c); link(c, right !== low ? V : H);
  });
  next.forEach((_, first) => {
    if (prev.has(first)) return;
    const run = [];
    for (let o = first; o; o = next.get(o)) run.push(o);
    run.forEach(o => out.set(o, run));
  });
  return out;
}
const leadOf = run => run.filter(o => !o.at).reduce((p, o) => runLen(o) > runLen(p) ? o : p); // its longest wall shelf gives the name
export const runOf = (plan, it) => runsIn(plan).get(it) || [it];
// One fixture for each aisle: of a run only the longest shelf.
export function aislesOf(plan) {
  const runs = runsIn(plan);
  return plan.items.filter(it => it.kind === 'aisle' && (!runs.has(it) || leadOf(runs.get(it)) === it));
}
// The number of a section, counted from the left or top of its fixture.
export function sectionNo(plan, it, i) {
  const run = runOf(plan, it), at = run.indexOf(it);
  if (run.length === 1) return endAt(it, false) === 'B' ? it.n - i : i + 1;
  const c = it.at ? it : run[at + 1] || run[at - 1], on = it.v ? c.at[1] === 'r' : c.at[0] === 't';
  return run.slice(0, at).reduce((t, o) => t + o.n, 0) + (on ? i + 1 : it.n - i);
}
export const endcapsOf = plan => plan.items.filter(it => it.kind === 'endcap' || it.kind === 'coldcap'); // the ones that stand on their own, open coolers too
// Its number among its own kind, and its name in the address and on the drawing: E1, E2, … and CE1, CE2, … for cooler endcaps.
export const endcapNo = (plan, it) => plan.items.filter(o => o.kind === it.kind).indexOf(it) + 1;
export const endcapKey = (plan, it) => (it.kind === 'coldcap' ? 'CE' : 'E') + endcapNo(plan, it);
export const aisleNo = (plan, it) => { const run = runOf(plan, it); return aislesOf(plan).indexOf(run.length > 1 ? leadOf(run) : it) + 1; };
// First door/bay number of a cooler or multideck (several coolers share one run of doors).
export const firstNo = (plan, it) => { let n = 1; for (const o of plan.items) { if (o === it) break; if (o.kind === it.kind) n += o.n; } return n; };
// Glass doors or open coolers that hold frozen items: their codes are F, counting on after the units of the frozen islands.
export const isFrozen = it => (it.kind === 'cooler' || it.kind === 'multideck') && (it.goods ? it.goods === 'frozen' : /freezer|frozen/i.test(it.name || ''));
// Coolers for fruit and vegetables only, apart from the grocery coolers: their codes are P, from 1.
export const isProduce = it => (it.kind === 'cooler' || it.kind === 'multideck') && (it.goods ? it.goods === 'produce' : /produce/i.test(it.name || ''));
export const codeLetter = it => (isFrozen(it) ? 'F' : isProduce(it) ? 'P' : 'C');
const iceUnits = o => (o.kind === 'aisle' && lookOf(o) === 'freezer' ? o.n * (o.sides === 1 ? 1 : 2) + (o.capD ? !!o.capA + !!o.capB : 0) : 0);
const sum = (l, f) => l.reduce((t, o) => t + f(o), 0);
// The number in its code on the drawing (C-14): multideck sections count on after the last cooler door, so no code is used twice.
// The other numbers stay as they are when a cooler turns into a freezer or a produce cooler.
export const codeNo = (plan, it) => isProduce(it) ? sum(plan.items.slice(0, plan.items.indexOf(it)).filter(isProduce), o => o.n) + 1 : isFrozen(it) ? sum(plan.items, iceUnits) + sum(plan.items.slice(0, plan.items.indexOf(it)).filter(isFrozen), o => o.n) + 1 : firstNo(plan, it) + (it.kind === 'multideck' ? plan.items.reduce((n, o) => n + (o.kind === 'cooler' ? o.n : 0), 0) : 0);
// The code of a unit of a frozen island, F-01 and on: side A, side B, then the freezers across its ends. at = 'A' or 'B' with the
// section number, or 'end' with the end's letter. A second island counts on.
export function iceCode(plan, it, at, no) {
  const before = sum(plan.items.slice(0, plan.items.indexOf(it)), iceUnits);
  const n = at === 'end' ? it.n * (it.sides === 1 ? 1 : 2) + caps(it).findIndex(c => c.end === no) + 1 : (at === 'B' ? it.n : 0) + no;
  return 'F-' + String(before + n).padStart(2, '0');
}
export function titleOf(plan, it) {
  if (it.kind === 'aisle') return `Aisle ${aisleNo(plan, it)}`;
  if (isShelving(it)) { const a = codeNo(plan, it), u = KINDS[it.kind].unit.toLowerCase(); return `${isFrozen(it) ? 'Freezer' : isProduce(it) ? 'Produce cooler' : KINDS[it.kind].label} · ${u}${it.n > 1 ? `s ${a}–${a + it.n - 1}` : ` ${a}`}`; }
  if (it.kind === 'coldcap') return it.name || `${KINDS.coldcap.label} ${endcapNo(plan, it)}`;
  return it.name || KINDS[it.kind].label;
}
// Give an aisle another number; the rest shift along.
export function renumber(plan, it, no) {
  const run = runOf(plan, it), leads = new Set(aislesOf(plan));
  if (run.length > 1) it = leadOf(run);
  const list = [...leads].filter(a => a !== it);
  list.splice(Math.max(0, Math.min(list.length, no - 1)), 0, it);
  plan.items = plan.items.map(o => leads.has(o) ? list.shift() : o);
}
export const newId = plan => 'f' + (Math.max(0, ...plan.items.map(i => +i.id.slice(1) || 0)) + 1);
export function newItem(plan, kind) {
  if (kind === 'bend') return { ...newItem(plan, 'aisle'), name: 'Corner shelf', n: 1, secW: 3.5 * FT, dep: 3.5 * FT, v: false, sides: 1, capA: false, capB: false, at: 'tl', front: 'straight', a: 2 * FT, b: 2 * FT, one: true }; // GUESS
  const { label, unit, ...k } = KINDS[kind];
  return { id: newId(plan), kind, name: '', x: 0, y: 0, ...k, ...(k.n ? { from: null } : {}) };
}
// The names under Add in the layout editor, and the fixture each one makes.
export const ADD = [['aisle', 'Aisle'], ['wall', 'Wall shelf'], ['bend', 'Corner shelf'], ['cooler', 'Cooler'], ['multideck', 'Multideck'], ['dairy', 'Dairy & drinks'], ['freezer', 'Freezer island'], ['counter', 'Service counter'], ['endcap', 'Endcap'], ['coldcap', 'Cooler endcap'], ['checkout', 'Checkout'], ['entrance', 'Entrance'], ['box', 'Other']];
const ADDED = { // GUESS: sizes of a freezer island and a counter, as on the layouts made so far
  wall: ['aisle', { sides: 1, capA: false, capB: false, dep: 2 * FT, name: 'Wall shelf' }],
  freezer: ['aisle', { look: 'freezer', name: 'Freezer island', secW: 5 * FT, dep: 6 * FT, shelves: 2, capA: false, capB: false }],
  dairy: ['multideck', { look: 'case', name: 'Dairy & drinks', n: 9, secW: 4 * FT }], // the black open cooler of LFM Pitt Meadows
  counter: ['multideck', { look: 'counter', name: 'Counter', n: 3, secW: 4 * FT, dep: 4 * FT, shelves: 3 }],
};
export const addItem = (plan, k) => ADDED[k] ? Object.assign(newItem(plan, ADDED[k][0]), ADDED[k][1]) : newItem(plan, k);
// Which name under Add a fixture belongs to.
export const addKind = it => isBend(it) ? 'bend' : it.kind === 'aisle' ? (lookOf(it) === 'freezer' ? 'freezer' : it.sides === 1 ? 'wall' : 'aisle') : it.kind === 'multideck' ? { counter: 'counter', case: 'dairy' }[lookOf(it)] || it.kind : it.kind;
// The same fixture as another kind: its place, size, direction, name, notes and photos stay. Sections and products stay too
// when both kinds keep them in the same list (an aisle and a wall shelf). Returns a new fixture and changes nothing.
export function asKind(plan, it, k) {
  const to = addItem(plan, k), b = body(it), same = it.kind === to.kind && isShelving(it), v = isShelving(it) || it.kind === 'coldcap' ? it.v : b.h > b.w;
  const plain = ['', addItem(plan, addKind(it)).name].includes(it.name || ''), len = v ? b.h : b.w, dep = v ? b.w : b.h;
  const out = same ? { ...it, sides: to.sides } : { ...to, x: it.x, y: it.y, v, dep, ...(it.pics ? { pics: it.pics } : {}), ...(it.sure ? { sure: it.sure } : {}) };
  Object.assign(out, { id: it.id, name: plain ? to.name : it.name });
  if (!same && isShelving(to)) { const w = k === 'multideck' ? 4 * FT : to.secW; out.n = Math.max(1, Math.round(len / w)); out.secW = len / out.n; }
  if (!isShelving(to)) out.len = len;
  if (to.kind === 'coldcap') out.face = v ? 'r' : 'b';
  if (to.kind === 'aisle' && (!same || k !== 'aisle')) out.capA = out.capB = false; // endcaps would make it longer
  if (!same && it.shape && shapeable(to)) out.shape = it.shape;
  delete out.look; delete out.goods; if (k !== 'freezer') ['open', 'capD', 'dryL', 'dryD', 'dryH'].forEach(f => delete out[f]);
  const look = { aisle: 'shelves', wall: 'shelves', freezer: 'freezer', multideck: 'fridge', dairy: 'case', counter: 'counter' }[k];
  if (look && (k === 'dairy' || addKind(out) !== k)) out.look = look; // picked by hand: that is what gives it its own screen in every store (js/fixtures.js)
  return out;
}
// Put it in the layout. On another list it goes last, so the numbers of the fixtures that were there stay as they are.
export function setKind(plan, it, k) {
  const to = asKind(plan, it, k), i = plan.items.indexOf(it);
  if (to.kind === it.kind) plan.items[i] = to; else { plan.items.splice(i, 1); plan.items.push(to); }
  return to;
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

// Put a copy beside the fixture it was made from: next to its long side if there is room, else at an end, else anywhere clear.
export function placeNext(plan, it, src) {
  const b = bounds(src), others = plan.items.filter(o => o !== it).map(bounds), long = b.h > b.w;
  for (const g of [4 * FT, 3 * FT, 2 * FT, FT, 0]) {
    const beside = [[b.w + g, 0], [-b.w - g, 0]], along = [[0, b.h + g], [0, -b.h - g]];
    for (const [dx, dy] of long ? [...beside, ...along] : [...along, ...beside]) {
      const n = { ...b, x: b.x + dx, y: b.y + dy };
      if (n.x < -.1 || n.y < -.1 || n.x + n.w > plan.w + .1 || n.y + n.h > plan.d + .1 || others.some(o => hit(n, o))) continue;
      it.x = src.x + dx; it.y = src.y + dy; return;
    }
  }
  placeFree(plan, it);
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
// Shelves nobody has measured: the ones of new sections.
const unknown = (secs, from) => { secs.slice(from).forEach(s => s.shelves.forEach(sh => { sh.est = 'none'; })); return secs; };
// Put the shelf heights that came with a layout on the sections. A section that holds products keeps its own.
function useHeights(secs, heights) {
  (heights || []).forEach((hs, i) => {
    if (hs && secs[i] && !secs[i].shelves.some(sh => sh.blocks.length)) secs[i].shelves = hs.map(h => ({ h, blocks: [], est: 'photo' }));
  });
  return secs;
}
// A shelf around a corner is as wide, for its products, as its front edge.
const sized = it => it && isBend(it) ? { ...it, secW: Math.max(20, bendLen(it)) } : it;
// The sections of one fixture of an aisle: the ones it has now, resized. In a run these are its own part of the planogram.
function buildAisle(st, it) {
  const old = it.from ? st.aisles[it.from - 1] : null, cut = it.off || 0;
  const now = q => !old ? [] : it.off == null ? old.sides[q] : q === 'A' ? old.sides.A.slice(it.off, it.off + it.had) : [];
  // sections with their own heights only change when this fixture's numbers were changed in the layout
  const ice = lookOf(it) === 'freezer', was = !ice && old && st.plan ? sized(st.plan.items.find(o => o.kind === 'aisle' && o.from === it.from && (o.off || 0) === cut)) || null : null, hs = it.heights || {}; // the units of a freezer all have the same shelves
  const side = q => {
    const secs = fit(now(q), sized(it), {}, ice, was);
    return !ice ? useHeights(unknown(secs, now(q).length), hs[q]) : sizeDry(it, secs);
  };
  const out = { old, cut, A: side('A'), B: it.sides === 1 ? [] : side('B') };
  delete it.heights;
  return out;
}
// Work out the planograms a layout needs. Changes nothing: returns { plan, aisles, doors, bays, ends, islands }.
// Planograms on the ends of an aisle (aisle.ends) go along with the aisle; js/ends.js has the details.
export function buildStore(st, src) {
  const plan = JSON.parse(JSON.stringify(src)), doors = [], bays = [];
  const aisles = aislesOf(plan).map((it, i) => {
    const run = runOf(plan, it), one = run.length === 1;
    let at = 0;
    const parts = run.map(o => buildAisle(st, o));
    run.forEach(o => { o.from = i + 1; if (one) { delete o.off; delete o.had; } else { o.off = at; o.had = o.n; at += o.n; } });
    const old = parts[run.indexOf(it)].old;
    return { ...(old && !(one && parts[0].cut) ? old : {}), num: i + 1, name: it.name || '', sides: { ...(old ? old.sides : {}), A: parts.flatMap(p => p.A), B: one ? parts[0].B : [] } };
  });
  const run = (kind, list, out, extra) => plan.items.filter(it => it.kind === kind).forEach(it => {
    const old = it.from ? list.slice(it.from - 1, it.from - 1 + it.had) : [];
    it.from = out.length + 1; it.had = it.n;
    out.push(...fit(old, it, extra));
  });
  run('cooler', st.cooler.doors, doors, { zone: 'Chilled' });
  run('multideck', st.multideck.sides.A, bays);
  const before = st.plan ? endcapsOf(st.plan) : [];
  const ends = endcapsOf(plan).map(it => {
    const rec = (st.ends || [])[before.findIndex(o => o.id === it.id)] || null;
    return rec && it.kind === 'coldcap' ? { ...rec, sides: { A: rec.sides.A.map(s => ({ ...s, w: it.len })) } } : rec; // its shelves are as wide as it is on the layout
  });
  const islands = Object.fromEntries(Object.entries(st.islands || {}).filter(([id]) => plan.items.some(it => it.id === id && it.kind === 'box')));
  return { plan, aisles, doors, bays, ends, islands };
}
const allSecs = (aisles, doors, bays, ends) => [...aisles.flatMap(a => [...a.sides.A, ...a.sides.B, ...Object.values(a.ends || {}).flatMap(e => e.sides.A)]), ...doors, ...bays, ...(ends || []).flatMap(e => e ? e.sides.A : [])];
const countBlocks = secs => secs.reduce((t, s) => t + s.shelves.reduce((u, sh) => u + sh.blocks.length, 0), 0);
// Shelves with more than fits. Products may cross sections on an aisle or a fridge, not between doors or on an endcap.
const countOver = (aisles, doors, bays, ends, widthOf) => [...aisles.flatMap(a => [a.sides.A, a.sides.B, ...Object.values(a.ends || {}).map(e => e.sides.A)]), ...doors.map(d => [d]), bays, ...(ends || []).map(e => e ? e.sides.A : [])].reduce((t, l) => t + overRows(l, widthOf), 0);
const onIslands = l => countBlocks(Object.values(l || {}).flatMap(r => Object.values(r.sides).flat()));
// Cooler endcaps were 187.5 cm (a HALO model) until the stores asked for 4 ft. One nobody confirmed at the old size gets
// narrower around its middle. Its products all stay, also the ones that are too many now.
export function narrowCoolers(st) {
  let changed = false;
  [st.plan, st.planDraft].forEach(p => p && p.items.forEach(it => {
    if (it.kind !== 'coldcap' || !near(it.len, 187.5) || it.sure && it.sure.len) return;
    it[it.v ? 'y' : 'x'] += (it.len - KINDS.coldcap.len) / 2; it.len = KINDS.coldcap.len; changed = true;
  }));
  if (changed && st.plan) endcapsOf(st.plan).forEach((it, i) => { const rec = it.kind === 'coldcap' && (st.ends || [])[i]; if (rec) rec.sides.A[0].w = it.len; });
  return changed;
}
// What making this layout final would do to the planograms.
export function changes(st, plan, widthOf) {
  const b = buildStore(st, plan), now = allSecs(st.aisles, st.cooler.doors, st.multideck.sides.A, st.ends), next = allSecs(b.aisles, b.doors, b.bays, b.ends);
  return {
    removed: countBlocks(now) - countBlocks(next) + onIslands(st.islands) - onIslands(b.islands),
    over: Math.max(0, countOver(b.aisles, b.doors, b.bays, b.ends, widthOf) - countOver(st.aisles, st.cooler.doors, st.multideck.sides.A, st.ends, widthOf)),
    aisles: [st.aisles.length, b.aisles.length], doors: [st.cooler.doors.length, b.doors.length], bays: [st.multideck.sides.A.length, b.bays.length],
  };
}
export function applyPlan(st, plan) {
  const b = buildStore(st, plan);
  st.aisles = b.aisles;
  st.cooler.doors = b.doors;
  st.multideck.sides.A = b.bays;
  if (b.ends.some(Boolean)) st.ends = b.ends; else delete st.ends;
  if (Object.keys(b.islands).length) st.islands = b.islands; else delete st.islands;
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
const aes = (key, use) => crypto.subtle.importKey('raw', unb64(key), 'AES-GCM', false, [use]);
export async function lockBytes(bytes, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(key, 'encrypt'), bytes));
  const out = new Uint8Array(12 + c.length); out.set(iv); out.set(c, 12);
  return out;
}
export async function unlockBytes(b, key) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await aes(key, 'decrypt'), b.slice(12)));
}
export async function lockPlan(plan, key) {
  return btoa(String.fromCharCode(...await lockBytes(new TextEncoder().encode(await packPlan(plan)), key)));
}
export async function unlockPlan(text, key) {
  return unpackPlan(new TextDecoder().decode(await unlockBytes(unb64(text.trim()), key)));
}

// Confirmed sizes (js/guess.js): numbers only.
function readSure(o) {
  const l = Object.entries(o || {}).filter(([k, v]) => ['len', 'dep', 'n', 'secW', 'shelves', 'shelfH', 'a', 'b', 'W', 'D', 'dryL', 'dryD', 'dryN', 'dryH'].includes(k) && Number.isFinite(v));
  return l.length ? Object.fromEntries(l) : null;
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
    if (o.open && it.kind === 'aisle') it.open = true;
    if (o.idle) it.idle = true;
    if (readSure(o.sure)) it.sure = readSure(o.sure);
    if (isShelving(it) && Object.hasOwn(GOODS, o.goods)) it.goods = o.goods;
    it.x = num(o.x, 0, 15000, 0); it.y = num(o.y, 0, 15000, 0); it.dep = num(o.dep, 10, 1500, it.dep);
    if (isShelving(it)) {
      it.n = Math.round(num(o.n, 1, 60, it.n)); it.secW = num(o.secW, 20, 610, it.secW);
      it.shelves = Math.round(num(o.shelves, 1, 12, it.shelves)); it.shelfH = num(o.shelfH, 8, 250, it.shelfH);
      const from = seen[it.kind] + 1;
      if (from <= have[it.kind]) { it.from = from; if (it.kind !== 'aisle') it.had = Math.min(it.n, have[it.kind] - from + 1); }
      seen[it.kind] += it.kind === 'aisle' ? 1 : it.n;
      if (it.kind === 'aisle') { it.sides = o.sides === 1 ? 1 : 2; it.capA = !!o.capA; it.capB = !!o.capB; if (Number.isFinite(o.capD)) it.capD = num(o.capD, 30, 305); Object.entries({ dryL: [30, 9000], dryD: [10, 305], dryH: [8, 250] }).forEach(([f, [lo, hi]]) => { if (Number.isFinite(o[f])) it[f] = num(o[f], lo, hi); }); }
      if (it.kind === 'aisle' && Object.hasOwn(CORNER_AT, o.at)) Object.assign(it, { at: o.at, front: Object.hasOwn(CORNER_FRONT, o.front) ? o.front : 'straight', a: num(o.a, 10, 305, 2 * FT), b: num(o.b, 10, 305, 2 * FT), one: o.one !== false, n: 1, sides: 1, capA: false, capB: false });
      if (it.kind === 'aisle' && o.heights) {
        const side = l => (Array.isArray(l) ? l : []).slice(0, it.n).map(hs => Array.isArray(hs) && hs.length && hs.length <= 12 && hs.every(h => h >= 8 && h <= 250) ? hs.map(Number) : null);
        it.heights = { A: side(o.heights.A), B: side(o.heights.B) };
      }
    } else {
      it.len = num(o.len, 30, 9000, it.len);
      if (shapeable(it) && readShape(o.shape)) it.shape = readShape(o.shape);
      if (it.kind === 'coldcap') it.face = it.v ? (o.face === 'l' ? 'l' : 'r') : (o.face === 't' ? 't' : 'b');
      if (it.kind === 'corner') {
        it.shelves = Math.round(num(o.shelves, 1, 12, it.shelves));
        if (Object.hasOwn(CORNER_AT, o.at)) it.at = o.at;
        if (Object.hasOwn(CORNER_FRONT, o.front)) it.front = o.front;
      }
    }
    plan.items.push(it);
  });
  // a run is one aisle: its fixtures share a number, and each has its own part of the planogram
  aislesOf(plan).forEach((lead, i) => {
    const run = runOf(plan, lead), old = st.aisles[i];
    let at = 0;
    run.forEach(o => { o.from = old ? i + 1 : null; if (run.length > 1) { o.off = at; o.had = old ? Math.max(0, Math.min(o.n, old.sides.A.length - at)) : 0; at += o.n; } });
  });
  if (readShape(src.shape)) plan.shape = readShape(src.shape);
  if (readSure(src.sure)) plan.sure = readSure(src.sure);
  const draws = readDraws(src.draws, plan.w, plan.d);
  if (draws.length) plan.draws = draws;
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

// What a note points at: { it } a fixture, { x, y } a spot on the floor, or null for the store as a whole.
// `q` = the photo entry of the note (js/sitepics.js), used while nobody has pointed the note somewhere else:
// q.to = a fixture id, checked against q.is (its title), because a saved layout can be numbered differently;
// or a spot [x, y] of the layout as first drawn; or 'store'.
export function spotOf(plan, n, q) {
  const item = id => plan.items.find(i => i.id === id), at = p => ({ x: p[0], y: p[1] });
  if (Array.isArray(n.to)) return at(n.to);
  if (n.to && item(n.to)) return { it: item(n.to) };
  if (q && q.to === 'store') return null;
  if (q && Array.isArray(q.to)) return at(turnedAt(plan, '', [0, 0], q.to).to);
  if (q && q.to) {
    const it = item(q.to);
    if (it && titleOf(plan, it) === q.is) return { it };
    const same = nearest({ items: plan.items.filter(i => titleOf(plan, i) === q.is) }, n);
    if (same) return { it: same.it };
  }
  const c = nearest(plan, n);
  return c && { it: c.it };
}

// Every measurement and note as plain text, to paste in a message. spot(note) says what a note points at.
export function planText(name, plan, unit, spot = n => spotOf(plan, n), guess = () => '') {
  const L = (v, s) => fmtLen(v, unit, s);
  const outline = (shape, b) => shape ? `, outline from its top left corner: ${cornersOf(shape, { x: 0, y: 0, w: b.w, h: b.h }).map(p => `(${L(p.x)}, ${L(p.y)}${p.r ? `, rounded ${L(p.r)}` : ''})`).join(' ')}` : '';
  return [`${name} layout`, `Store: ${L(plan.w)} wide × ${L(plan.d)} deep${outline(plan.shape, { w: plan.w, h: plan.d })}`, ...plan.items.map(it => {
    const size = isBend(it) ? `shelf around the ${CORNER_AT[it.at].toLowerCase()} corner, ${L(body(it).w)} × ${L(body(it).h)}, front ${CORNER_FRONT[it.front].toLowerCase()}, ${L(bendLen(it))} long, ${L(it.a)} deep at the ${it.at[1] === 'r' ? 'left' : 'right'} end and ${L(it.b)} at the ${it.at[0] === 'b' ? 'top' : 'bottom'} end, ${it.shelves} shelves ${L(it.shelfH, true)} apart` : isShelving(it) ? `${it.n} ${KINDS[it.kind].unit.toLowerCase()}${it.n > 1 ? 's' : ''} × ${L(it.secW)} = ${L(runLen(it))} long, ${L(it.dep)} deep, ${it.shelves} shelves ${L(it.shelfH, true)} apart` : `${L(it.len)} × ${L(it.dep)}${it.kind === 'corner' ? `, ${it.shelves} shelves, fills the ${CORNER_AT[it.at].toLowerCase()} corner, front ${CORNER_FRONT[it.front].toLowerCase()}` : ''}${it.kind === 'coldcap' ? `, open to the ${FACES[it.face]}` : ''}`;
    const run = runOf(plan, it), extra = it.kind === 'aisle' ? `${openTop(it) ? ', open-top freezer' : ''}${run.length > 1 ? `, part of one aisle with ${run.filter(o => o !== it).map(o => o.name || 'a shelf without a name').join(' and ')}` : ''}, ${it.sides === 1 ? 'one side' : 'two sides'}, ${it.capD && lookOf(it) === 'freezer' ? 'freezers turned sideways across the ends' : 'endcaps'}: ${[it['cap' + endAt(it, false)] && (it.v ? 'top' : 'left'), it['cap' + endAt(it, true)] && (it.v ? 'bottom' : 'right')].filter(Boolean).join(' + ') || 'none'}${dryTop(it) ? `, ${it.shelves - 1} dry shelves on top ${L(dryLen(it))} long, ${L(dryDepth(it))} deep, ${L(dryGap(it), true)} apart` : ''}` : '';
    return `${titleOf(plan, it)}${isShelving(it) && it.name ? ` (${it.name})` : ''}: ${size}${extra}, runs ${it.v ? 'top to bottom' : 'side to side'}, ${L(bounds(it).x)} from left wall, ${L(bounds(it).y)} from top wall${outline(it.shape, body(it))}${guess(it)}`;
  }), ...(plan.draws || []).map((o, i) => {
    const p = o.type === 'pen' && o.p.length > 12 ? Array.from({ length: 12 }, (_, j) => o.p[Math.round(j * (o.p.length - 1) / 11)]) : o.p;
    return `Drawn ${i + 1}${o.name ? ` (${o.name})` : ''}: ${DRAW_TYPES[o.type].toLowerCase()} ${DRAW_KINDS[o.kind].label.toLowerCase()}, ${L(drawLen(o))} long, ${L(o.dep)} ${o.kind === 'wall' ? 'thick' : 'deep'}, through ${p.map(q => `(${L(q[0])}, ${L(q[1])})`).join(' ')} from the left and top walls`;
  }), ...(plan.notes || []).map((n, i) => {
    const c = spot(n), p = c && !c.it ? c : n;
    return `Note ${i + 1}${c && c.it ? ` (about ${titleOf(plan, c.it)}${isShelving(c.it) && c.it.name ? `, ${c.it.name}` : ''})` : ''}, ${L(p.x)} from left wall, ${L(p.y)} from top wall: ${n.text.replace(/\s*\n\s*/g, ' / ')}`;
  })].join('\n');
}
