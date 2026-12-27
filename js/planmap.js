// Draws a store layout (js/plan.js) as SVG: small on the home cards, and as a floor plan (js/plansheet.js)
// on the store map and in the layout editor.
import { esc } from './util.js';
import { sheetSvg } from './plansheet.js';
import { body, caps, lookOf, cornerPath, isBend, bendPoly } from './plan.js';
import { cornersOf, outlinePath, drawPath } from './shapes.js';

const LOOK = { cooler: ['#e6eceb', '#b9c9c8'], coldcap: ['#cfe3ec', '#2f6f8a'], multideck: ['#e6eceb', '#b9c9c8'], aisle: ['#fff', '#c4b9a9'], entrance: ['#8a2a2a', '#8a2a2a'] };

// Fit the store in W × H px. Returns the scale and the offset of the back-left corner.
export function fitPlan(plan, W, H, pad) {
  const k = Math.min((W - pad * 2) / plan.w, (H - pad * 2) / plan.d);
  return { k, ox: (W - plan.w * k) / 2, oy: (H - plan.d * k) / 2 };
}

// o: { sm, sideFills, ends, edit, pad, real }. real = this store's fixtures have their own look. ends = { key: { key, promo, fill } }, see js/ends.js
export function planSvg(plan, W, H, name, o = {}) {
  if (!o.sm) return sheetSvg(plan, W, H, name, o);
  const { k, ox, oy } = fitPlan(plan, W, H, o.pad ?? 5);
  const R = (r, attr) => `<rect x="${ox + r.x * k}" y="${oy + r.y * k}" width="${r.w * k}" height="${r.h * k}" ${attr}/>`;
  let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Floor plan of ${esc(name)}">`;
  const X = v => ox + v * k, Y = v => oy + v * k, S = (shape, b, attr) => `<path d="${outlinePath(cornersOf(shape, b), X, Y)}" ${attr}/>`, all = { x: 0, y: 0, w: plan.w, h: plan.d };
  s += plan.shape ? S(plan.shape, all, 'fill="#faf8f3" stroke="#bfb5a5" stroke-width="1" data-floor') : R(all, 'rx="3" fill="#faf8f3" stroke="#bfb5a5" stroke-width="1" data-floor');
  plan.items.forEach(it => {
    const b = body(it), [fill, line] = LOOK[o.real && it.kind === 'aisle' && lookOf(it) === 'freezer' ? 'cooler' : it.kind] || ['#efebe3', '#c4b9a9'];
    caps(it).forEach(c => { s += R(c, o.real && it.capD && lookOf(it) === 'freezer' ? `rx="1" fill="${fill}" stroke="${line}" stroke-width=".8"` : 'rx="2" fill="#efebe3" stroke="#c4b9a9" stroke-width=".8"'); });
    if (it.kind === 'corner') s += `<path d="${cornerPath(it, ox + b.x * k, oy + b.y * k, b.w * k, b.h * k)}" fill="${fill}" stroke="${line}" stroke-width=".8" stroke-linejoin="round"/>`;
    else if (isBend(it)) s += `<path d="M${bendPoly(it).map(p => `${X(p.x).toFixed(2)},${Y(p.y).toFixed(2)}`).join(' L')}Z" fill="${fill}" stroke="${line}" stroke-width=".8" stroke-linejoin="round"/>`;
    else if (it.shape) s += S(it.shape, b, `fill="${fill}" stroke="${line}" stroke-width=".8"`);
    else s += R(b, `rx="1" fill="${fill}" stroke="${line}" stroke-width=".8"`);
  });
  (plan.draws || []).forEach(o => { s += `<path d="${drawPath(o, X, Y)}" fill="none" stroke="${o.kind === 'wall' ? '#8f8577' : '#c4b9a9'}" stroke-width="${Math.max(1, o.dep * k)}"/>`; });
  return s + '</svg>';
}
