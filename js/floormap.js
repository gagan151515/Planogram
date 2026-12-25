// Top-view floor plan, adapted from design-source/pages.html map().
// Only for the home card of a store without a final layout. Everything else is drawn from a layout (js/plan.js).
// GUESS: the layout (cooler wall at the back, multideck on the left, aisles in a row,
// checkouts and entrance at the front) is the mockup's until real store layouts arrive.
import { planSvg } from './planmap.js';
import { realFixtures, defaultPlan } from './plan.js';
const ACC = '#8a2a2a';

export function floorMap(W, H, store, o = {}) {
  if (store.plan || !o.sm) return planSvg(store.plan || defaultPlan(store), W, H, store.name, { ...o, real: realFixtures(store) });
  // the home card of a store without a final layout
  const n = store.aisles.length;
  const p = W * .06;
  let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Floor plan of ${store.name.replace(/[<&"]/g, '')}">`;
  s += `<rect x="${p * .5}" y="${p * .5}" width="${W - p}" height="${H - p}" rx="${W * .02}" fill="#faf8f3" stroke="#d9d2c5" stroke-width="1"/>`;
  // cooler back wall
  const cy = p * .5 + H * .03, ch = H * .075, doors = store.cooler.doors.length;
  s += `<g><rect x="${p * 1.2}" y="${cy}" width="${W - p * 2.4}" height="${ch}" rx="4" fill="#e6eceb" stroke="#b9c9c8"/>`;
  for (let i = 1; i < doors; i++) { const x = p * 1.2 + (W - p * 2.4) / doors * i; s += `<line x1="${x}" x2="${x}" y1="${cy + 3}" y2="${cy + ch - 3}" stroke="#b9c9c8"/>`; }
  s += `</g>`;
  // multideck on the left wall
  const mx = p * .5 + W * .015, mw = W * .035, my = H * .2, mh = H * .5;
  s += `<g><rect x="${mx}" y="${my}" width="${mw}" height="${mh}" rx="4" fill="#e6eceb" stroke="#b9c9c8"/>`;
  s += `</g>`;
  // aisles
  const ax0 = p + W * .07, ax1 = W - p * 1.6, ay = H * .24, ah = H * .46, gw = (ax1 - ax0) / n, aw = gw * .34;
  for (let i = 0; i < n; i++) {
    const x = ax0 + gw * i + gw * .33;
    s += `<g>`;
    s += `<rect x="${x}" y="${ay}" width="${aw}" height="${ah}" rx="3" fill="#fff" stroke="#c4b9a9" stroke-width=".8"/>`;
    for (let k = 1; k < 3; k++) s += `<line x1="${x}" x2="${x + aw}" y1="${ay + ah / 3 * k}" y2="${ay + ah / 3 * k}" stroke="#d9d2c5" stroke-dasharray="3 3"/>`;
    s += `<line x1="${x + aw / 2}" x2="${x + aw / 2}" y1="${ay}" y2="${ay + ah}" stroke="#e9e3d8"/>`;
    // endcap spots at both ends
    [ay - aw * .62, ay + ah + aw * .12].forEach(y => { s += `<rect x="${x}" y="${y}" width="${aw}" height="${aw * .5}" rx="2" fill="#efebe3" stroke="#c4b9a9"/>`; });
    s += `</g>`;
  }
  // checkouts + entrance
  const by = H * .82;
  for (let i = 0; i < 3; i++) s += `<rect x="${p * 1.4 + i * W * .07}" y="${by}" width="${W * .045}" height="${H * .06}" rx="3" fill="#efebe3" stroke="#c4b9a9"/>`;
  const ex = W * .68;
  s += `<rect x="${ex}" y="${H - p * .5 - 4}" width="${W * .16}" height="8" rx="4" fill="${ACC}"/>`;
  return s + '</svg>';
}
