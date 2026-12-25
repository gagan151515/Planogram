// Draws a store layout (js/plan.js) as SVG: small on the home cards, and as a floor plan (js/plansheet.js)
// on the store map and in the layout editor.
import { esc } from './util.js';
import { sheetSvg } from './plansheet.js';
import { body, caps, lookOf, cornerPath } from './plan.js';

const LOOK = { cooler: ['#e6eceb', '#b9c9c8'], multideck: ['#e6eceb', '#b9c9c8'], aisle: ['#fff', '#c4b9a9'], entrance: ['#8a2a2a', '#8a2a2a'] };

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
  s += R({ x: 0, y: 0, w: plan.w, h: plan.d }, 'rx="3" fill="#faf8f3" stroke="#bfb5a5" stroke-width="1" data-floor');
  plan.items.forEach(it => {
    const b = body(it), [fill, line] = LOOK[o.real && it.kind === 'aisle' && lookOf(it) === 'freezer' ? 'cooler' : it.kind] || ['#efebe3', '#c4b9a9'];
    caps(it).forEach(c => { s += R(c, 'rx="2" fill="#efebe3" stroke="#c4b9a9" stroke-width=".8"'); });
    if (it.kind === 'corner') s += `<path d="${cornerPath(it, ox + b.x * k, oy + b.y * k, b.w * k, b.h * k)}" fill="${fill}" stroke="${line}" stroke-width=".8" stroke-linejoin="round"/>`;
    else s += R(b, `rx="1" fill="${fill}" stroke="${line}" stroke-width=".8"`);
  });
  return s + '</svg>';
}
