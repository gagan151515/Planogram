// Top-view floor plan, adapted from design-source/pages.html map().
// GUESS: the layout (cooler wall at the back, multideck on the left, aisles in a row,
// checkouts and entrance at the front) is the mockup's until real store layouts arrive.
import { fillHex } from './data.js';
const ACC = '#10110f';

export function floorMap(W, H, store, o = {}) {
  const n = store.aisles.length;
  const fills = o.fills || [];
  const p = W * .06;
  let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Floor plan of ${store.name.replace(/[<&"]/g, '')}">`;
  s += `<rect x="${p * .5}" y="${p * .5}" width="${W - p}" height="${H - p}" rx="${W * .02}" fill="#fbfaf7" stroke="#d8d5cd" stroke-width="${o.sm ? 1 : 2}"/>`;
  // cooler back wall
  const cy = p * .5 + H * .03, ch = H * .075, doors = store.cooler.doors.length;
  s += `<g class="${o.sm ? '' : 'zone'}" data-go="cooler"><rect x="${p * 1.2}" y="${cy}" width="${W - p * 2.4}" height="${ch}" rx="4" fill="#e8f1f8" stroke="#b9d3e6"/>`;
  for (let i = 1; i < doors; i++) { const x = p * 1.2 + (W - p * 2.4) / doors * i; s += `<line x1="${x}" x2="${x}" y1="${cy + 3}" y2="${cy + ch - 3}" stroke="#b9d3e6"/>`; }
  if (!o.sm) s += `<text x="${W / 2}" y="${cy + ch / 2 + 5}" text-anchor="middle" font-size="14" fill="#4b6a82" pointer-events="none">Cooler wall · ${doors} doors</text>`;
  s += `</g>`;
  // multideck on the left wall
  const mx = p * .5 + W * .015, mw = W * .035, my = H * .2, mh = H * .5;
  s += `<g class="${o.sm ? '' : 'zone'}" data-go="multideck"><rect x="${mx}" y="${my}" width="${mw}" height="${mh}" rx="4" fill="#e8f1f8" stroke="#b9d3e6"/>`;
  if (!o.sm) s += `<text transform="translate(${mx + mw / 2 + 5},${my + mh / 2}) rotate(-90)" text-anchor="middle" font-size="13" fill="#4b6a82" pointer-events="none">Multideck</text>`;
  s += `</g>`;
  // aisles
  const ax0 = p + W * .07, ax1 = W - p * 1.6, ay = H * .24, ah = H * .46, gw = (ax1 - ax0) / n, aw = gw * .34;
  for (let i = 0; i < n; i++) {
    const x = ax0 + gw * i + gw * .33, f = fills[i];
    s += `<g data-aisle="${i + 1}">`;
    s += `<rect class="aisle-body" x="${x}" y="${ay}" width="${aw}" height="${ah}" rx="3" fill="#fff" stroke="#bdb9ae" stroke-width="${o.sm ? .8 : 1.2}" style="animation-delay:${(o.sm ? 600 : 120) + i * 55}ms"/>`;
    for (let k = 1; k < 3; k++) s += `<line x1="${x}" x2="${x + aw}" y1="${ay + ah / 3 * k}" y2="${ay + ah / 3 * k}" stroke="#d8d5cd" stroke-dasharray="3 3"/>`;
    s += `<line x1="${x + aw / 2}" x2="${x + aw / 2}" y1="${ay}" y2="${ay + ah}" stroke="#ebe8e1"/>`;
    // endcap spots at both ends
    [ay - aw * .62, ay + ah + aw * .12].forEach(y => s += `<rect class="${o.sm ? '' : 'ecspot'}" data-go="endcap" x="${x}" y="${y}" width="${aw}" height="${aw * .5}" rx="2" fill="#f1efe9" stroke="#bdb9ae" ${o.sm ? '' : 'style="cursor:pointer"'}/>`);
    if (f != null && !o.sm) s += `<rect x="${x + 3}" y="${ay + ah - 6 - (ah - 12) * f / 100}" width="4" height="${(ah - 12) * f / 100}" rx="2" fill="${fillHex(f)}" pointer-events="none"/>`;
    if (!o.sm) {
      s += `<text x="${x + aw / 2}" y="${ay + ah + aw * .12 + aw * .5 + 22}" text-anchor="middle" font-size="15" font-weight="500" fill="#141414" pointer-events="none">${i + 1}</text>`;
      // click halves: left = Side A, right = Side B
      s += `<rect class="hit" data-side="A" x="${x}" y="${ay}" width="${aw / 2}" height="${ah}" rx="3"/>`;
      s += `<rect class="hit" data-side="B" x="${x + aw / 2}" y="${ay}" width="${aw / 2}" height="${ah}" rx="3"/>`;
    }
    s += `</g>`;
  }
  // checkouts + entrance
  const by = H * .82;
  for (let i = 0; i < (o.sm ? 3 : 4); i++) s += `<rect x="${p * 1.4 + i * W * .07}" y="${by}" width="${W * .045}" height="${H * .06}" rx="3" fill="#f1efe9" stroke="#bdb9ae"/>`;
  if (!o.sm) s += `<text x="${p * 1.4}" y="${by - 10}" font-size="13" fill="#8a877f">Checkouts</text>`;
  const ex = W * .68;
  s += `<rect x="${ex}" y="${H - p * .5 - 4}" width="${W * .16}" height="8" rx="4" fill="${ACC}"/>`;
  if (!o.sm) s += `<text x="${ex + W * .08}" y="${H - p * .5 - 14}" text-anchor="middle" font-size="14" font-weight="600" fill="${ACC}">Entrance ↑</text>`;
  return s + '</svg>';
}
