// What a fixture looks like in the store, drawn at real scale from its sizes: the card that opens when the mouse is on a name
// under Add in the layout editor. Everything is built from blocks standing on the floor, painted from the back to the front.
// x = along the front, y = away from the shopper, z = up, all in cm. No DOM, so it can be tested.
import { body, bendPoly, isBend, isShelving, runLen, fmtLen, addKind } from './plan.js';
import { endShelfH, COLD } from './ends.js';

const U = [.95, .5], V = [.15, -.33];          // how x and y move a point to the right and down on the picture
const GOODS = ['#c98f6b', '#8fa67c', '#d8b765', '#b56a5c', '#7f9aa6', '#e0cfb4'], DRINKS = ['#7fa8b8', '#c98f6b', '#e9e2d2', '#8fa67c', '#d8b765', '#b56a5c'];
const STEEL = '#d9d3c8', PALE = '#f4f1ea', WOOD = '#c9a679', DARK = '#3b3532', COOL = '#dbe7ea', RED = '#8a2a2a';
const shade = (hex, f) => '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * f).toString(16).padStart(2, '0')).join('');
const BASE = 15; // cm under the lowest shelf

function scene() {
  let out = '', x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  const at = (x, y, z) => {
    const p = [x * U[0] + y * U[1], x * V[0] + y * V[1] - z];
    x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]);
    return p.map(v => v.toFixed(1)).join(',');
  };
  const face = (pts, fill, attr = '') => { out += `<path d="M${pts.map(p => at(...p)).join('L')}Z" fill="${fill}"${attr}/>`; };
  // a block on any convex floor shape: the sides that face us, then its top
  const prism = (poly, z0, z1, fill, attr) => {
    const cx = poly.reduce((t, p) => t + p[0], 0) / poly.length, cy = poly.reduce((t, p) => t + p[1], 0) / poly.length;
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length], mx = (p[0] + q[0]) / 2 - cx, my = (p[1] + q[1]) / 2 - cy;
      let nx = q[1] - p[1], ny = p[0] - q[0]; if (nx * mx + ny * my < 0) { nx = -nx; ny = -ny; }
      const len = Math.hypot(nx, ny) || 1, lit = (nx * .46 - ny * .89) / len; // how much this side faces us
      if (lit > .01) face([[...p, z0], [...q, z0], [...q, z1], [...p, z1]], shade(fill, .72 + .28 * Math.max(0, -ny / len)), attr);
    });
    face(poly.map(p => [...p, z1]), fill, attr);
  };
  const box = (x, y, z, w, d, h, fill, attr) => prism([[x, y], [x + w, y], [x + w, y + d], [x, y + d]], z, z + h, fill, attr);
  const svg = () => { const p = 6; return `<svg viewBox="${x0 - p} ${y0 - p} ${x1 - x0 + 2 * p} ${y1 - y0 + 2 * p}" stroke="#2a1f1c" stroke-width=".8" stroke-linejoin="round" aria-hidden="true">${out}</svg>`; };
  return { at, face, prism, box, svg, add: s => { out += s; } };
}

// A row of products from a to a + len on a shelf at height z with `room` above it. put(from, size, height, colour) draws one.
function row(len, z, room, colours, put) {
  const n = Math.max(2, Math.round(len / 17)), w = len / n, k = Math.round(z);
  for (let i = 0; i < n; i++) put(i * w + .8, w - 1.6, room * (.58 + ((i * 3 + k) % 4) * .06), colours[(Math.floor(i / 2) + k) % colours.length]);
}
// Shelves with their front to us (or, `side`, to the right). heights = the space above each shelf, from the bottom up.
function shelves(s, o) {
  const { x, y, len, dep, heights, base, fill = STEEL, goods = GOODS, side } = o, stock = Math.min(dep * .55, 30);
  const put = (a, d, z, w, dd, h, c, attr) => side ? s.box(x - d - dd, y + a, z, dd, w, h, c, attr) : s.box(x + a, y + d, z, w, dd, h, c, attr);
  let z = base;
  heights.forEach((h, i) => {
    if (i) put(0, 0, z - 3, len, dep, 3, fill);
    const items = [];
    row(len, z, h - 3, goods, (...a) => items.push(a));
    if (side) items.reverse();                   // the far ones first
    items.forEach(([a, w, hh, c]) => put(a, 3, z, w, stock, hh, c, ' stroke-width=".5"'));
    z += h;
  });
}
const even = it => Array.from({ length: it.shelves }, () => it.shelfH), sum = l => l.reduce((a, b) => a + b, 0);
// Lines on the front where one section ends and the next begins.
const posts = (s, it, z0, z1, w = 3, fill = STEEL) => { for (let i = 0; i <= it.n; i++) s.box(Math.min(i * it.secW, runLen(it) - w), -.5, z0, w, .5, z1 - z0, fill); };

const DRAW = {
  aisle(s, it) {
    const L = runLen(it), H = BASE + sum(even(it)), two = it.sides !== 1, deep = two ? it.dep / 2 : it.dep, cap = 60.96, ec = { heights: Array(6).fill(endShelfH(6)), base: BASE }, eh = BASE + sum(ec.heights);
    if (it.capA) { s.box(-cap, 0, 0, cap, it.dep, BASE, STEEL); ec.heights.reduce((z, h, i) => { if (i) s.box(-cap, 0, z - 3, cap, it.dep, 3, STEEL); for (let j = 5; j >= 0; j--) s.box(-cap + 3, (j + .05) * it.dep / 6, z, 26, it.dep / 6 * .9, h * (.55 + ((i + j) % 3) * .07), GOODS[((j >> 1) + i) % 6], ' stroke-width=".5"'); return z + h; }, BASE); s.box(-4, 0, 0, 4, it.dep, eh, PALE); }
    s.box(0, 0, 0, L, it.dep, BASE, STEEL);
    s.box(0, deep - 2, BASE, L, 4, H - BASE, PALE);
    shelves(s, { x: 0, y: 0, len: L, dep: deep - 2, heights: even(it), base: BASE });
    posts(s, it, 0, H);
    if (it.capB) { s.box(L, 0, 0, 4, it.dep, eh, PALE); s.box(L + 4, 0, 0, cap - 4, it.dep, BASE, STEEL); shelves(s, { x: L + cap, y: 0, len: it.dep, dep: cap - 4, side: true, ...ec }); }
  },
  bend(s, it) {
    const H = BASE + sum(even(it)), at = p => [p.x, it.dep - p.y], poly = bendPoly({ ...it, x: 0, y: 0 }).map(at), F = poly.slice(2, -1), a = F[0], b = F[F.length - 1]; // the front, right end to left end
    s.box(0, it.dep, 0, it.secW, 3, H, PALE); s.box(-3, 0, 0, 3, it.dep + 3, H, PALE);
    s.prism(poly, 0, BASE, STEEL);
    let z = BASE;
    even(it).forEach((h, i) => {
      if (i) s.prism(poly, z - 3, z, STEEL);
      for (let j = 5; j >= 0; j--) {             // six products side by side along the slanted front, the left ones first
        const p = t => [a[0] + (b[0] - a[0]) * t - 2, a[1] + (b[1] - a[1]) * t + 2], p1 = p(j / 6 + .02), p2 = p((j + 1) / 6 - .02), in20 = q => [q[0] - 14, q[1] + 14];
        s.prism([p1, p2, in20(p2), in20(p1)], z, z + (h - 3) * (.62 + ((j + i) % 3) * .07), GOODS[(Math.floor(j / 2) + i) % 6], ' stroke-width=".5"');
      }
      z += h;
    });
  },
  cooler(s, it) {
    const L = runLen(it), base = 14, H = base + sum(even(it)), top = H + 22;
    s.box(0, it.dep - 4, 0, L, 4, top, COOL); s.box(0, 6, 0, L, it.dep - 10, base, DARK); s.box(0, 6, 0, 4, it.dep - 10, top, COOL);
    shelves(s, { x: 4, y: 8, len: L - 8, dep: it.dep - 14, heights: even(it), base, goods: DRINKS });
    s.box(L - 4, 0, 0, 4, it.dep, top, COOL); s.box(0, 0, H, L, it.dep, 22, COOL);
    for (let i = 0; i < it.n; i++) {
      const x = i * it.secW, w = it.secW, pane = (a, b, c, d) => [[a, 0, c], [b, 0, c], [b, 0, d], [a, 0, d]];
      s.face(pane(x + 3, x + w - 3, base + 3, H - 3), '#bcdbe6', ' fill-opacity=".34"');
      s.face(pane(x + w * .2, x + w * .42, base + 6, H - 6), '#ffffff', ' fill-opacity=".28" stroke="none"');
      s.face([...pane(x, x + w, base, H), [x, 0, base], [x + 5, 0, base + 5], [x + 5, 0, H - 5], [x + w - 5, 0, H - 5], [x + w - 5, 0, base + 5], [x + 5, 0, base + 5]], DARK, ' stroke="none"');
      s.box(x + w - 13, -4, 80, 3, 4, 60, STEEL);
    }
    s.box(0, 0, 0, L, 6, base, DARK);
  },
  // An open fridge: no doors, a cold deck at the bottom and a roof with the light.
  open(s, o) {
    const { len: L, dep: D, heights, base, roof, body: fill, n = 1, secW, glass } = o, H = base + sum(heights), top = H + roof;
    s.box(0, D - 6, 0, L, 6, top, fill); s.box(0, 0, 0, 5, D, top, fill);
    s.box(0, 0, 0, L, D - 6, base, fill);
    shelves(s, { x: 5, y: 4, len: L - 10, dep: D - 12, heights, base, goods: DRINKS, fill: fill === DARK ? '#6d6662' : STEEL });
    for (let i = 1; i < n; i++) s.box(i * secW - 1.5, 2, base, 3, 1, H - base, STEEL);
    s.box(L - 5, 0, 0, 5, D, top, glass ? '#6d6662' : fill); s.box(0, 0, H, L, D, roof, fill);
    s.box(5, -1, H, L - 10, 1, 3, '#fff6cf');
  },
  // Chest freezers with glass lids, and the dry shelves that hang above them.
  freezer(s, it) {
    const L = runLen(it), D = it.dep, H = 82, up = it.shelves - 1, sd = Math.min(60, D / 2), y = (D - sd) / 2, z = 118;
    s.box(0, 0, 0, L, D, 14, DARK); s.box(0, 0, 14, L, D, H - 14, '#eef1f1');
    const lid = (x, w, a, d) => s.box(x + 5, a, H, w - 10, d, 4, '#a9ccd9');
    const side = a => { for (let i = 0; i < it.n; i++) { lid(i * it.secW, it.secW / 2, a, D / 2 - 12); lid((i + .5) * it.secW, it.secW / 2, a, D / 2 - 12); } };
    side(D / 2 + 6);
    if (up) {
      const heights = Array(up).fill(it.shelfH), top = z + sum(heights);
      for (let i = 0; i <= it.n; i++) s.box(Math.min(i * it.secW, L - 4), D / 2 - 2, H, 4, 4, top - H, STEEL);
      s.box(0, D / 2 - 1, z, L, 2, top - z, PALE); s.box(0, y, z - 3, L, sd, 3, STEEL);
      shelves(s, { x: 0, y, len: L, dep: sd / 2, heights, base: z });
    }
    side(6);
  },
  counter(s, it) {
    const L = runLen(it), D = it.dep, H = 72, glass = (pts, o) => s.face(pts, '#bcdbe6', ` fill-opacity="${o}"`);
    s.box(0, 0, 0, L, D, 12, DARK); s.box(0, 0, 12, L, D, H - 12, COOL); s.box(0, D * .72, H, L, D * .28, 50, COOL);
    for (let r = 2; r >= 0; r--) for (let i = 0; i < it.n * 4; i++) { const w = L / it.n / 4; s.box(i * w + 3, 8 + r * D * .2, H, w - 6, D * .16, 7 + ((i + r) % 3) * 3, ['#c4705f', '#e3b7a0', '#d9a441', '#e9e2d2', '#a8574a'][(i * 2 + r) % 5], ' stroke-width=".5"'); }
    glass([[L, 0, H], [L, D * .72, H], [L, D * .72, H + 50], [L, D * .3, H + 50]], .35);
    glass([[0, 0, H], [L, 0, H], [L, D * .3, H + 50], [0, D * .3, H + 50]], .3); glass([[0, D * .3, H + 50], [L, D * .3, H + 50], [L, D * .72, H + 50], [0, D * .72, H + 50]], .5);
    for (let i = 1; i < it.n; i++) s.face([[i * it.secW, 0, H], [i * it.secW, D * .3, H + 50]], 'none');
  },
  multideck(s, it) { DRAW.open(s, { len: runLen(it), dep: it.dep, heights: even(it), base: 38, roof: 18, body: COOL, n: it.n, secW: it.secW }); },
  coldcap(s, it) { DRAW.open(s, { len: it.len, dep: it.dep, heights: COLD.spaces.slice().reverse(), base: COLD.deck, roof: COLD.h - COLD.deck - sum(COLD.spaces), body: DARK, glass: true }); },
  endcap(s, it) {
    const heights = Array(6).fill(endShelfH(6)), H = BASE + sum(heights);
    s.box(0, 0, 0, it.len, it.dep, BASE, STEEL); s.box(0, it.dep - 4, BASE, it.len, 4, H - BASE + 24, PALE);
    shelves(s, { x: 0, y: 0, len: it.len, dep: it.dep - 4, heights, base: BASE });
    s.box(6, it.dep - 6, H, it.len - 12, 2, 20, RED);
  },
  checkout(s, it) {
    const L = it.len, D = it.dep;
    s.box(0, 0, 0, L, D, 86, WOOD); s.box(4, 12, 86, L * .58, D - 24, 3, DARK);
    [[14, 18, 24, '#b56a5c'], [44, 14, 30, '#8fa67c'], [70, 20, 18, '#d8b765']].forEach(([x, w, h, c]) => s.box(x, 30, 89, w, 20, h, c));
    s.box(L * .74, D * .62, 86, 5, 5, 24, DARK); s.box(L * .64, D * .6, 108, 38, 4, 26, DARK); s.box(L * .8, 14, 86, 14, 12, 8, DARK);
  },
  entrance(s, it) {
    const L = it.len, D = it.dep, H = 215;
    s.box(-55, 0, 0, 55, D, H + 45, PALE); s.box(0, 0, H, L, D, 45, RED);
    [0, 1, 2, 3].forEach(i => { const x = i * L / 4, w = L / 4, pane = (a, b, c, d) => [[a, D / 2, c], [b, D / 2, c], [b, D / 2, d], [a, D / 2, d]]; s.face(pane(x, x + w, 0, H), '#bcdbe6', ` fill-opacity="${i % 3 ? .3 : .6}" stroke-width="3"`); });
    s.box(L, 0, 0, 55, D, H + 45, PALE); s.box(0, 0, H, L, D, 45, RED);
  },
  box(s, it) {
    const L = it.len, D = it.dep, h = 78, n = 4, w = L / n;
    [[4, D - 10], [L - 10, D - 10], [4, 4], [L - 10, 4]].forEach(([x, y]) => s.box(x, y, 0, 6, 6, h, shade(WOOD, .8)));
    s.box(0, 0, h - 8, L, D, 8, WOOD);
    for (let r = 1; r >= 0; r--) for (let i = 0; i < n; i++) {
      const x = i * w + 2, y = r * D / 2 + 2, d = D / 2 - 4, c = ['#8fa67c', '#c4553f', '#e0a63f', '#7c9a5a', '#d8b765', '#a3b86c', '#b56a5c', '#cf8740'][r * n + i];
      s.box(x, y, h, w - 4, d, 14, shade(WOOD, .93));
      for (let q = 2; q >= 0; q--) for (let p = 0; p < 4; p++) { const [cx, cy] = s.at(x + (p + .5) * (w - 4) / 4, y + (q + .5) * d / 3, h + 17).split(','); s.add(`<circle cx="${cx}" cy="${cy}" r="${w / 8.5}" fill="${c}" stroke-width=".5"/>`); }
    }
  },
};
// Someone of 1.7 m beside it, to see how big it is.
function person(s, x, y) {
  const [cx, cy] = s.at(x, y, 0).split(',').map(Number); s.at(x - 22, y, 172); s.at(x + 22, y, 0);
  s.add(`<g transform="translate(${cx} ${cy})" fill="#a79c90" stroke="none"><circle cy="-158" r="12"/><path d="M-20-128Q-20-142-8-142H8Q20-142 20-128V-76Q20-70 15-70T11-76V-6Q11 0 6 0T1-6V-66H-1V-6Q-1 0-6 0T-11-6V-76Q-11-70-15-70T-20-76Z"/></g>`);
}
export function fixtureSvg(it) {
  const s = scene();
  const k = addKind(it); (DRAW[k === 'wall' ? 'aisle' : k] || DRAW.box)(s, it);
  person(s, it.capA ? -115 : it.kind === 'entrance' ? -90 : -45, -20);
  return s.svg();
}

const TELL = {
  aisle: 'Shelves on both sides, with an endcap on each end.', wall: 'Shelves on one side, to stand against a wall.', bend: 'Fills the corner between two wall shelves.',
  cooler: 'A cold wall with glass doors.', multideck: 'An open cooler without doors.', freezer: 'Chest freezers with glass lids, and a dry shelf above.', counter: 'A counter with a glass front, for deli, meat or fish.', endcap: 'A set of shelves that stands on its own.', coldcap: 'An open drinks cooler, for near the registers.',
  checkout: 'A counter with a till.', entrance: 'The doors of the store.', box: 'A table or any other area. Type its own name and size.',
};
// One line on what it is, and its size when it is added.
export function tellOf(kind, it, unit) {
  const L = v => fmtLen(v, unit), b = body(it), one = { aisle: 'section', cooler: 'door', multideck: 'section' }[it.kind];
  const run = isBend(it) ? `${L(b.w)} × ${L(b.h)}` : isShelving(it) ? `${it.n} ${one}${it.n > 1 ? 's' : ''} of ${L(it.secW)}, ${L(it.dep)} deep` : `${L(it.len)} × ${L(it.dep)}`;
  return { what: TELL[kind], size: run + (isShelving(it) ? `, ${it.shelves} shel${it.shelves > 1 ? 'ves' : 'f'}` : '') };
}
