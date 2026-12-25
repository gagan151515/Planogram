// Shapes on a store layout, in cm. No DOM and no imports, so it can be tested.
// 1. A free outline for an area (item.shape) or for the store itself (plan.shape): corners in order, [{ x, y, r }].
//    x and y run from 0 to 1 across the box of the area, so the outline follows when it is resized. r = how far the
//    corner is rounded, in cm. No shape = a plain rectangle.
// 2. Walls and shelves drawn by hand, plan.draws = [{ id, kind, type, p, dep, name }], with p = points [x, y]:
//    line = 2 ends. curve = end, a point it passes through halfway, end. pen = many points.

export const DRAW_KINDS = { shelf: { label: 'Shelf', dep: 60.96 }, wall: { label: 'Wall', dep: 15.24 } };
export const DRAW_TYPES = { line: 'Straight', curve: 'Curved', pen: 'Freehand' };
const n2 = v => +v.toFixed(2), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// ---------- outlines ----------
export const RECT = () => [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
export const cornersOf = (shape, b) => (shape || RECT()).map(p => ({ x: b.x + p.x * b.w, y: b.y + p.y * b.h, ...(p.r ? { r: p.r } : {}) }));
export function boxOf(pts) {
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y), x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
// Corners in cm back to a shape inside the box b. A plain rectangle needs no shape: undefined.
export function shapeIn(pts, b) {
  const f = v => { const t = +v.toFixed(5); return t < 0 ? 0 : t > 1 ? 1 : t; };
  const s = pts.map(p => ({ x: f((p.x - b.x) / b.w), y: f((p.y - b.y) / b.h), ...(p.r > .5 ? { r: +p.r.toFixed(1) } : {}) }));
  const corner = p => (p.x < .001 || p.x > .999) && (p.y < .001 || p.y > .999);
  return s.length === 4 && s.every(p => !p.r && corner(p)) && new Set(s.map(p => Math.round(p.x) + ',' + Math.round(p.y))).size === 4 ? undefined : s;
}
// The two points where a rounded corner starts and ends. It never takes more than half of the edges beside it.
function bend(pts, i) {
  const p = pts[i], a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length];
  const la = Math.hypot(a.x - p.x, a.y - p.y), lb = Math.hypot(b.x - p.x, b.y - p.y), share = q => (q.r ? .5 : 1);
  const r = Math.min(p.r || 0, la * share(a), lb * share(b));
  if (r < .1) return null;
  return [{ x: p.x + (a.x - p.x) / la * r, y: p.y + (a.y - p.y) / la * r }, { x: p.x + (b.x - p.x) / lb * r, y: p.y + (b.y - p.y) / lb * r }];
}
export function outlinePath(pts, X = v => v, Y = v => v) {
  const at = p => `${n2(X(p.x))},${n2(Y(p.y))}`;
  return pts.map((p, i) => { const c = bend(pts, i), go = i ? 'L' : 'M'; return c ? `${go}${at(c[0])} Q${at(p)} ${at(c[1])}` : go + at(p); }).join(' ') + ' Z';
}
// The outline as plain points, with the rounded corners in small steps.
export function outlinePoly(pts) {
  return pts.flatMap((p, i) => {
    const c = bend(pts, i);
    return c ? [0, .25, .5, .75, 1].map(t => ({ x: (1 - t) ** 2 * c[0].x + 2 * t * (1 - t) * p.x + t * t * c[1].x, y: (1 - t) ** 2 * c[0].y + 2 * t * (1 - t) * p.y + t * t * c[1].y })) : [p];
  });
}
export function inside(poly, x, y) {
  let on = false;
  poly.forEach((a, i) => { const b = poly[(i + poly.length - 1) % poly.length]; if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) on = !on; });
  return on;
}
// Change corner i: 'square', 'round', 'cut' (slanted) or 'step' (a square bite out of it). size in cm.
export function changeCorner(pts, i, how, size) {
  const p = pts[i], out = pts.map(q => ({ ...q }));
  if (how === 'square') { delete out[i].r; return out; }
  if (how === 'round') { out[i].r = size; return out; }
  const c = bend(pts.map((q, j) => ({ x: q.x, y: q.y, ...(j === i ? { r: size } : {}) })), i);
  if (!c) return out;
  const [a, b] = c, mid = { x: a.x + b.x - p.x, y: a.y + b.y - p.y };
  out.splice(i, 1, ...(how === 'step' ? [a, mid, b] : [a, b]));
  return out;
}
// A quarter turn clockwise.
export const turnShape = s => s.map(p => ({ ...p, x: n5(1 - p.y), y: p.x }));
const n5 = v => +v.toFixed(5);
// Read a shape from a file. Anything odd gives undefined: a plain rectangle.
export function readShape(s) {
  if (!Array.isArray(s) || s.length < 3 || s.length > 40 || !s.every(p => p && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)) return undefined;
  return s.map(p => ({ x: +p.x, y: +p.y, ...(p.r > 0 && p.r < 3000 ? { r: +p.r } : {}) }));
}
// Where a label of lw × lh fits inside the outline: the clear spot closest to the middle, else the middle.
export function labelSpot(poly, b, lw, lh) {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, spots = [];
  for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) spots.push([b.x + b.w * i / 12, b.y + b.h * j / 12]);
  spots.sort((p, q) => Math.hypot(p[0] - cx, p[1] - cy) - Math.hypot(q[0] - cx, q[1] - cy));
  const fits = ([x, y]) => [-1, -.5, 0, .5, 1].every(u => [-1, 0, 1].every(v => inside(poly, x + u * lw / 2, y + v * lh / 2)));
  return spots.find(fits) || null;
}

// ---------- drawn walls and shelves ----------
// The control point of a curve that passes through its middle point.
const pull = ([a, m, b]) => [2 * m[0] - (a[0] + b[0]) / 2, 2 * m[1] - (a[1] + b[1]) / 2];
// A fresh curve between two ends bulges a quarter of its length to one side.
export const bulge = (a, b) => [a, [(a[0] + b[0]) / 2 + (b[1] - a[1]) * .25, (a[1] + b[1]) / 2 - (b[0] - a[0]) * .25], b];
export function drawPath(d, X = v => v, Y = v => v) {
  const at = p => `${n2(X(p[0]))},${n2(Y(p[1]))}`, p = d.p;
  if (d.type === 'curve') return `M${at(p[0])} Q${at(pull(p))} ${at(p[2])}`;
  if (d.type !== 'pen' || p.length < 3) return `M${at(p[0])} L${at(p[p.length - 1])}`;
  let s = `M${at(p[0])}`;
  for (let i = 1; i < p.length - 1; i++) s += ` Q${at(p[i])} ${at(i < p.length - 2 ? [(p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2] : p[i + 1])}`;
  return s;
}
// Points along it, to measure it and to put its name on it.
export function drawPoints(d) {
  if (d.type !== 'curve') return d.p;
  const [a, , b] = d.p, c = pull(d.p);
  return Array.from({ length: 21 }, (_, i) => { const t = i / 20; return [0, 1].map(k => (1 - t) ** 2 * a[k] + 2 * t * (1 - t) * c[k] + t * t * b[k]); });
}
export const drawLen = d => drawPoints(d).reduce((s, p, i, l) => i ? s + dist(p, l[i - 1]) : 0, 0);
export function drawMiddle(d) {
  const l = drawPoints(d); let left = drawLen(d) / 2;
  for (let i = 1; i < l.length; i++) { const s = dist(l[i], l[i - 1]); if (s >= left && s) { const t = left / s; return [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * t, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * t]; } left -= s; }
  return l[0];
}
// Fewer points for a freehand line: drop those closer than `off` to the line between their neighbours.
export function thin(p, off) {
  if (p.length < 3) return p;
  const a = p[0], b = p[p.length - 1], len = dist(a, b) || 1;
  let far = 0, at = 0;
  p.forEach((q, i) => { const d = dist(a, b) < .01 ? dist(q, a) : Math.abs((b[0] - a[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (b[1] - a[1])) / len; if (d > far) { far = d; at = i; } });
  return far <= off ? [a, b] : [...thin(p.slice(0, at + 1), off).slice(0, -1), ...thin(p.slice(at), off)];
}
export function readDraws(list, w, d) {
  const ok = q => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite), into = q => [Math.max(0, Math.min(w, q[0])), Math.max(0, Math.min(d, q[1]))];
  return (Array.isArray(list) ? list : []).slice(0, 200).filter(o => o && Object.hasOwn(DRAW_KINDS, o.kind) && Object.hasOwn(DRAW_TYPES, o.type) && Array.isArray(o.p) && o.p.length <= 400 && o.p.every(ok)
    && (o.type === 'line' ? o.p.length === 2 : o.type === 'curve' ? o.p.length === 3 : o.p.length > 1))
    .map((o, i) => ({ id: 'd' + (i + 1), kind: o.kind, type: o.type, p: o.p.map(into), dep: Number.isFinite(o.dep) ? Math.max(2, Math.min(300, o.dep)) : DRAW_KINDS[o.kind].dep, name: typeof o.name === 'string' ? o.name.slice(0, 40) : '' }));
}
