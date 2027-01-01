// The store layout drawn like a store planner's floor plan: thin lines, every shelf section with its own code,
// and the names and sizes on the floor beside the fixtures. js/planmap.js draws the small home cards.
// Codes: 3A-02 = aisle 3, side A, section 2. 3-E1 = first endcap of aisle 3. F-01 = first unit of the frozen island, 10A-01 = the dry shelves over it. CE1 = cooler endcap 1, with a thick line on its open side. C-04 = cooler door 4, and the sections of open coolers count on after the last door. Frozen ones are F-09 and on, after the frozen islands.
// Section 1 is at end A of the aisle on both sides, so 3A-01 and 3B-01 stand back to back.
import { fillHex } from './data.js';
import { esc } from './util.js';
import { isShelving, body, bounds, caps, titleOf, aisleNo, endcapKey, codeNo, codeLetter, iceCode, lookOf, isOff, dryTop, cornerPath, isBend, bendFront, bendPoly, bendLen, polyOf, sideAt, sectionNo, runLen, fmtLen } from './plan.js';
import { fitPlan } from './planmap.js';
import { cornersOf, inside, outlinePath, outlinePoly, labelSpot, drawPath, drawMiddle } from './shapes.js';

const INK = '#2a1f1c', RED = '#8a2a2a', COLD = '#e6eceb', ICE = '#2f6f8a', COOL = ['cooler', 'multideck'];
const two = n => String(n).padStart(2, '0');

export function sheetSvg(plan, W, H, name, o = {}) {
  const { k, ox, oy } = fitPlan(plan, W, H, o.pad ?? 26), live = !o.edit;
  const px = r => ({ x: ox + r.x * k, y: oy + r.y * k, w: r.w * k, h: r.h * k });
  const rect = (r, attr) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" ${attr}/>`;
  // text in the middle of a box, turned when the box is taller than wide, as large as fits up to `max`
  const label = (r, t, max, attr = '', min = 0, wide = .58) => {
    const turn = r.h > r.w * 1.15, size = Math.min(max, (turn ? r.w : r.h) * .72, ((turn ? r.h : r.w) - 3) / (t.length * wide));
    return size < min ? '' : `<text transform="translate(${r.x + r.w / 2},${r.y + r.h / 2})${turn ? ' rotate(-90)' : ''}" y="${size * .35}" text-anchor="middle" font-size="${size}" fill="${INK}" pointer-events="none" ${attr}>${esc(t)}</text>`;
  };
  const dryStrip = (r, hits, no) => rect(r, `fill="#fff" stroke="${RED}" stroke-width=".9" stroke-dasharray="4 2.5" pointer-events="none"`) + label(r, no ? `AISLE ${no} DRY ON TOP` : 'DRY ON TOP', 8, 'font-weight="700"', 0, .7) + hits();
  // the part of an outline where its name fits, as large as possible
  const shapeLabel = (it, t) => {
    const b = body(it), poly = outlinePoly(cornersOf(it.shape, b)), long = t.length * 7.2 + 4;
    for (const f of [1, .8, .6, .45]) for (const turn of b.h > b.w ? [1, 0] : [0, 1]) {
      const w = (turn ? 14 : long) * f / k, h = (turn ? long : 14) * f / k, at = labelSpot(poly, b, w, h);
      if (at) return px({ x: at[0] - w / 2, y: at[1] - h / 2, w, h });
    }
    return px(b);
  };
  // what a name must not cover; of a fixture with its own outline only that outline, so a name can stand in its cut out corner
  const taken = plan.items.map(it => ({ ...px(bounds(it)), poly: polyOf(it)?.map(p => ({ x: ox + p.x * k, y: oy + p.y * k })) })), names = [];
  const hits = (r, z) => r.x < z.x + z.w && z.x < r.x + r.w && r.y < z.y + z.h && z.y < r.y + r.h
    && (!z.poly || z.poly.some(p => p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h) || [0, .25, .5, .75, 1].some(u => [0, .5, 1].some(v => inside(z.poly, r.x + r.w * u, r.y + r.h * v))));
  // An entrance or exit is a thin bar in the wall, too thin to write on: its name stands outside, along the wall.
  const doors = [];
  const doorName = (it, b) => {
    const t = titleOf(plan, it).toUpperCase(), size = live ? 11 : 10, w = t.length * size * .72, h = size + 2, r = body(it);
    const gap = { b: plan.d - r.y - r.h, r: plan.w - r.x - r.w, t: r.y, l: r.x }, near = Object.keys(gap).reduce((p, q) => gap[q] < gap[p] ? q : p), side = gap[near] < 60 ? near : 'b', tall = side === 'l' || side === 'r';
    const z = tall ? { x: side === 'l' ? b.x - h - 3 : b.x + b.w + 3, y: b.y + b.h / 2 - w / 2, w: h, h: w } : { x: b.x + b.w / 2 - w / 2, y: side === 't' ? b.y - h - 3 : b.y + b.h + 3, w, h };
    const o = doors.find(d => hits(z, d)), at = tall ? 'y' : 'x', len = tall ? 'h' : 'w';
    if (o) z[at] = z[at] < o[at] ? o[at] - z[len] - 4 : o[at] + o[len] + 4; // two doors close together
    doors.push(z);
    return `<text transform="translate(${z.x + z.w / 2},${z.y + z.h / 2})${tall ? ' rotate(-90)' : ''}" y="${size * .35}" text-anchor="middle" font-size="${size}" font-weight="700" pointer-events="none" style="fill:${RED}">${esc(t)}</text>`;
  };
  let s = `<svg class="sheet" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Floor plan of ${esc(name)}">`;
  const X = v => ox + v * k, Y = v => oy + v * k, all = { x: 0, y: 0, w: plan.w, h: plan.d }, line = l => l.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(2)},${Y(p.y).toFixed(2)}`).join(' '), path = (shape, b, attr) => `<path d="${outlinePath(cornersOf(shape, b), X, Y)}" ${attr}/>`;
  s += plan.shape ? path(plan.shape, all, `fill="#fff" stroke="${INK}" stroke-width="3" data-floor`) : rect(px(all), `fill="#fff" stroke="${INK}" stroke-width="3" data-floor`);
  plan.items.forEach(it => {
    const b = px(body(it)), no = it.kind === 'aisle' ? aisleNo(plan, it) : 0, goes = COOL.includes(it.kind) ? it.kind : '', off = isOff(it), open = live && !off;
    const cold = goes || (no && lookOf(it) === 'freezer'), fill = cold ? COLD : it.kind === 'entrance' ? RED : '#fff';
    s += `<g data-item="${esc(it.id)}"${off ? ' opacity=".35"' : ''}${no ? ` data-aisle="${no}"` : ''}${open && goes ? ` class="zone" data-go="${goes}" data-no="${plan.items.filter(x => x.kind === goes).indexOf(it) + 1}"` : ''}>`;
    const end = (r, key, code, back = '#fff', edge = INK) => {
      const e = live && o.ends && o.ends[key];
      s += rect(r, `fill="${e && e.promo ? RED : back}" stroke="${e && e.promo ? RED : edge}" stroke-width="1.1"${e ? ` class="ecspot" data-end="${key}" style="cursor:pointer"` : ''}`);
      s += label(r, code, 9, e && e.promo ? 'style="fill:#fff"' : '');
    };
    // the ends of a frozen island are freezers turned sideways, part of the island and not endcaps
    caps(it).forEach(c => it.capD && cold ? end(px(c), no + c.end, iceCode(plan, it, 'end', c.end), COLD) : end(px(c), no + c.end, `${no}-E${c.end === 'A' ? 1 : 2}`));
    const isle = it.kind === 'box' && !it.shape && ['cheese', 'bakery'].includes(lookOf(it)) ? lookOf(it) : '', top = (isle || cold) && dryTop(it) ? px(dryTop(it)) : null;
    if (it.kind === 'endcap' || it.kind === 'coldcap') {
      const key = endcapKey(plan, it), f = it.face;
      if (it.kind === 'coldcap') end(b, key, key, '#cfe3ec', ICE); else end(b, key, key);
      if (it.kind === 'coldcap') s += rect({ x: f === 'r' ? b.x + b.w - 3 : b.x, y: f === 'b' ? b.y + b.h - 3 : b.y, w: f === 'l' || f === 'r' ? 3 : b.w, h: f === 't' || f === 'b' ? 3 : b.h }, `fill="${ICE}" pointer-events="none"`);
      s += '</g>'; return;
    }
    if (it.kind === 'corner') s += `<path d="${cornerPath(it, b.x, b.y, b.w, b.h)}" fill="${fill}" stroke="${INK}" stroke-width="1.1" stroke-linejoin="round" class="fx"/>`;
    else if (isBend(it)) s += `<path d="${line(bendPoly(it))}Z" fill="${fill}" stroke="${INK}" stroke-width="1.1" stroke-linejoin="round" class="aisle-body" data-fill="${fill}" data-line="${INK}"/>`;
    else if (isle) {
      s += rect(b, `fill="${isle === 'cheese' ? COLD : '#f3e6cf'}" stroke="${INK}" stroke-width="1.1" class="${open ? 'ecspot' : 'fx'}"${off ? '' : ` data-island="${esc(it.id)}"`}${open ? ' style="cursor:pointer"' : ''}`);
      // its four sides, like a roof seen from above: each one opens on its own
      const m = Math.min(b.w, b.h), at = (l, tp, r, bt) => [[b.x + l, b.y + tp], [b.x + b.w - r, b.y + tp], [b.x + b.w - r, b.y + b.h - bt], [b.x + l, b.y + b.h - bt]];
      const c = at(0, 0, 0, 0), n = top ? [[top.x, top.y], [top.x + top.w, top.y], [top.x + top.w, top.y + top.h], [top.x, top.y + top.h]] : at(m * .24, m * .24, m * .24, m * .24), h = at(m / 2, m / 2, m / 2, m / 2);
      s += `<path d="${c.map((q, i) => `M${q}L${n[i]}`).join('')}${top ? '' : `M${n.join('L')}Z`}" fill="none" stroke="${INK}" stroke-width=".7" pointer-events="none"/>`;
      if (open) s += (it.v ? 'CBDA' : 'ADBC').split('').map((q, i) => `<path d="M${[c[i], c[(i + 1) % 4], h[(i + 1) % 4], h[i]].join('L')}Z" class="dryspot" data-island="${esc(it.id)}" data-side="${q}"/>`).join('');
    }
    else if (it.shape) s += path(it.shape, body(it), `fill="${fill}" stroke="#a39a8c" stroke-width=".8" class="fx"`);
    else s += rect(b, `fill="${fill}" stroke="${isShelving(it) ? INK : '#a39a8c'}" stroke-width="${isShelving(it) ? 1.1 : .8}" ${no ? `class="aisle-body" data-fill="${fill}" data-line="${INK}"` : 'class="fx"'}`);
    if (isle && top) s += dryStrip(top, () => open ? rect(top, `class="dryspot" data-island="${esc(it.id)}" data-part="dry"`) : '');
    if (isShelving(it)) {
      if (isBend(it)) {
        // its code goes in the box between the back corner and the middle of the front
        const f = bendFront(it), m = f[f.length >> 1], r = it.at[1] === 'r', l = it.at[0] === 'b', mx = X(m.x), my = Y(m.y), v = o.sideFills && (o.sideFills[no - 1] || [])[0];
        s += `<path d="${line(bendPoly(it))}Z" class="sect" data-sec="A-${sectionNo(plan, it, 0)}" fill="none" pointer-events="none"/>`;
        s += label({ x: r ? mx : b.x, y: l ? my : b.y, w: r ? b.x + b.w - mx : mx - b.x, h: l ? b.y + b.h - my : my - b.y }, `${no}-${two(sectionNo(plan, it, 0))}`, 9);
        if (v) s += `<path d="${line(f)}" pathLength="100" stroke-dasharray="${Math.min(100, v)} 200" fill="none" stroke="${fillHex(v)}" stroke-width="2.5" class="full" pointer-events="none"/>`;
        if (live) s += `<path d="${line(bendPoly(it))}Z" class="hit" data-side="A"/>`;
      }
      const sides = isBend(it) ? 0 : no && it.sides !== 1 ? 2 : 1, step = (it.v ? b.h : b.w) / it.n, deep = (it.v ? b.w : b.h) / sides;
      for (let j = 0; j < sides; j++) {
        const q = sides === 2 ? sideAt(it, j) : 'A';
        for (let i = 0; i < it.n; i++) {
          const r = it.v ? { x: b.x + deep * j, y: b.y + step * i, w: deep, h: step } : { x: b.x + step * i, y: b.y + deep * j, w: step, h: deep };
          const nth = no ? sectionNo(plan, it, i) : 0;
          s += rect(r, `class="sect" data-sec="${q}-${nth || i + 1}" fill="none" pointer-events="none" stroke="${INK}" stroke-width=".7"`);
          if (top) { const cut = (it.v ? top.w : top.h) / 2; if (it.v) { r.w -= cut; if (j) r.x += cut; } else { r.h -= cut; if (j) r.y += cut; } } // the code stands beside the dry shelves
          s += label(r, no && cold ? iceCode(plan, it, q, nth) : no ? `${no}${sides === 2 ? q : ''}-${two(nth)}` : `${codeLetter(it)}-${two(codeNo(plan, it) + i)}`, 9);
        }
        // how full the side is: a thin line along its outer edge
        const v = no && o.sideFills && (o.sideFills[no - 1] || [])['AB'.indexOf(q)];
        if (v) { const len = (it.v ? b.h : b.w) * Math.min(100, v) / 100; s += rect(it.v ? { x: j ? b.x + b.w - 2.5 : b.x, y: b.y + b.h - len, w: 2.5, h: len } : { x: b.x, y: j ? b.y + b.h - 2.5 : b.y, w: len, h: 2.5 }, `class="full" fill="${fillHex(v)}" pointer-events="none"`); }
        if (live && no) s += rect(it.v ? { x: b.x + deep * j, y: b.y, w: deep, h: b.h } : { x: b.x, y: b.y + deep * j, w: b.w, h: deep }, `class="hit" data-side="${q}"`);
      }
      if (top) s += dryStrip(top, () => live ? ['A', 'B'].map((_, j) => rect(it.v ? { x: top.x + top.w / 2 * j, y: top.y, w: top.w / 2, h: top.h } : { x: top.x, y: top.y + top.h / 2 * j, w: top.w, h: top.h / 2 }, `class="hit" data-side="${sideAt(it, j)}" data-part="dry"`)).join('') : '', no);
    }
    if (isShelving(it) || isle) {
      // name on the floor beside it: the first clear place, else no name
      // in the editor an aisle without a name shows an empty box, to click and type in
      const own = it.name || (no || isle ? '' : titleOf(plan, it)), t = (live && off ? `${it.name || titleOf(plan, it)} · off` : own || (live ? '' : 'Type a name')).toUpperCase(), size = isBend(it) ? `${fmtLen(Math.round(bendLen(it) / 2.54) * 2.54, o.unit)} front` : `${fmtLen(runLen(it), o.unit)}${it.capD ? ' + 2 ends' : ''} × ${fmtLen(it.dep, o.unit)}`, all = px(bounds(it));
      // no clear place at that size: smaller in the editor, where you can zoom in, so every aisle has a label to type on
      const find = (q, far = 0) => {
        const w = (Math.max(t.length * 5.9, size.length * 3.9) + 4) * q, h = (t ? 19 : 9) * q, cx = all.x + all.w / 2, cy = all.y + all.h / 2, gap = 2 * q + far;
        const flat = [[cx - w / 2, all.y + all.h + gap, w, h], [cx - w / 2, all.y - h - gap, w, h]], tall = [[all.x + all.w + gap, cy - w / 2, h, w], [all.x - h - gap, cy - w / 2, h, w]];
        // no clear place in the middle: move it along the fixture
        const room = Math.max(0, (it.v ? all.h : all.w) - w) / 2, along = [.25, -.25, .5, -.5, .75, -.75, 1, -1].flatMap(f => (it.v ? tall : flat).map(([x, y, w, h]) => it.v ? [x, y + f * room, w, h] : [x + f * room, y, w, h]));
        const spot = (it.v ? [...tall, ...flat] : [...flat, ...tall]).concat(along).map(([x, y, w, h]) => ({ x, y, w, h })).find(r => r.x > ox + 1 && r.y > oy + 1 && r.x + r.w < ox + plan.w * k - 1 && r.y + r.h < oy + plan.d * k - 1 && !taken.some(z => hits(r, z)));
        return spot && { ...spot, q, far };
      };
      let spot = null;
      for (const q of live ? [1] : [1, .75, .55, .4]) if ((spot = find(q))) break;
      // boxed in on all sides: the closest clear place further away, with a line to its fixture. Never on top of a fixture.
      for (let far = 8; !live && !spot && far < Math.max(W, H); far += 8) spot = find(.75, far);
      if (spot) {
        taken.push(spot);
        const { q } = spot, w = Math.max(t.length * 5.9, size.length * 3.9) + 4;
        if (spot.far) {
          const near = (c, a, len) => Math.max(a, Math.min(a + len, c)), sx = spot.x + spot.w / 2, sy = spot.y + spot.h / 2, x = near(sx, all.x, all.w), y = near(sy, all.y, all.h);
          names.push(`<line x1="${x}" y1="${y}" x2="${near(x, spot.x, spot.w)}" y2="${near(y, spot.y, spot.h)}" stroke="#a39a8c" stroke-width=".8" pointer-events="none"/>`);
        }
        names.push(`<g transform="translate(${spot.x + spot.w / 2},${spot.y + spot.h / 2})${spot.h > spot.w ? ' rotate(-90)' : ''}${q < 1 ? ` scale(${q})` : ''}" text-anchor="middle" fill="${INK}" pointer-events="none">${live ? '' : `<g data-lab="${esc(it.id)}"><title>Click to change the name or the size</title><rect data-f="name" x="${-w / 2}" y="-9.5" width="${w}" height="11"/>${own ? '' : `<rect class="lay-blank" x="${-w / 2}" y="-9.5" width="${w}" height="11" rx="2" pointer-events="none"/>`}<rect data-f="len" x="${-w / 2}" y="1.5" width="${w}" height="8"/></g>`}${t ? `<text y="0" font-size="9"${own ? ' font-weight="700"' : ' fill="#a39a8c"'}>${esc(t)}</text>` : ''}<text y="${t ? 8 : 3}" font-size="7" fill="#7d7269">${esc(size)}</text></g>`);
      }
    } else if (it.kind === 'corner') { /* the outline says enough, a label does not fit in it */ }
    else if (it.kind === 'entrance') names.push(doorName(it, b));
    else s += label(it.shape ? shapeLabel(it, titleOf(plan, it)) : b, titleOf(plan, it).toUpperCase(), 10, 'font-weight="600"', 4, .72);
    const mark = !(live && off) && o.mark && o.mark(it); // red: a size is still a guess, green: all sizes checked
    if (mark) { const c = px(bounds(it)); names.push(`<g transform="translate(${c.x},${c.y})" class="lay-mark" data-mark="${esc(it.id)}">${live ? '' : `<title>${mark === 'ok' ? 'Sizes checked. Click to mark them as a guess again' : 'A size here is still a guess. Click when the sizes are right'}</title><circle r="11" fill="transparent"/>`}<circle r="${live ? 7 : 6.5}" fill="${mark === 'ok' ? '#3f7d3a' : '#d3232f'}" stroke="#fff" stroke-width="1.2"/><path d="${mark === 'ok' ? 'M-2.9.2L-.8 2.3L3-2.2' : 'M0-3.7V.9M0 3.1V3.2'}" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></g>`); }
    s += '</g>';
  });
  (plan.draws || []).forEach(o => {
    const line = drawPath(o, X, Y), w = Math.max(2.5, o.dep * k), m = drawMiddle(o), p = (width, stroke) => `<path d="${line}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"/>`;
    s += `<g data-draw="${esc(o.id)}">${p(w, INK)}${o.kind === 'shelf' ? p(Math.max(.8, w - 2.2), '#fff') : ''}${o.name ? `<text x="${X(m[0])}" y="${Y(m[1]) + 3}" text-anchor="middle" font-size="9" font-weight="700" fill="${INK}" stroke="#fff" stroke-width="3" paint-order="stroke" pointer-events="none">${esc(o.name.toUpperCase())}</text>` : ''}</g>`;
  });
  s += names.join('');
  if (live) {
    const f = px({ x: 0, y: 0, w: plan.w, h: plan.d });
    s += `<g font-size="10" fill="#7d7269" text-anchor="middle"><text x="${f.x + f.w / 2}" y="${f.y - 9}">${esc(fmtLen(plan.w))}</text><text transform="translate(${f.x - 9},${f.y + f.h / 2}) rotate(-90)">${esc(fmtLen(plan.d))}</text></g>`;
  }
  return s + '</svg>';
}
