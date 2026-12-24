// Draws a store layout (js/plan.js) as SVG: on the store map, the home cards and in the layout editor.
import { fillHex } from './data.js';
import { esc } from './util.js';
import { KINDS, isShelving, body, caps, titleOf, aisleNo, endcapsOf, lookOf, cornerPath, curves, curvedPath } from './plan.js';

const LOOK = { cooler: ['#e6eceb', '#b9c9c8'], multideck: ['#e6eceb', '#b9c9c8'], aisle: ['#fff', '#c4b9a9'], entrance: ['#8a2a2a', '#8a2a2a'] };

const CURVE = 45; // cm: how round a curved corner is drawn

// Fit the store in W × H px. Returns the scale and the offset of the back-left corner.
export function fitPlan(plan, W, H, pad) {
  const k = Math.min((W - pad * 2) / plan.w, (H - pad * 2) / plan.d);
  return { k, ox: (W - plan.w * k) / 2, oy: (H - plan.d * k) / 2 };
}

// An endcap on the map. e = { key, promo, fill }: promo is red with a star, regular shows how full it is.
// r = { x, y, w, h } in px, and `path` when its corners are curved.
export function endSvg(r, e) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2, R = Math.min(7, Math.min(r.w, r.h) * .36), wide = r.w > r.h;
  let s = `<${r.path ? `path d="${r.path}"` : `rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="2"`} class="ecspot" data-end="${e.key}" fill="${e.promo ? '#8a2a2a' : '#efebe3'}" stroke="${e.promo ? '#8a2a2a' : '#c4b9a9'}" stroke-width="1.2" style="cursor:pointer"/>`;
  if (e.promo) s += `<polygon points="${Array.from({ length: 10 }, (_, i) => { const a = i * Math.PI / 5, q = i % 2 ? R * .45 : R; return `${(cx + q * Math.sin(a)).toFixed(1)},${(cy - q * Math.cos(a)).toFixed(1)}`; }).join(' ')}" fill="#fff" pointer-events="none"/>`;
  else if (e.fill) { const L = (wide ? r.w : r.h) - 6, len = Math.max(3, L * Math.min(100, e.fill) / 100); s += wide ? `<rect x="${r.x + 3}" y="${cy - 2}" width="${len}" height="4" rx="2" fill="${fillHex(e.fill)}" pointer-events="none"/>` : `<rect x="${cx - 2}" y="${r.y + r.h - 3 - len}" width="4" height="${len}" rx="2" fill="${fillHex(e.fill)}" pointer-events="none"/>`; }
  return s;
}

// o: { sm, fills, sideFills, ends, edit, pad, real }. real = this store's fixtures have their own look. ends = { key: { key, promo, fill } }, see js/ends.js
export function planSvg(plan, W, H, name, o = {}) {
  const f = fitPlan(plan, W, H, o.pad ?? (o.sm ? 5 : 26)), { k, ox, oy } = f;
  const R = (r, attr) => `<rect x="${ox + r.x * k}" y="${oy + r.y * k}" width="${r.w * k}" height="${r.h * k}" ${attr}/>`;
  const curve = (it, r) => { const on = curves(plan, it, r); return on.some(Boolean) ? curvedPath(ox + r.x * k, oy + r.y * k, r.w * k, r.h * k, on, Math.min(CURVE, Math.min(r.w, r.h) * .45) * k) : ''; };
  const shape = (it, r, rx, attr) => { const p = curve(it, r); return p ? `<path d="${p}" ${attr}/>` : R(r, `rx="${rx}" ${attr}`); };
  const sw = o.sm ? .8 : 1.2, live = !o.sm && !o.edit;
  let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Floor plan of ${esc(name)}">`;
  s += R({ x: 0, y: 0, w: plan.w, h: plan.d }, `rx="${o.sm ? 3 : 6}" fill="#faf8f3" stroke="#bfb5a5" stroke-width="${o.sm ? 1 : 3}" data-floor`);
  plan.items.forEach(it => {
    const b = body(it), x = ox + b.x * k, y = oy + b.y * k, w = b.w * k, h = b.h * k, [fill, line] = LOOK[o.real && it.kind === 'aisle' && lookOf(it) === 'freezer' ? 'cooler' : it.kind] || ['#efebe3', '#c4b9a9'];
    const no = it.kind === 'aisle' ? aisleNo(plan, it) : 0;
    const goes = it.kind === 'cooler' || it.kind === 'multideck' ? it.kind : '';
    s += `<g data-item="${esc(it.id)}"${no ? ` data-aisle="${no}"` : ''}${live && goes ? ` class="zone" data-go="${goes}" data-no="${plan.items.filter(o => o.kind === goes).indexOf(it) + 1}"` : ''}>`;
    const spot = (r, key) => live && o.ends && o.ends[key] ? endSvg({ x: ox + r.x * k, y: oy + r.y * k, w: r.w * k, h: r.h * k, path: curve(it, r) }, o.ends[key]) : '';
    caps(it).forEach(c => { s += spot(c, no + c.end) || shape(it, c, 2, `fill="#efebe3" stroke="#c4b9a9" stroke-width="${sw}"`); });
    const own = it.kind === 'endcap' ? spot(b, 'E' + (endcapsOf(plan).indexOf(it) + 1)) : '';
    if (own) { s += own + '</g>'; return; }
    if (it.kind === 'corner') s += `<path d="${cornerPath(it, x, y, w, h)}" fill="${fill}" stroke="${line}" stroke-width="${sw}" stroke-linejoin="round" class="fx"/>`;
    else s += shape(it, b, o.sm ? 1 : 3, `fill="${fill}" stroke="${line}" stroke-width="${sw}"${no ? ` class="aisle-body" data-fill="${fill}" data-line="${line}"` : ' class="fx"'}`);
    if (isShelving(it) && !o.sm) {
      for (let i = 1; i < it.n; i++) { const t = i / it.n; s += it.v ? `<line x1="${x}" x2="${x + w}" y1="${y + h * t}" y2="${y + h * t}" stroke="${line}" stroke-dasharray="3 3" pointer-events="none"/>` : `<line y1="${y}" y2="${y + h}" x1="${x + w * t}" x2="${x + w * t}" stroke="${line}" stroke-dasharray="3 3" pointer-events="none"/>`; }
    }
    if (no && !o.sm) {
      const two = it.sides !== 1;
      if (two) s += it.v ? `<line x1="${x + w / 2}" x2="${x + w / 2}" y1="${y}" y2="${y + h}" stroke="#d9d2c5" pointer-events="none"/>` : `<line y1="${y + h / 2}" y2="${y + h / 2}" x1="${x}" x2="${x + w}" stroke="#d9d2c5" pointer-events="none"/>`;
      // how full each side is: a line along the outer edge of that side
      (o.sideFills && o.sideFills[no - 1] || []).slice(0, two ? 2 : 1).forEach((v, i) => {
        const L = (it.v ? h : w) - 12, len = Math.max(0, L * Math.min(100, v) / 100);
        s += it.v ? `<rect x="${i ? x + w - 7 : x + 3}" y="${y + h - 6 - len}" width="4" height="${len}" rx="2" fill="${fillHex(v)}" pointer-events="none"/>` : `<rect y="${i ? y + h - 7 : y + 3}" x="${x + 6}" height="4" width="${len}" rx="2" fill="${fillHex(v)}" pointer-events="none"/>`;
      });
      if (two) ['A', 'B'].forEach((q, i) => { s += `<text x="${it.v ? x + w * (i ? .73 : .27) : x + w - 12}" y="${it.v ? y + h - 10 : y + h * (i ? .73 : .27) + 4}" text-anchor="middle" font-size="10" fill="#a39a8c" pointer-events="none">${q}</text>`; });
      if (live) {
        const half = (i, q) => { const r = !two ? b : it.v ? { ...b, x: b.x + b.w / 2 * i, w: b.w / 2 } : { ...b, y: b.y + b.h / 2 * i, h: b.h / 2 }; return R(r, `class="hit" data-side="${q}" rx="3"`); };
        s += half(0, 'A') + (two ? half(1, 'B') : '');
      }
      const r = Math.max(9, Math.min(15, Math.min(w, h) * .32));
      s += `<circle cx="${x + w / 2}" cy="${y + h / 2}" r="${r}" fill="#2a1f1c" pointer-events="none"/><text x="${x + w / 2}" y="${y + h / 2 + r * .36}" text-anchor="middle" font-size="${r}" font-weight="600" fill="#fff" pointer-events="none">${no}</text>`;
    } else if (!no && !o.sm) {
      // label along the long side, cut to what fits
      const turn = h > w, room = Math.max(w, h) - 8, thick = Math.min(w, h);
      let t = isShelving(it) && it.name ? it.name : it.kind === 'cooler' ? `Cooler · ${it.n} door${it.n > 1 ? 's' : ''}` : it.kind === 'multideck' ? KINDS.multideck.label : titleOf(plan, it);
      const size = Math.max(8, Math.min(13, thick * .5, room / (t.length * .6)));
      const max = Math.floor(room / (size * .55));
      if (it.kind === 'corner' && t.length > max) t = 'Corner';
      if (t.length > max) t = max > 3 ? t.slice(0, max - 1) + '…' : '';
      const ink = it.kind === 'entrance' ? '#fff' : fill === '#e6eceb' ? '#4d6766' : '#6f645c';
      const mid = d => it.kind === 'corner' ? (d ? .31 : .69) : .5; // the middle of a corner shelf is nearer its corner
      const cx = x + w * mid(it.at?.[1] !== 'r'), cy = y + h * mid(it.at?.[0] !== 'b');
      if (t) s += `<text transform="translate(${cx},${cy})${turn ? ' rotate(-90)' : ''}" y="${size * .35}" text-anchor="middle" font-size="${size}" fill="${ink}" pointer-events="none">${esc(t)}</text>`;
    }
    s += '</g>';
  });
  return s + '</svg>';
}
