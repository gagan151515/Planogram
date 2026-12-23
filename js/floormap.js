// Top-view floor plan, adapted from design-source/pages.html map().
// Stores with a final layout (js/plan.js) are drawn from it instead.
// GUESS: the layout (cooler wall at the back, multideck on the left, aisles in a row,
// checkouts and entrance at the front) is the mockup's until real store layouts arrive.
import { fillHex } from './data.js';
import { planSvg, endSvg } from './planmap.js';
import { realFixtures } from './plan.js';
const ACC = '#8a2a2a';

export function floorMap(W, H, store, o = {}) {
  if (store.plan) return planSvg(store.plan, W, H, store.name, { ...o, real: realFixtures(store) });
  const n = store.aisles.length;
  const fills = o.fills || [];
  const p = W * .06;
  let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Floor plan of ${store.name.replace(/[<&"]/g, '')}">`;
  s += `<rect x="${p * .5}" y="${p * .5}" width="${W - p}" height="${H - p}" rx="${W * .02}" fill="#faf8f3" stroke="#d9d2c5" stroke-width="${o.sm ? 1 : 2}"/>`;
  // cooler back wall
  const cy = p * .5 + H * .03, ch = H * .075, doors = store.cooler.doors.length;
  s += `<g class="${o.sm ? '' : 'zone'}" data-go="cooler"><rect x="${p * 1.2}" y="${cy}" width="${W - p * 2.4}" height="${ch}" rx="4" fill="#e6eceb" stroke="#b9c9c8"/>`;
  for (let i = 1; i < doors; i++) { const x = p * 1.2 + (W - p * 2.4) / doors * i; s += `<line x1="${x}" x2="${x}" y1="${cy + 3}" y2="${cy + ch - 3}" stroke="#b9c9c8"/>`; }
  if (!o.sm) s += `<text x="${W / 2}" y="${cy + ch / 2 + 5}" text-anchor="middle" font-size="14" fill="#4d6766" pointer-events="none">Cooler wall · ${doors} doors</text>`;
  s += `</g>`;
  // multideck on the left wall
  const mx = p * .5 + W * .015, mw = W * .035, my = H * .2, mh = H * .5;
  s += `<g class="${o.sm ? '' : 'zone'}" data-go="multideck"><rect x="${mx}" y="${my}" width="${mw}" height="${mh}" rx="4" fill="#e6eceb" stroke="#b9c9c8"/>`;
  if (!o.sm) s += `<text transform="translate(${mx + mw / 2 + 5},${my + mh / 2}) rotate(-90)" text-anchor="middle" font-size="13" fill="#4d6766" pointer-events="none">Multideck</text>`;
  s += `</g>`;
  // aisles
  const ax0 = p + W * .07, ax1 = W - p * 1.6, ay = H * .24, ah = H * .46, gw = (ax1 - ax0) / n, aw = gw * .34;
  for (let i = 0; i < n; i++) {
    const x = ax0 + gw * i + gw * .33, f = fills[i];
    s += `<g data-aisle="${i + 1}">`;
    s += `<rect class="aisle-body" x="${x}" y="${ay}" width="${aw}" height="${ah}" rx="3" fill="#fff" stroke="#c4b9a9" stroke-width="${o.sm ? .8 : 1.2}"/>`;
    for (let k = 1; k < 3; k++) s += `<line x1="${x}" x2="${x + aw}" y1="${ay + ah / 3 * k}" y2="${ay + ah / 3 * k}" stroke="#d9d2c5" stroke-dasharray="3 3"/>`;
    s += `<line x1="${x + aw / 2}" x2="${x + aw / 2}" y1="${ay}" y2="${ay + ah}" stroke="#e9e3d8"/>`;
    // endcap spots at both ends
    [ay - aw * .62, ay + ah + aw * .12].forEach((y, q) => {
      const e = !o.sm && o.ends && o.ends[(i + 1) + 'AB'[q]];
      s += e ? endSvg({ x, y, w: aw, h: aw * .5 }, e) : `<rect x="${x}" y="${y}" width="${aw}" height="${aw * .5}" rx="2" fill="#efebe3" stroke="#c4b9a9"/>`;
    });
    const sf = o.sideFills && o.sideFills[i];
    if (sf && !o.sm) {
      // one fill line per side: Side A on the left edge, Side B on the right edge (colour = how full)
      sf.forEach((v, k) => {
        const fv = Math.min(100, v), bx = k ? x + aw - 7 : x + 3;
        s += `<rect x="${bx}" y="${ay + ah - 6 - (ah - 12) * fv / 100}" width="4" height="${(ah - 12) * fv / 100}" rx="2" fill="${fillHex(v)}" pointer-events="none"><title>Side ${k ? 'B' : 'A'} · ${v}% full</title></rect>`;
        s += `<text x="${k ? x + aw * .75 : x + aw * .25}" y="${ay + ah - 10}" text-anchor="middle" font-size="10" fill="#a39a8c" pointer-events="none">${k ? 'B' : 'A'}</text>`;
      });
    } else if (f != null && !o.sm) s += `<rect x="${x + 3}" y="${ay + ah - 6 - (ah - 12) * f / 100}" width="4" height="${(ah - 12) * f / 100}" rx="2" fill="${fillHex(f)}" pointer-events="none"/>`;
    if (!o.sm) {
      s += `<text x="${x + aw / 2}" y="${ay + ah + aw * .12 + aw * .5 + 22}" text-anchor="middle" font-size="15" font-weight="500" fill="#2a1f1c" pointer-events="none">${i + 1}</text>`;
      // click halves: left = Side A, right = Side B
      s += `<rect class="hit" data-side="A" x="${x}" y="${ay}" width="${aw / 2}" height="${ah}" rx="3"/>`;
      s += `<rect class="hit" data-side="B" x="${x + aw / 2}" y="${ay}" width="${aw / 2}" height="${ah}" rx="3"/>`;
    }
    s += `</g>`;
  }
  // checkouts + entrance
  const by = H * .82;
  for (let i = 0; i < (o.sm ? 3 : 4); i++) s += `<rect x="${p * 1.4 + i * W * .07}" y="${by}" width="${W * .045}" height="${H * .06}" rx="3" fill="#efebe3" stroke="#c4b9a9"/>`;
  if (!o.sm) s += `<text x="${p * 1.4}" y="${by - 10}" font-size="13" fill="#8c8079">Checkouts</text>`;
  const ex = W * .68;
  s += `<rect x="${ex}" y="${H - p * .5 - 4}" width="${W * .16}" height="8" rx="4" fill="${ACC}"/>`;
  if (!o.sm) s += `<text x="${ex + W * .08}" y="${H - p * .5 - 14}" text-anchor="middle" font-size="14" font-weight="600" fill="${ACC}">Entrance ↑</text>`;
  return s + '</svg>';
}
