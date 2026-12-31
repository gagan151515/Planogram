// Layout editor: set up a store's real floor plan by dragging fixtures or typing measurements.
// Works on a draft (st.planDraft). "Make final" puts it on the store map and resizes the planograms to match.
import { findStore, persist, P } from './data.js';
import { saveArchive } from './storage.js';
import { icon } from './icons.js';
import { esc, $, $$, toast, history, clone, dialog, drag, el, reduced, flowZoom, wheelZoom } from './util.js';
import { topbar, bindNav } from './ui.js';
import { editorBase } from './editors.js';
import { nav } from './app.js';
import { planSvg, fitPlan } from './planmap.js';
import { loadPics, picsStrip, ownCode } from './sitepics.js';
import { loadItemPics } from './itempics.js';
import { DRAW_KINDS, DRAW_TYPES, cornersOf, boxOf, shapeIn, outlinePath, changeCorner, bulge, drawPath, drawLen, drawPoints, thin } from './shapes.js';
import { emptyShelves } from './placed.js';
import { guesses, markOf, storeGuesses, confirm, kept, NAMES } from './guess.js';
import { scopeOf, goodsFor } from './goods.js';
import { KINDS, LOOKS, OPEN_TOP, openTop, lookOf, runOf, isBend, hasDry, dryLen, dryDepth, dryGap, joinBend, CORNER_AT, CORNER_FRONT, capOf, isShelving, runLen, solveRun, body, bounds, clampItem, problems, gaps, parseLen, fmtLen, aisleNo, titleOf, renumber, newId, placeFree, placeNext, turnItem, defaultPlan, ADD, addItem, addKind, setKind, changes, applyPlan, planText, readPlan, unpackPlan, unlockPlan, endAt, entranceDown, spotOf, shapeable } from './plan.js';

const UKEY = 'planogram.unit', NKEY = 'planogram.comments';
const PAD = 26;

// Photo sets that come on by themselves for signed-in staff, without a link (ownCode in js/sitepics.js).
const SETS = { s1: 'pics4' };

export function layoutScreen(node, route) {
  const st = findStore(route.store);
  if (!st) return { redirect: true };
  let plan = clone(st.planDraft || st.plan || defaultPlan(st));
  plan.items.forEach(it => { if (isBend(it) && it.one == null) it.one = true; }); // corner shelves from before they could join
  let sel = null, unit = 'ft', recent = { id: null, f: [] }; // recent: the run sizes typed last for this fixture
  try { unit = localStorage.getItem(UKEY) || 'ft'; } catch (e) { /* private mode */ }
  const item = () => plan.items.find(i => i.id === sel);
  let dsel = null, drawing = null;       // the selected drawn line; what is being drawn: { type, kind }
  let shaping = null, corner = 0;        // whose outline is being changed: a fixture id or 'store'; the corner picked in it
  const line = () => (plan.draws || []).find(d => d.id === dsel);
  const L = (cm, small) => fmtLen(cm, unit, small);

  const base = editorBase(node, null, `${st.name} layout`, () => plan, v => { plan = v; });
  const saveBase = base.save;
  base.save = quiet => { st.planDraft = clone(plan); saveBase(true); if (!quiet) toast('Draft saved ✓'); status(); };
  base.hist = history(() => plan, v => { plan = v; if (!item()) sel = null; if (!line()) dsel = null; if (shaping && shaping !== 'store' && shaping !== sel) shaping = null; corner = 0; drawNotes(); draw(); panel(); }, () => base.markDirty());

  node.innerHTML = topbar([['Planogram', '#/plans'], [st.name, `#/store/${st.id}`], ['Layout']],
    `<button class="pill" data-undo disabled title="Nothing to undo yet">${icon('undo-2')} Undo</button><label class="pill lay-open">${icon('download')} Open layout file<input type="file" accept=".json,application/json" data-open></label><button class="pill" data-copy title="Copies every measurement and note, to paste in a message to Claude">${icon('copy')} Copy for Claude</button><button class="pill" data-save>${icon('save')} Save draft <span class="dirty dirty-dot" style="display:none"></span></button><button class="pill dk" data-final>${icon('check')} Make final</button>`) + `
  <div class="card map-card lay-card">
    <div class="lay-add"><span class="mut">Add</span>${ADD.map(([k, l]) => `<button class="chip" data-add="${k}" aria-label="Add ${l.toLowerCase()}" aria-describedby="lay-prev">${l}</button>`).join('')}</div>
    <div class="lay-add"><span class="mut">Tools</span><button class="chip lay-drawbtn" data-draw-on>${icon('pencil')} Draw</button><button class="chip lay-notebtn" data-note>${icon('clipboard-paste')} Write a note</button><button class="chip" data-comments hidden></button><button class="chip lay-picbtn" data-pics hidden>${icon('image')} Photos</button></div>
    <div class="lay-drawbar" hidden><div class="seg-tg" role="group" aria-label="Line">${Object.entries(DRAW_TYPES).map(([k, l]) => `<button data-dt="${k}">${l}</button>`).join('')}</div><div class="seg-tg" role="group" aria-label="What it is">${Object.entries(DRAW_KINDS).map(([k, o]) => `<button data-dk="${k}">${o.label}</button>`).join('')}</div><span class="mut" data-dhint></span><button class="pill flat sm" data-draw-off>Done</button></div>
    <div class="lay-map"><div class="lay-draw"></div><div class="lay-notes"></div>
      <div class="lay-tools" hidden><button data-t="turn" title="Turn it 90 degrees (R)">${icon('refresh-cw')} Turn 90°</button><button data-t="shape" title="Move, round or cut its corners">${icon('move-diagonal')} Shape</button><button data-t="copy" title="Add another one next to it (Ctrl or Cmd + C, then V)">${icon('copy')} Copy</button><button data-t="del" title="Remove (Delete)" aria-label="Remove">${icon('trash-2')}</button></div>
      <div class="zoom-ctl"><button data-z="-1" aria-label="Zoom out" title="Zoom out (Ctrl or Cmd + scroll)">${icon('minus')}</button><button data-zfit title="Show the whole store">Fit</button><button data-z="1" aria-label="Zoom in" title="Zoom in (Ctrl or Cmd + scroll)">${icon('plus')}</button></div></div>
    <div class="lay-pics" hidden></div>
    <div class="lay-prev" id="lay-prev" role="tooltip"></div>
  </div>
  <div class="card side-panel lay-panel"></div>`;
  bindNav(node, nav);
  const box = $('.lay-map', node), art = $('.lay-draw', node), side = $('.lay-panel', node);
  const prev = $('.lay-prev', node), hidePrev = () => { clearTimeout(prevT); prev.classList.remove('on'); };
  let prevT = 0;
  let fitNow = null, pr = null;          // fitNow: the scale and offset on screen; pr: what overlaps or stands outside
  const view = { z: 1, x: .5, y: .5 };   // how far zoomed in, and the spot in the middle, as a share of the whole drawing

  // ---------- drawing ----------
  function draw() {
    const W = box.clientWidth, H = box.clientHeight;
    if (!W || !H) return;
    art.innerHTML = planSvg(plan, W, H, st.name, { edit: true, pad: PAD, unit, mark: it => markOf(st, it) }) + '<svg class="lay-marks"></svg>';
    pr = problems(plan);
    look();
    $$('[data-hit]', side).forEach(r => r.classList.toggle('hl', r.dataset.hit === sel));
    const warn = $('.lay-warn', side);
    if (warn) {
      const out = [pr.overlap.size && `${pr.overlap.size} fixtures overlap`, pr.outside.size && `${pr.outside.size} outside the walls`].filter(Boolean);
      warn.textContent = out.length ? out.join(' · ') + ' (dashed in red)' : '';
    }
  }

  // Show the drawing at the zoom of now. The drawing itself only gets another viewBox; handles, red labels, buttons and
  // notes are placed again, so they keep their size.
  function look() {
    const W = box.clientWidth, H = box.clientHeight, sheet = $('.sheet', art);
    if (!W || !H || !sheet) return;
    const { z } = view, m = .5 / z, in01 = v => Math.max(m, Math.min(1 - m, v)), f = fitPlan(plan, W, H, PAD);
    view.x = in01(view.x); view.y = in01(view.y);
    fitNow = { k: f.k * z, ox: (f.ox - view.x * W) * z + W / 2, oy: (f.oy - view.y * H) * z + H / 2 };
    sheet.setAttribute('viewBox', `${(view.x - m) * W} ${(view.y - m) * H} ${W / z} ${H / z}`);
    box.classList.toggle('zoomed', z > 1);
    $('[data-zfit]', zoomCtl).textContent = z < 1.005 ? 'Fit' : Math.round(z * 100) + '%';
    placeNotes();
    const { k, ox, oy } = fitNow, X = v => ox + v * k, Y = v => oy + v * k;
    const mark = (r, cls) => `<rect class="${cls}" x="${X(r.x) - 3}" y="${Y(r.y) - 3}" width="${r.w * k + 6}" height="${r.h * k + 6}" rx="5"/>`;
    let s = `<text x="${X(plan.w / 2)}" y="${Y(0) - 9}" text-anchor="middle" class="lay-wall">${L(plan.w)} wide</text><text transform="translate(${X(0) - 10},${Y(plan.d / 2)}) rotate(-90)" text-anchor="middle" class="lay-wall">${L(plan.d)}</text>`;
    plan.items.forEach(it => { if (it.id !== sel && (pr.overlap.has(it.id) || pr.outside.has(it.id))) s += mark(bounds(it), 'lay-bad'); });
    const it = item(), busy = [[zoomCtl.offsetLeft, zoomCtl.offsetTop, zoomCtl.offsetWidth, zoomCtl.offsetHeight]]; // what the buttons must not cover
    if (it) {
      const b = bounds(it), bad = pr.overlap.has(it.id) || pr.outside.has(it.id);
      s += mark(b, 'lay-sel' + (bad ? ' bad' : ''));
      gaps(plan, it).forEach(g => {
        const t = L(unit === 'cm' ? Math.round(g.len) : Math.round(g.len / 2.54) * 2.54), w = t.length * 6.4 + 10, cx = (X(g.x1) + X(g.x2)) / 2, cy = (Y(g.y1) + Y(g.y2)) / 2;
        busy.push([cx - w / 2, cy - 9, w, 18]);
        s += `<line class="lay-gap" x1="${X(g.x1)}" x2="${X(g.x2)}" y1="${Y(g.y1)}" y2="${Y(g.y2)}"/><rect x="${cx - w / 2}" y="${cy - 9}" width="${w}" height="18" rx="9" fill="#8a2a2a" pointer-events="none"/><text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="11" fill="#fff" pointer-events="none">${t}</text>`;
      });
      if (shaping) s = ''; // only the corners then
      const hx = it.v ? X(b.x + b.w / 2) : X(b.x + b.w) + 3, hy = it.v ? Y(b.y + b.h) + 3 : Y(b.y + b.h / 2);
      if (!shaping) s += `<rect class="lay-grip" data-grip x="${hx - (it.v ? 14 : 6)}" y="${hy - (it.v ? 6 : 14)}" width="${it.v ? 28 : 12}" height="${it.v ? 12 : 28}" rx="6" style="cursor:${it.v ? 'ns' : 'ew'}-resize"><title>Drag to make it longer or shorter</title></rect>`;
    }
    s += drawMarks(X, Y) + shapeMarks(X, Y);
    $('.lay-marks', art).innerHTML = s;
    const lab = it && $(`[data-lab="${it.id}"]`, art);
    if (lab) { const r = lab.getBoundingClientRect(), o = box.getBoundingClientRect(); busy.push([r.left - o.left, r.top - o.top, r.width, r.height]); }
    placeTools(busy);
    if (editing) editing.place();
  }

  // ---------- zooming and moving around, as on the planograms ----------
  const zoomCtl = $('.zoom-ctl', node), MAXZ = 8;
  const zoomer = flowZoom((f, cx, cy) => {
    const W = box.clientWidth, H = box.clientHeight, r = box.getBoundingClientRect(), want = view.z * f, z = Math.max(1, Math.min(MAXZ, want));
    // the spot under the pointer stays where it is
    const px = (cx == null ? 0 : cx - r.left - W / 2) / W, py = (cy == null ? 0 : cy - r.top - H / 2) / H;
    view.x += px / view.z - px / z; view.y += py / view.z - py / z; view.z = z < 1.0001 ? 1 : z;
    look();
    if (z !== want) return 0;
  });
  // the buttons and keys zoom in on the selected fixture, if it is in view
  const zoomBy = f => {
    gliding = 0;
    const m = sel && $('.lay-sel', art), a = m && m.getBoundingClientRect(), r = box.getBoundingClientRect(), x = a && a.left + a.width / 2, y = a && a.top + a.height / 2;
    if (a && x > r.left && x < r.right && y > r.top && y < r.bottom) zoomer.by(f, x, y); else zoomer.by(f);
  };
  const toFit = () => { zoomer.stop(); zoomBy(1 / view.z); };
  const panBy = (dx, dy) => { gliding = 0; view.x += dx / box.clientWidth / view.z; view.y += dy / box.clientHeight / view.z; look(); };
  let gliding = 0;
  // Bring a spot on the floor into view, when zoomed in somewhere else.
  function reveal(x, y) {
    const W = box.clientWidth, H = box.clientHeight, sx = fitNow.ox + x * fitNow.k, sy = fitNow.oy + y * fitNow.k;
    if (view.z === 1 || (sx > 30 && sx < W - 30 && sy > 30 && sy < H - 30)) return;
    zoomer.stop();
    const x0 = view.x, y0 = view.y, dx = (sx - W / 2) / W / view.z, dy = (sy - H / 2) / H / view.z, t0 = performance.now(), me = gliding = t0;
    const go = now => { if (gliding !== me) return; const t = reduced() ? 1 : Math.max(0, Math.min(1, (now - t0) / 320)), e = t * t * (3 - 2 * t); view.x = x0 + dx * e; view.y = y0 + dy * e; look(); if (t < 1) requestAnimationFrame(go); };
    requestAnimationFrame(go);
  }
  const revealItem = (it = item()) => { const b = it && bounds(it); if (b) reveal(b.x + b.w / 2, b.y + b.h / 2); };
  // Ctrl or Cmd + scroll and a trackpad pinch zoom; plain scrolling moves around once zoomed in.
  const onWheel = e => {
    const r = box.getBoundingClientRect(), inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom, zooms = e.ctrlKey || e.metaKey;
    if (document.querySelector('.ov') || (!zooms && (!inside || view.z === 1 || !box.contains(e.target)))) return;
    e.preventDefault(); // also stops the browser zooming the whole page
    if (e.buttons) return; // not while something is being dragged
    gliding = 0;
    if (zooms) zoomer.by(wheelZoom(e), inside ? e.clientX : null, inside ? e.clientY : null);
    else { const u = e.deltaMode === 1 ? 20 : 1, flip = e.shiftKey && !e.deltaX; panBy((flip ? e.deltaY : e.deltaX) * u, flip ? 0 : e.deltaY * u); }
  };
  addEventListener('wheel', onWheel, { passive: false });
  $$('[data-z]', zoomCtl).forEach(b => b.addEventListener('click', () => zoomBy(+b.dataset.z > 0 ? 1.4 : 1 / 1.4)));
  $('[data-zfit]', zoomCtl).addEventListener('click', toFit);
  ['pointerdown', 'dblclick'].forEach(n => zoomCtl.addEventListener(n, e => e.stopPropagation()));

  // Turn, Copy and Remove right by the selected fixture, on the first side where they cover neither it nor its red labels.
  const tools = $('.lay-tools', node);
  function placeTools(busy) {
    const it = item();
    layer.classList.toggle('off', !!shaping || !!drawing); // no pins over the corners or the line being drawn
    tools.hidden = !it || !!editing || !!shaping;
    $('[data-t="shape"]', tools).hidden = !it || !shapeable(it);
    if (tools.hidden) return;
    const b = bounds(it), { k, ox, oy } = fitNow, w = tools.offsetWidth, h = tools.offsetHeight, G = 14;
    const x = ox + b.x * k, y = oy + b.y * k, bw = b.w * k, bh = b.h * k, mid = x + bw / 2 - w / 2, up = y - h - G, down = y + bh + G;
    const fit = ([l, t]) => [Math.max(0, Math.min(box.clientWidth - w, l)), Math.max(0, Math.min(box.clientHeight - h, t))];
    if (x > box.clientWidth || y > box.clientHeight || x + bw < 0 || y + bh < 0) { tools.hidden = true; return; } // zoomed in somewhere else
    const spots = [[mid, up], [mid, down], [x + bw + G, up], [x - w - G, up], [x + bw + G, down], [x - w - G, down], [mid, up - 24], [mid, down + 24], [x + bw + G, y + G], [x - w - G, y + G]].map(fit);
    const covers = ([l, t]) => [[x - 6, y - 6, bw + 12, bh + 12], ...busy].reduce((sum, [a, c, aw, ch]) => sum + Math.max(0, Math.min(l + w, a + aw) - Math.max(l, a)) * Math.max(0, Math.min(t + h, c + ch) - Math.max(t, c)), 0);
    const [l, t] = spots.reduce((best, p) => covers(p) < covers(best) ? p : best);
    tools.style.left = l + 'px'; tools.style.top = t + 'px';
  }
  $$('[data-t]', tools).forEach(b => b.addEventListener('click', () => ({ turn, copy: () => duplicate(), del: remove, shape: () => shapeOn(sel) })[b.dataset.t]()));

  // ---------- drawn walls and shelves ----------
  // A wide see-through line to grab each one, and dots to bend or stretch the selected one.
  function drawMarks(X, Y) {
    const { k } = fitNow, d = line();
    let s = (plan.draws || []).map(o => `<path class="lay-dhit${o.id === dsel ? ' on' : ''}" data-draw="${o.id}" d="${drawPath(o, X, Y)}" stroke-width="${Math.max(14, o.dep * k + 6)}"/>`).join('');
    if (d) {
      const p = d.type === 'pen' ? [d.p[0], d.p[d.p.length - 1]] : d.p, m = drawPoints(d)[Math.floor(drawPoints(d).length / 2)], t = L(Math.round(drawLen(d) / 2.54) * 2.54), w = t.length * 6.4 + 10, off = Math.max(20, d.dep * k / 2 + 16);
      s += `<rect x="${X(m[0]) - w / 2}" y="${Y(m[1]) + off - 9}" width="${w}" height="18" rx="9" fill="#8a2a2a" pointer-events="none"/><text x="${X(m[0])}" y="${Y(m[1]) + off + 4}" text-anchor="middle" font-size="11" fill="#fff" pointer-events="none">${t}</text>`;
      if (d.type !== 'pen') s += p.map((q, i) => `<circle class="lay-dot" data-dot="${i}" cx="${X(q[0])}" cy="${Y(q[1])}" r="7"><title>${d.type === 'curve' && i === 1 ? 'Drag to bend it more or less' : 'Drag this end'}</title></circle>`).join('');
    }
    return s;
  }
  const bar = $('.lay-drawbar', node);
  function setDrawing(d) {
    drawing = d; bar.hidden = !d; box.classList.toggle('drawing', !!d); $('[data-draw-on]', node).classList.toggle('on', !!d);
    if (!d) return;
    setPlacing(false); shaping = null; sel = null; dsel = null; closeNote();
    $$('[data-dt]', bar).forEach(b => b.classList.toggle('on', b.dataset.dt === d.type));
    $$('[data-dk]', bar).forEach(b => b.classList.toggle('on', b.dataset.dk === d.kind));
    $('[data-dhint]', bar).textContent = d.type === 'pen' ? 'Hold the button down and draw.' : d.type === 'curve' ? 'Drag from one end to the other, then drag the middle dot to bend it.' : 'Drag from one end to the other.';
    draw(); panel();
  }
  let lastDraw = { type: 'curve', kind: 'shelf' };
  $('[data-draw-on]', node).addEventListener('click', () => setDrawing(drawing ? null : { ...lastDraw }));
  $('[data-draw-off]', node).addEventListener('click', () => setDrawing(null));
  $$('[data-dt],[data-dk]', bar).forEach(b => b.addEventListener('click', () => { lastDraw = { ...drawing, ...(b.dataset.dt ? { type: b.dataset.dt } : { kind: b.dataset.dk }) }; setDrawing({ ...lastDraw }); }));
  // Pull a point onto a nearby wall or fixture edge, and keep a nearly level or upright line level or upright.
  function pullIn([x, y], from, skip) {
    const reach = 7 / fitNow.k, bs = plan.items.filter(o => o !== skip).map(bounds);
    const near = (v, edges) => { let best = v, d = reach; edges.forEach(e => { if (Math.abs(e - v) < d) { d = Math.abs(e - v); best = e; } }); return best; };
    const nx = near(x, [0, plan.w, ...(from ? from.map(p => p[0]) : []), ...bs.flatMap(o => [o.x, o.x + o.w])]), ny = near(y, [0, plan.d, ...(from ? from.map(p => p[1]) : []), ...bs.flatMap(o => [o.y, o.y + o.h])]);
    return [Math.max(0, Math.min(plan.w, nx)), Math.max(0, Math.min(plan.d, ny))];
  }
  function startDraw(e) {
    const a = drawing.type === 'pen' ? floorAt(e) : pullIn(floorAt(e)), how = drawing, tmp = { id: 'tmp', kind: how.kind, type: how.type, dep: DRAW_KINDS[how.kind].dep, name: '', p: [a, a] };
    base.hist.push();
    const before = plan.draws || [];
    const move = ev => {
      if (how.type === 'pen') { const q = floorAt(ev), z = tmp.p[tmp.p.length - 1]; if (Math.hypot(q[0] - z[0], q[1] - z[1]) * fitNow.k > 3) tmp.p.push(q); }
      else { const b = pullIn(floorAt(ev), [a]); tmp.p = how.type === 'curve' ? bulge(a, b) : [a, b]; }
      plan.draws = [...before, tmp]; draw();
    };
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      if (drawLen(tmp) * fitNow.k < 12) { if (before.length) plan.draws = before; else delete plan.draws; draw(); toast('Hold the button down and drag to draw'); return; }
      if (how.type === 'pen') tmp.p = thin(tmp.p, 2.5 / fitNow.k);
      tmp.id = 'd' + (Math.max(0, ...before.map(o => +o.id.slice(1) || 0)) + 1);
      plan.draws = [...before, tmp];
      setDrawing(null); dsel = tmp.id; draw(); panel();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }

  // ---------- the outline of an area or of the store ----------
  const shapeBox = () => shaping === 'store' ? { x: 0, y: 0, w: plan.w, h: plan.d } : body(plan.items.find(i => i.id === shaping));
  const shapePts = () => cornersOf(shaping === 'store' ? plan.shape : plan.items.find(i => i.id === shaping).shape, shapeBox());
  function setPts(pts) {
    pts = pts.map(p => ({ ...p, x: Math.max(0, Math.min(plan.w, p.x)), y: Math.max(0, Math.min(plan.d, p.y)) }));
    if (shaping === 'store') { const s = shapeIn(pts, shapeBox()); if (s) plan.shape = s; else delete plan.shape; return; }
    const it = item(), b = boxOf(pts);
    if (b.w < 30 || b.h < 10 || (it.v ? b.h : b.w) < 30) return; // too small to be an area
    it.x = b.x; it.y = b.y; it.len = it.v ? b.h : b.w; it.dep = it.v ? b.w : b.h;
    const s = shapeIn(pts, b); if (s) it.shape = s; else delete it.shape;
  }
  function shapeOn(id) { closeNote(); shaping = id; corner = 0; if (id === 'store') sel = null; dsel = null; draw(); panel(); }
  function shapeOff() { shaping = null; draw(); panel(); }
  function shapeMarks(X, Y) {
    if (!shaping) return '';
    const pts = shapePts();
    if (corner >= pts.length) corner = 0;
    let s = `<path class="lay-outline" d="${outlinePath(pts, X, Y)}"/>`;
    pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], flat = Math.abs(p.y - q.y) < 1, up = Math.abs(p.x - q.x) < 1; s += `<line class="lay-side" data-side-i="${i}" x1="${X(p.x)}" y1="${Y(p.y)}" x2="${X(q.x)}" y2="${Y(q.y)}" style="cursor:${flat ? 'ns-resize' : up ? 'ew-resize' : 'move'}"><title>Drag to move this side</title></line>`; });
    pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; if (Math.hypot(p.x - q.x, p.y - q.y) * fitNow.k > 44) { const x = X((p.x + q.x) / 2), y = Y((p.y + q.y) / 2); s += `<g class="lay-more" data-more="${i}"><title>Drag to add a corner here</title><circle cx="${x}" cy="${y}" r="7"/><path d="M${x - 3.5} ${y}h7M${x} ${y - 3.5}v7"/></g>`; } });
    pts.forEach((p, i) => { s += `<rect class="lay-corner${i === corner ? ' on' : ''}" data-corner="${i}" x="${X(p.x) - 6}" y="${Y(p.y) - 6}" width="12" height="12" rx="${p.r ? 6 : 2}"><title>Drag this corner</title></rect>`; });
    return s;
  }

  // ---------- notes: click anywhere, type anything ----------
  // A note stays a small numbered pin, so nothing on the map is covered. A click opens it, a click elsewhere closes it.
  const layer = $('.lay-notes', node);
  let pics = null; // the photo strip under the map
  let itemPics = null; // the photos of every fixture
  let openNote = null, showNotes = true; // the note that is open; whether the pins show
  try { showNotes = localStorage.getItem(NKEY) !== 'off'; } catch (e) { /* private mode */ }
  const cmBtn = $('[data-comments]', node);
  function closeNote() { if (openNote == null) return; openNote = null; drawNotes(); }
  function showNote(id) { if (writing) writing.finish(); openNote = id; drawNotes(); }
  cmBtn.addEventListener('click', () => { showNotes = !showNotes; try { localStorage.setItem(NKEY, showNotes ? 'on' : 'off'); } catch (e) { /* private mode */ } if (writing) writing.finish(); openNote = null; drawNotes(); });
  let placing = false, writing = null; // writing = { finish } while a note is being typed
  const setPlacing = on => { placing = on; box.classList.toggle('placing', on); $('[data-note]', node).classList.toggle('on', on); };
  function placeNotes() {
    const used = [];
    $$('.lay-pin', layer).forEach(p => {
      // on the top right corner of its fixture, or on its spot; pins that would touch move over
      const s = spot(p.pos), { k, ox, oy } = fitNow, b = s && s.it && body(s.it);
      let x = b ? ox + (b.x + b.w) * k : ox + (s ? s.x : p.pos.x) * k, y = b ? oy + b.y * k : oy + (s ? s.y : p.pos.y) * k;
      p.hidden = x < 0 || y < 0 || x > box.clientWidth || y > box.clientHeight; // zoomed in somewhere else
      if (p.hidden) return;
      y = Math.max(9, Math.min(box.clientHeight - 9, y));
      x = Math.max(9, Math.min(box.clientWidth - 9, x));
      while (used.some(u => Math.hypot(u[0] - x, u[1] - y) < 19)) x -= 20;
      used.push([x, y]); p.style.left = x - 9 + 'px'; p.style.top = y - 9 + 'px';
    });
    $$('.lay-n', layer).forEach(n => {
      const x = fitNow.ox + n.pos.x * fitNow.k, y = fitNow.oy + n.pos.y * fitNow.k;
      n.style.left = Math.max(0, Math.min(box.clientWidth - n.offsetWidth, x)) + 'px';
      n.style.top = Math.max(0, Math.min(box.clientHeight - n.offsetHeight, y)) + 'px';
      point(n);
    });
  }
  // The line from a note to what it is about, with a dot at the end. Drag the dot to point at something else.
  const spot = n => spotOf(plan, n, pics && pics.entry(n));
  function point(d) {
    const g = d.ptr, s = spot(d.pos), { k, ox, oy } = fitNow;
    g.style.display = s ? '' : 'none';
    if (!s) return;
    const l = { x: d.offsetLeft, y: d.offsetTop, w: d.offsetWidth, h: d.offsetHeight }, cx = l.x + l.w / 2, cy = l.y + l.h / 2;
    const into = (v, a, len) => Math.max(a, Math.min(a + len, v));
    let x = ox + s.x * k, y = oy + s.y * k;
    if (s.it) {
      // the closest spot on the fixture that the note does not cover
      const b = body(s.it), r = { x: ox + b.x * k, y: oy + b.y * k, w: b.w * k, h: b.h * k }, m = Math.min(9, r.w / 2, r.h / 2);
      const xs = [r.x + m, r.x + r.w / 2, r.x + r.w - m, into(cx, r.x + m, r.w - 2 * m), l.x - 10, l.x + l.w + 10], ys = [r.y + m, r.y + r.h / 2, r.y + r.h - m, into(cy, r.y + m, r.h - 2 * m), l.y - 10, l.y + l.h + 10];
      let best = null;
      xs.forEach(px => ys.forEach(py => {
        if (px < r.x + m - .1 || px > r.x + r.w - m + .1 || py < r.y + m - .1 || py > r.y + r.h - m + .1) return;
        const far = Math.hypot(px - into(px, l.x, l.w), py - into(py, l.y, l.h)), cost = far < 7 ? 1e4 - far : far;
        if (!best || cost < best.cost) best = { cost, px, py };
      }));
      x = best.px; y = best.py;
      const o = $('rect', g), set = { x: r.x - 2, y: r.y - 2, width: r.w + 4, height: r.h + 4 };
      Object.keys(set).forEach(a => o.setAttribute(a, set[a]));
    }
    $('rect', g).style.display = s.it ? '' : 'none';
    const line = $('line', g), dot = $('circle', g);
    line.setAttribute('x1', into(x, l.x + 8, l.w - 16)); line.setAttribute('y1', into(y, l.y + 6, l.h - 12)); line.setAttribute('x2', x); line.setAttribute('y2', y);
    dot.setAttribute('cx', x); dot.setAttribute('cy', y);
  }
  const floorAt = e => { const r = box.getBoundingClientRect(), to = (v, m) => Math.max(0, Math.min(m, v)); return [to((e.clientX - r.left - fitNow.ox) / fitNow.k, plan.w), to((e.clientY - r.top - fitNow.oy) / fitNow.k, plan.d)]; };
  // The fixture at a spot (the smallest one, if they overlap), else the spot itself.
  const about = ([x, y]) => {
    const on = plan.items.filter(i => { const b = body(i); return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h; }).sort((a, b) => runLen(a) * a.dep - runLen(b) * b.dep)[0];
    return on ? on.id : [x, y];
  };
  function drawNotes() {
    layer.innerHTML = '<svg></svg>';
    const all = plan.notes || [];
    cmBtn.hidden = !all.length; cmBtn.classList.toggle('on', showNotes);
    cmBtn.textContent = `${showNotes ? 'Hide' : 'Show'} comments (${all.length})`;
    all.forEach((n, i) => {
      if (n.id === openNote) { layer.append(noteNode(n)); return; }
      if (!showNotes) return;
      const p = el(`<button class="lay-pin" title="${esc(n.text)}" aria-label="Comment ${i + 1}: ${esc(n.text)}">${i + 1}</button>`);
      p.pos = n; p.addEventListener('click', () => showNote(n.id)); p.addEventListener('pointerdown', e => e.stopPropagation());
      layer.append(p);
    });
    if (fitNow) placeNotes();
  }
  function removeNote(id) {
    if (writing) writing.finish();
    if (openNote === id) openNote = null;
    if ((plan.notes || []).some(n => n.id === id)) { base.hist.push(); plan.notes = plan.notes.filter(n => n.id !== id); toast('Comment deleted. Undo brings it back.'); }
    drawNotes(); listNotes();
  }
  // The comments in the side panel.
  function listNotes() {
    const list = $('[data-cms]', side), all = plan.notes || [];
    if (!list) return;
    list.innerHTML = all.length ? `<div class="lay-sub">Comments</div><div class="alist">${all.map((n, i) => `<div class="erow"><button class="arow lay-cm" data-cm="${esc(n.id)}"><span class="lay-num">${i + 1}</span><span>${esc(n.text.split('\n')[0])}${n.text.includes('\n') ? ' …' : ''}</span></button><button class="lay-cx" data-cx="${esc(n.id)}" title="Delete comment" aria-label="Delete comment ${i + 1}">${icon('trash-2')}</button></div>`).join('')}</div>` : '';
    $$('[data-cm]', list).forEach(b => b.addEventListener('click', () => { showNote(b.dataset.cm); const s = spot(plan.notes.find(n => n.id === openNote)); if (s && s.it) revealItem(s.it); else if (s) reveal(s.x, s.y); }));
    $$('[data-cx]', list).forEach(b => b.addEventListener('click', () => removeNote(b.dataset.cx)));
  }
  function noteNode(n) {
    const d = el(`<div class="lay-n" title="Drag to move, click to edit"><div class="t">${esc(n.text)}</div><button data-nx title="Delete comment" aria-label="Delete comment">${icon('trash-2')}</button></div>`);
    d.pos = n;
    d.ptr = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    d.ptr.innerHTML = '<rect rx="5"/><line/><circle r="5.5"><title>Drag to point at something else</title></circle>';
    $('svg', layer).append(d.ptr);
    d.ptr.classList.add('on');
    const lit = on => () => d.ptr.classList.toggle('on', on);
    drag($('circle', d.ptr), {
      threshold: 3,
      onStart() { if (writing) writing.finish(); base.hist.push(); lit(true)(); },
      onMove(e) { n.to = floorAt(e); point(d); },
      onEnd() { n.to = about(n.to); point(d); },
    });
    const p = pics ? pics.find(n) : -1;
    if (p >= 0) {
      const b = el(`<button data-pic title="Show the photo" aria-label="Show the photo"><img alt="" draggable="false"></button>`);
      pics.thumb(p).then(u => { $('img', b).src = u; }, () => {});
      b.addEventListener('click', () => { if (writing) writing.finish(); pics.show(p); });
      d.prepend(b);
      d.classList.toggle('has-pic', true); d.classList.toggle('hl', pics.isFor(n));
    }
    $('[data-nx]', d).addEventListener('mousedown', e => e.preventDefault()); // else typing ends here and redraws the note under the click
    $('[data-nx]', d).addEventListener('click', () => removeNote(n.id));
    let p0, keep; // keep = what it pointed at, so a note without its own spot keeps pointing there when it is moved
    drag(d, {
      filter: e => !e.target.closest('[data-nx],[data-pic],textarea'),
      onStart() { if (writing) writing.finish(); base.hist.push(); p0 = { x: n.x, y: n.y }; const s = spot(n); keep = s ? (s.it ? s.it.id : [s.x, s.y]) : undefined; },
      onMove(e, dx, dy) { n.to = n.to || keep; n.x = Math.max(0, Math.min(plan.w, p0.x + dx / fitNow.k)); n.y = Math.max(0, Math.min(plan.d, p0.y + dy / fitNow.k)); placeNotes(); },
      onClick() { write(n, d); },
    });
    return d;
  }
  function write(n, d, fresh) {
    if (writing) writing.finish();
    d.classList.add('edit');
    $('.t', d).replaceWith(el('<textarea rows="1" maxlength="1000" aria-label="Note" placeholder="Type a measurement or comment"></textarea>'));
    const ta = $('textarea', d);
    ta.value = n.text;
    const grow = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; placeNotes(); };
    const finish = keep => {
      if (!writing) return;
      writing = null;
      const text = keep === false ? n.text : ta.value.trim();
      if (text !== n.text) {
        base.hist.push();
        if (!text) plan.notes = plan.notes.filter(o => o.id !== n.id);
        else { n.text = text; if (fresh) { plan.notes = [...(plan.notes || []), n]; openNote = n.id; } }
        listNotes();
      }
      drawNotes();
    };
    writing = { finish };
    ta.addEventListener('input', grow);
    ta.addEventListener('blur', () => finish());
    ta.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.stopPropagation(); finish(false); }
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') finish();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); finish(); base.save(); }
    });
    grow(); ta.focus();
  }
  function noteAt(e) {
    closeNote();
    const p = floorAt(e), up = 58 / fitNow.k; // the note goes above what it points at, so that stays in view
    const n = { id: 'n' + (Math.max(0, ...(plan.notes || []).map(o => +o.id.slice(1) || 0)) + 1), x: Math.min(plan.w, p[0] + 22 / fitNow.k), y: p[1] > up ? p[1] - up : p[1] + 30 / fitNow.k, to: about(p), text: '' };
    const d = noteNode(n);
    layer.append(d); placeNotes(); write(n, d, true);
  }
  $('[data-note]', node).addEventListener('click', () => { setDrawing(null); setPlacing(!placing); if (placing) toast('Click the spot or fixture you want to write about'); });
  box.addEventListener('pointerdown', e => {
    if (e.target.closest('.zoom-ctl')) return;
    if (drawing && e.button === 0) { e.preventDefault(); e.stopPropagation(); startDraw(e); return; }
    if (!placing || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    setPlacing(false); noteAt(e);
  }, true);
  box.addEventListener('dblclick', e => { if (!e.target.closest('[data-item],[data-grip],[data-lab],[data-draw],[data-dot],[data-corner],[data-more],[data-side-i],.lay-n,.lay-pin,.lay-tools,.lay-edit')) noteAt(e); });

  // Pull an edge onto a nearby wall or fixture edge, else to whole inches (or cm).
  function snap(it) {
    const reach = 7 / fitNow.k, b = bounds(it), others = plan.items.filter(o => o !== it).map(bounds);
    const one = (pos, len, edges, key) => {
      let best = null;
      edges.forEach(e => [pos, pos + len].forEach(p => { const d = e - p; if (Math.abs(d) < reach && (best == null || Math.abs(d) < Math.abs(best))) best = d; }));
      const grid = unit === 'cm' ? 1 : 2.54;
      it[key] += best == null ? Math.round(pos / grid) * grid - pos : best;
    };
    one(b.x, b.w, [0, plan.w, ...others.flatMap(o => [o.x, o.x + o.w])], 'x');
    one(b.y, b.h, [0, plan.d, ...others.flatMap(o => [o.y, o.y + o.h])], 'y');
  }

  // ---------- typing over a name or size on the drawing ----------
  let editing = null, labHit = null; // labHit = the label under the pointer when the button went down
  function closeLabel() { if (!editing) return; const d = editing.d; editing = null; d.remove(); draw(); }
  function editLabel(id, f) {
    closeLabel();
    sel = id; panel();
    const it = item(), S = isShelving(it);
    const inp = (k, label, w) => `<label><span>${label}</span><input class="field" data-e="${k}" autocomplete="off" style="width:${w}px"></label>`;
    const d = el(`<div class="lay-edit card">${inp('name', S ? titleOf(plan, it) : 'Name', 190)}${inp('len', 'Length', 86)}<i>×</i>${inp('dep', 'Depth', 86)}${goodsPick(it)}</div>`);
    const gp = $('[data-pick="goods"]', d);
    if (gp) gp.addEventListener('change', () => { if (item() === it) { setGoods(it, gp.value); panel(); } });
    const show = () => { const v = { name: it.name, len: L(runLen(it)), dep: L(it.dep) }; $$('[data-e]', d).forEach(i => { i.value = v[i.dataset.e]; }); };
    const place = () => {
      const on = $(`[data-lab="${id}"]`, art) || $(`[data-item="${id}"]`, art);
      if (!on) return; // undone while typing
      const at = on.getBoundingClientRect(), r = box.getBoundingClientRect();
      d.style.left = Math.max(0, Math.min(box.clientWidth - d.offsetWidth, at.left + at.width / 2 - r.left - d.offsetWidth / 2)) + 'px';
      d.style.top = Math.max(0, Math.min(box.clientHeight - d.offsetHeight, at.top + at.height / 2 - r.top - d.offsetHeight / 2)) + 'px';
    };
    editing = { d, place }; box.append(d); tools.hidden = true; show(); place();
    $$('[data-e]', d).forEach(i => {
      i.addEventListener('focus', () => i.select());
      i.addEventListener('change', () => { if (item() === it) typed(i.dataset.e, i.value); show(); });
      i.addEventListener('keydown', e => {
        if (e.key === 'Escape') { e.stopPropagation(); show(); closeLabel(); }
        if (e.key === 'Enter') { i.blur(); closeLabel(); }
      });
    });
    d.addEventListener('focusout', () => setTimeout(() => { if (editing && editing.d === d && !d.contains(document.activeElement)) closeLabel(); }));
    $('[data-e="name"]', d).placeholder = 'Type a name';
    $(`[data-e="${f}"]`, d).focus();
  }
  // on pointerup, not click: closing the box that was open redraws the label in between
  box.addEventListener('pointerup', () => { const h = labHit; labHit = null; if (h && plan.items.some(i => i.id === h.id)) editLabel(h.id, h.f); });
  box.addEventListener('dblclick', e => {
    const g = !shaping && e.target.closest('[data-item]'), it = g && plan.items.find(i => i.id === g.dataset.item);
    if (it && !['checkout', 'endcap', 'coldcap', 'corner'].includes(it.kind)) editLabel(it.id, 'name');
  });

  // Dragging: listeners sit on the box, because the drawing inside is replaced on every move.
  let act = null;
  drag(box, {
    threshold: 3,
    filter: e => {
      labHit = null;
      if (e.target.closest('.lay-tools,.lay-edit,.lay-n')) return false; // an open note handles its own presses
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); // commit a value being typed, while its fixture is still selected
      closeNote();
      const at = q => e.target.closest(`[data-${q}]`), num = (q, a) => +at(q).dataset[a];
      if (shaping) {
        act = at('corner') ? { how: 'corner', i: num('corner', 'corner') } : at('more') ? { how: 'more', i: num('more', 'more') } : at('side-i') ? { how: 'side', i: num('side-i', 'sideI') } : null;
        if (act) { if (act.how === 'corner' && corner !== act.i) { corner = act.i; draw(); panel(); } return true; }
        if (at('item') && at('item').dataset.item === shaping) return false;
        shaping = null; sel = null; draw(); panel();
      }
      if (at('dot')) { act = { how: 'dot', i: num('dot', 'dot') }; return true; }
      if (at('draw')) { act = { how: 'line' }; if (dsel !== at('draw').dataset.draw || sel) { dsel = at('draw').dataset.draw; sel = null; draw(); panel(); } return true; }
      if (dsel) { dsel = null; draw(); panel(); }
      const lab = e.target.closest('[data-lab]');
      if (lab) { labHit = { id: lab.dataset.lab, f: e.target.dataset.f || 'name' }; return false; }
      const g = e.target.closest('[data-item]');
      act = e.target.closest('[data-grip]') ? 'size' : g ? 'move' : null;
      if (act === 'move' && sel !== g.dataset.item) { sel = g.dataset.item; draw(); panel(); }
      if (!act && sel) { sel = null; draw(); panel(); }
      if (!act && view.z > 1) act = 'pan';
      return !!act;
    },
    onStart(e) {
      if (act === 'pan') { act = { how: 'pan', x: e.clientX, y: e.clientY }; zoomer.stop(); box.classList.add('panning'); return; }
      base.hist.push(); layer.classList.add('away');
      const it = item();
      if (act.how === 'more') { const p = shapePts(), q = p[(act.i + 1) % p.length], a = p[act.i]; p.splice(act.i + 1, 0, { x: (a.x + q.x) / 2, y: (a.y + q.y) / 2 }); corner = act.i + 1; act = { how: 'corner', i: corner, pts: p }; return; }
      if (act.how === 'corner' || act.how === 'side') { act.pts = shapePts(); return; }
      if (act.how) { act.p = clone(line().p); return; }
      act = { how: act, x: it.x, y: it.y, len: runLen(it) };
    },
    onEnd() { if (act.how === 'pan') { box.classList.remove('panning'); return; } layer.classList.remove('away'); placeNotes(); if (shaping || dsel) panel(); },
    onClick() { act = null; },
    onMove(e, dx, dy) {
      if (act.how === 'pan') { panBy(act.x - e.clientX, act.y - e.clientY); act.x = e.clientX; act.y = e.clientY; return; }
      const it = item(), k = fitNow.k;
      if (act.how === 'corner') {
        const p = act.pts[act.i], [x, y] = pullIn([p.x + dx / k, p.y + dy / k], act.pts.filter(q => q !== p).map(q => [q.x, q.y]), it);
        setPts(act.pts.map(q => q === p ? { ...p, x, y } : q)); draw(); values(); return;
      }
      if (act.how === 'side') {
        const p = act.pts[act.i], q = act.pts[(act.i + 1) % act.pts.length], flat = Math.abs(p.y - q.y) < 1, up = !flat && Math.abs(p.x - q.x) < 1;
        const [x, y] = pullIn([p.x + (flat ? 0 : dx / k), p.y + (up ? 0 : dy / k)], act.pts.filter(o => o !== p && o !== q).map(o => [o.x, o.y]), it), mx = flat ? 0 : x - p.x, my = up ? 0 : y - p.y;
        setPts(act.pts.map(o => o === p || o === q ? { ...o, x: o.x + mx, y: o.y + my } : o)); draw(); values(); return;
      }
      if (act.how === 'dot') { const d = line(), other = act.p.filter((_, i) => i !== act.i); d.p = act.p.map((q, i) => i === act.i ? (d.type === 'curve' && i === 1 ? floorAt(e) : pullIn([q[0] + dx / k, q[1] + dy / k], other)) : q); draw(); return; }
      if (act.how === 'line') {
        const xs = act.p.map(q => q[0]), ys = act.p.map(q => q[1]), mx = Math.max(-Math.min(...xs), Math.min(plan.w - Math.max(...xs), dx / k)), my = Math.max(-Math.min(...ys), Math.min(plan.d - Math.max(...ys), dy / k));
        line().p = act.p.map(([x, y]) => [x + mx, y + my]); draw(); return;
      }
      if (!it) return;
      if (act.how === 'move') { it.x = act.x + dx / k; it.y = act.y + dy / k; snap(it); clampItem(plan, it); }
      else {
        const cap = it.kind === 'aisle' && it['cap' + endAt(it, true)] ? capOf(it) : 0, room = (it.v ? plan.d - it.y : plan.w - it.x) - cap;
        const want = Math.min(room, act.len + (it.v ? dy : dx) / k);
        if (isBend(it)) it.secW = Math.max(30, Math.min(room, 305, Math.round(want / 2.54) * 2.54));
        else if (isShelving(it)) it.n = Math.max(1, Math.min(60, Math.floor(room / it.secW + .01) || 1, Math.round(want / it.secW)));
        else { const grid = unit === 'cm' ? 5 : 7.62; it.len = Math.max(30, Math.min(room, Math.round(want / grid) * grid)); }
      }
      draw(); values();
    },
  });

  // ---------- side panel ----------
  const gmark = m => m ? ` <i class="gmark${m === 'ok' ? ' ok" title="Sizes checked">✓' : '" title="Has a guessed size">!'}</i>` : '';
  const field = (f, label, hint = '') => `<label class="lay-f" for="lf-${f}"><span>${label}${hint ? `<small class="mut">${hint}</small>` : ''}</span><input class="field" id="lf-${f}" data-f="${f}" autocomplete="off"><button type="button" class="lay-guess" data-ok="${f}" title="Nobody measured this yet. Type the real size, or press here if it is right." hidden><i class="gmark">!</i> Guess<span>It is right</span></button></label>`;
  const pick = (f, label, list, on) => `<label class="lay-f"><span>${label}</span><select class="field" data-pick="${f}">${Object.entries(list).map(([v, l]) => `<option value="${v}"${v === on ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`;
  // Dry, Cooler or Frozen: what the shelf shows to place. A freezer that looks like one always holds frozen items, with its own dry shelves.
  const goodsPick = it => {
    if (it.kind !== 'cooler' && it.kind !== 'aisle' && it.kind !== 'multideck' || it.kind === 'aisle' && lookOf(it) === 'freezer') return '';
    const old = it.kind === 'aisle' && st.aisles[it.from - 1], doors = it.kind === 'cooler' && it.from ? st.cooler.doors.slice(it.from - 1, it.from - 1 + it.had) : [];
    const lead = runOf(plan, it).find(o => o.goods);
    const on = scopeOf({ kind: it.kind, look: it.look, name: it.name, zones: doors.map(d => d.zone), goods: lead ? lead.goods : old && old.goods });
    return pick('goods', 'Items', Object.fromEntries([...(on === 'cold' ? [['', 'Mixed']] : []), ...goodsFor(it.kind)]), on === 'cold' ? '' : on);
  };
  const setGoods = (it, g) => { if (!g) return; base.hist.push(); runOf(plan, it).forEach(o => { o.goods = g; }); draw(); };
  const check = (f, label) => `<label class="lay-c"><input type="checkbox" data-c="${f}"> ${label}</label>`;

  const corner3 = p => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`, act2 = { size: 0 }, near2 = (a, b) => Math.abs(a - b) < .1; // act2.size = the corner size typed last
  let kindOpen = false;                  // the list of kinds in the side panel
  function panel() {
    hidePrev();
    const it = item();
    const units = `<div class="seg-tg" role="group" aria-label="Units"><button data-unit="ft">ft / in</button><button data-unit="cm">cm</button></div>`;
    const d = line(), sb = shaping && shapeBox(), size = sb && Math.min(unit === 'cm' ? 120 : 121.92, Math.round(Math.min(sb.w, sb.h) / 2));
    if (shaping) {
      const pts = shapePts(), p = pts[Math.min(corner, pts.length - 1)];
      side.innerHTML = `<div class="lay-h"><button class="pill ac sm" data-shape-off>${icon('check')} Done</button>${units}</div>
        <div class="ttl lay-ttl">Shape: ${esc(shaping === 'store' ? 'the store' : titleOf(plan, it))}</div>
        <ul class="lay-how"><li><b>Drag a square</b> to move a corner</li><li><b>Drag a side</b> to make the area bigger or smaller</li><li><b>Drag a plus</b> to add a corner</li></ul>
        <div class="lay-sub">The dark corner</div>
        <div class="lay-kinds"><button data-how="square">${corner3('M3 21V3h18')} Square</button><button data-how="round">${corner3('M3 21V15A12 12 0 0 1 15 3h6')} Curved</button><button data-how="cut">${corner3('M3 21V14L14 3h7')} Slanted</button><button data-how="step">${corner3('M3 21V13h10V3h8')} Step in</button></div>
        <div class="lay-g"><label class="lay-f"><span>Size of it</span><input class="field" data-size autocomplete="off" value="${L(p.r || act2.size || size)}"></label></div>
        <div class="row lay-acts"><button class="pill flat sm" data-corner-del${pts.length < 4 ? ' disabled' : ''}>${icon('trash-2')} Remove corner</button><button class="pill flat sm" data-plain>Plain rectangle</button></div>
        <div class="lay-warn"></div>`;
      $$('[data-how]', side).forEach(b => b.classList.toggle('on', b.dataset.how === (p.r ? 'round' : 'square')));
      const read = () => { const v = parseLen($('[data-size]', side).value, unit); if (v == null || v < 2 || v > 3000) { toast('Type a size like 2 ft or 60 cm', 'ac'); return null; } act2.size = v; return v; };
      const set = next => { base.hist.push(); setPts(next); draw(); panel(); };
      $$('[data-how]', side).forEach(b => b.addEventListener('click', () => { const v = read(); if (v) set(changeCorner(shapePts(), corner, b.dataset.how, v)); }));
      $('[data-size]', side).addEventListener('change', () => { const v = read(), q = shapePts(); if (v && q[corner].r) set(changeCorner(q, corner, 'round', v)); });
      $('[data-corner-del]', side).addEventListener('click', () => { const q = shapePts(); q.splice(corner, 1); corner = Math.max(0, corner - 1); set(q); });
      $('[data-plain]', side).addEventListener('click', () => { base.hist.push(); if (shaping === 'store') delete plan.shape; else delete item().shape; corner = 0; draw(); panel(); });
      $('[data-shape-off]', side).addEventListener('click', shapeOff);
    } else if (d) {
      side.innerHTML = `<div class="lay-h"><button class="pill flat sm" data-back2>${icon('arrow-left')} All</button>${units}</div>
        <div class="ttl lay-ttl">Drawn ${DRAW_KINDS[d.kind].label.toLowerCase()}</div>
        <div class="row lay-acts"><button class="pill flat sm" data-del-line>${icon('trash-2')} Remove</button></div>
        <label class="lay-f"><span>What is it?<small class="mut">optional</small></span><input class="field" data-l="name" autocomplete="off" value="${esc(d.name)}" placeholder="Curved bread shelf"></label>
        <label class="lay-f"><span>It is a</span><select class="field" data-l="kind">${Object.entries(DRAW_KINDS).map(([k, o]) => `<option value="${k}"${k === d.kind ? ' selected' : ''}>${o.label}</option>`).join('')}</select></label>
        <label class="lay-f"><span>${d.kind === 'wall' ? 'Thickness' : 'Depth'}</span><input class="field" data-l="dep" autocomplete="off" value="${L(d.dep)}"></label>
        <div class="mut lay-note">${L(Math.round(drawLen(d) / 2.54) * 2.54)} long. ${d.type === 'pen' ? 'Drag it to move it.' : `Drag the dots to change it${d.type === 'curve' ? '; the middle one bends it' : ''}. Drag the line to move it.`}</div>`;
      $$('[data-l]', side).forEach(i => i.addEventListener('change', () => {
        const o = line(), f = i.dataset.l;
        let v = f === 'name' ? i.value.trim().slice(0, 40) : i.value;
        if (f === 'dep') { v = parseLen(i.value, unit); if (v == null || v < 2 || v > 300) { toast('Type a size like 2 ft or 60 cm', 'ac'); i.value = L(o.dep); return; } }
        base.hist.push();
        if (f === 'kind' && near2(o.dep, DRAW_KINDS[o.kind].dep)) o.dep = DRAW_KINDS[v].dep;
        o[f] = v; draw(); panel();
      }));
      $('[data-del-line]', side).addEventListener('click', removeLine);
    } else if (!it) {
      side.innerHTML = `<div class="lay-h"><div class="ttl">Store size</div>${units}</div>
        <div class="lay-g">${field('W', 'Width', 'wall to wall')}${field('D', 'Depth', 'top to bottom')}</div>
        <div class="lay-toCheck" hidden></div>
        <button class="pill flat sm lay-storeshape" data-shape-store>${icon('move-diagonal')} Change the store's shape</button>
        <div class="lay-warn"></div>
        <div class="mut lay-note">Type sizes like <b>12 ft 6 in</b>, <b>150 in</b> or <b>380 cm</b>. Click a fixture to change, turn or copy it, drag it to move it. Click a name or size on the drawing to type over it. To write a note, double-click an empty spot or press <b>Write a note</b> and click anywhere. <b>Draw</b> adds curved or straight walls and shelves.</div>
        <div data-cms></div>
        <div class="lay-sub">On this layout</div>
        <div class="alist">${plan.items.map(i => `<button class="arow" data-hit="${esc(i.id)}"><span class="lbl">${esc(titleOf(plan, i))}${isShelving(i) && i.name ? ` <span class="mut">${esc(i.name)}</span>` : ''}</span><span class="mut" style="font-size:13px">${itemPics && itemPics.of(i).length ? `${icon('image')} ` : ''}${L(runLen(i))}${gmark(markOf(st, i))}</span></button>`).join('')}${(plan.draws || []).map(o => `<button class="arow" data-line="${esc(o.id)}"><span class="lbl">${esc(o.name || `Drawn ${DRAW_KINDS[o.kind].label.toLowerCase()}`)}</span><span class="mut" style="font-size:13px">${L(Math.round(drawLen(o) / 2.54) * 2.54)}</span></button>`).join('')}</div>
        <div class="mut lay-state"></div>`;
    } else {
      const S = isShelving(it), k = KINDS[it.kind], bend = isBend(it), aisle = it.kind === 'aisle';
      side.innerHTML = `<div class="lay-h"><button class="pill flat sm" data-back2>${icon('arrow-left')} All</button>${units}</div>
        <div class="ttl lay-ttl"></div>
        <div class="row lay-acts"><button class="pill flat sm" data-turn>${icon('refresh-cw')} Turn 90°</button><button class="pill flat sm" data-dup>${icon('copy')} Copy</button>${shapeable(it) ? `<button class="pill flat sm" data-shape>${icon('move-diagonal')} Shape</button>` : ''}<button class="pill flat sm" data-del>${icon('trash-2')} Remove</button></div>
        <div class="ip" hidden></div>
        <div class="lay-now" hidden></div>
        ${bend || it.kind === 'corner' ? '' : `<details class="lay-kind"${kindOpen ? ' open' : ''}><summary>Kind: <b>${ADD.find(a => a[0] === addKind(it))[1]}</b><span>Change</span></summary><div>${ADD.filter(([q]) => q !== 'bend').map(([q, l]) => `<button class="chip${q === addKind(it) ? ' on' : ''}" data-kind="${q}" aria-pressed="${q === addKind(it)}" aria-describedby="lay-prev">${l}</button>`).join('')}</div></details>`}
        ${!bend && Object.keys(LOOKS[it.kind] || {}).length > 1 ? `<label class="lay-f"><span>Looks like</span><select class="field" data-look>${[...Object.entries(LOOKS[it.kind]), ...(it.kind === 'aisle' ? [['open', OPEN_TOP]] : [])].map(([v, l]) => `<option value="${v}"${v === (openTop(it) ? 'open' : lookOf(it)) ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
        <div class="lay-allok" hidden></div>
        <div class="lay-warn"></div>
        ${it.kind === 'checkout' ? '' : field('name', 'Name', S || it.kind === 'entrance' ? 'optional' : '')}
        ${goodsPick(it)}
        <div class="lay-g">${aisle ? field('no', 'Aisle number') : ''}
        ${bend ? field(it.v ? 'dep' : 'len', 'Side to side') + field(it.v ? 'len' : 'dep', 'Top to bottom') + field('a', 'Shelf depth', it.at[1] === 'r' ? 'left end' : 'right end') + field('b', 'Shelf depth', it.at[0] === 'b' ? 'top end' : 'bottom end') + field('shelves', 'Shelves') + field('shelfH', 'Shelf gap', 'shelf to shelf') : field('len', 'Length') + field('dep', 'Depth', aisle && it.sides !== 1 ? 'both sides' : '')}
        ${bend ? '' : S ? field('n', `${k.unit}s`, aisle && it.sides !== 1 ? 'on each side' : '') + field('secW', `${k.unit} width`) + (hasDry(it) ? field('shelfH', 'Freezer height', 'inside') : field('shelves', 'Shelves') + field('shelfH', 'Shelf gap', 'shelf to shelf')) : ''}${it.kind === 'corner' ? field('shelves', 'Shelves') : ''}</div>
        ${hasDry(it) ? `<div class="lay-sub">Dry on top</div><div class="lay-g">${field('dryL', 'Length')}${field('dryD', 'Depth', 'both sides')}${field('dryN', 'Shelves')}${field('dryH', 'Shelf gap', 'shelf to shelf')}</div>` : ''}
        ${bend ? `<button class="pill flat sm" data-join style="margin-top:12px">${icon('move-diagonal')} Fit between the two shelves</button>` : ''}
        ${bend || it.kind === 'corner' ? pick('at', 'Corner it fills', CORNER_AT, it.at) + pick('front', 'Front', CORNER_FRONT, it.front) : ''}
        ${bend ? `<div class="lay-cs">${check('one', 'One aisle with the shelves it touches')}</div>` : ''}<div class="mut lay-note" data-run hidden></div>
        ${aisle && !bend ? `<div class="lay-cs">${check('two', 'Shelves on both sides')}${[false, true].map(far => check('cap' + endAt(it, far), `${it.capD && lookOf(it) === 'freezer' ? 'Sideways freezer' : 'Endcap'} at the ${it.v ? (far ? 'bottom' : 'top') : far ? 'right' : 'left'} end`)).join('')}</div>` : ''}
        <div class="lay-sub">Where it stands</div>
        <div class="lay-g">${field('x', 'From left wall')}${field('y', 'From top wall')}</div>
        <div class="mut lay-note">Arrow keys move it by ${unit === 'cm' ? '1 cm, with Shift 25 cm' : '1 inch, with Shift 1 foot'}. R turns it. ${it.kind === 'coldcap' ? 'The thick blue line is the open front, where shoppers reach in. ' : ''}The red labels show the clear floor around it.</div>`;
    }
    $$('[data-unit]', side).forEach(b => { b.classList.toggle('on', b.dataset.unit === unit); b.addEventListener('click', () => { unit = b.dataset.unit; try { localStorage.setItem(UKEY, unit); } catch (e) { /* private mode */ } draw(); panel(); }); });
    const on = (q, fn) => { const b = $(q, side); if (b) b.addEventListener('click', fn); };
    $$('[data-hit]', side).forEach(b => b.addEventListener('click', () => { sel = b.dataset.hit; draw(); panel(); revealItem(); }));
    on('[data-back2]', () => { sel = null; draw(); panel(); });
    on('[data-turn]', turn); on('[data-dup]', () => duplicate()); on('[data-del]', remove);
    on('[data-join]', () => { const x = clone(item()); if (!joinBend(plan, x, null, true)) { toast('No two wall shelves meet in a corner here. Drag it or type its sizes.', 'ac'); return; } base.hist.push(); Object.assign(item(), x); draw(); panel(); revealItem(); });
    $$('[data-f]', side).forEach(i => {
      i.addEventListener('focus', () => i.select());
      i.addEventListener('keydown', e => { if (e.key === 'Enter') { const was = item(), same = i.value === i.defaultValue; i.blur(); if (same && item() === was) isRight([i.dataset.f]); } if (e.key === 'Escape') { values(); i.blur(); } });
      i.addEventListener('change', () => typed(i.dataset.f, i.value));
    });
    $$('[data-c]', side).forEach(c => c.addEventListener('change', () => {
      base.hist.push();
      const x = item();
      if (c.dataset.c === 'two') { x.sides = c.checked ? 2 : 1; } else x[c.dataset.c] = c.checked;
      clampItem(plan, x); draw(); panel();
    }));
    $$('[data-pick]', side).forEach(s => s.addEventListener('change', () => { if (s.dataset.pick === 'goods') { setGoods(item(), s.value); return; } base.hist.push(); item()[s.dataset.pick] = s.value; draw(); if (s.dataset.pick === 'at') panel(); }));
    if (it && !shaping) { showPics(); showNow(); }
    const cms = $('[data-cms]', side);
    if (cms) { cms.addEventListener('mousedown', e => e.preventDefault()); listNotes(); } // same reason as on the note itself
    $$('[data-line]', side).forEach(b => b.addEventListener('click', () => { dsel = b.dataset.line; draw(); panel(); const p = drawPoints(line()); reveal(...p[Math.floor(p.length / 2)]); }));
    $$('[data-kind]', side).forEach(b => {
      const k = b.dataset.kind;
      previews(b, k);
      b.addEventListener('click', () => { if (k !== addKind(item()) || k === 'dairy' && !item().look) toKind(k); });
    });
    const kd = $('.lay-kind', side);
    if (kd) kd.addEventListener('toggle', () => { kindOpen = kd.open; });
    const ss = $('[data-shape-store]', side), sh = $('[data-shape]', side);
    if (ss) ss.addEventListener('click', () => shapeOn('store'));
    if (sh) sh.addEventListener('click', () => shapeOn(sel));
    const lk = $('[data-look]', side);
    if (lk) lk.addEventListener('change', () => { base.hist.push(); const it = item(), open = lk.value === 'open'; it.look = open ? 'freezer' : lk.value; if (open) it.open = true; else delete it.open; draw(); showNow(); });
    $$('[data-ok]', side).forEach(b => b.addEventListener('click', e => { e.preventDefault(); isRight([b.dataset.ok]); }));
    values(); status(); draw();
  }

  // The photos of the selected fixture, at the top of the side panel.
  function showPics() {
    const it = item(), n = $('.ip', side);
    if (!itemPics || !it || !n) return;
    n.hidden = false;
    itemPics.panel(n, it, titleOf(plan, it), list => { base.hist.push(); it.pics = list; showPics(); });
  }

  // How the fixture looks now, drawn the way its own screen draws it. Kind and Looks like, right under it, change it.
  function showNow() {
    const it = item(), n = $('.lay-now', side), few = it && it.n > 3, html = n && it ? emptyShelves(few ? { ...it, n: 3 } : it) : '';
    if (!n) return;
    n.hidden = !html;
    if (!html || n._html === html + it.n) return;
    n._html = html + it.n;
    const u = isShelving(it) ? KINDS[it.kind].unit.toLowerCase() : '';
    n.innerHTML = `<div class="lay-now-h"><b>Design now</b><span class="mut">${u ? `${few ? `3 of ${it.n}` : it.n} ${u}${it.n > 1 ? 's' : ''}` : ''}</span></div>${html}`;
    const r = $('.lay-real', n), d = r.firstChild, w = d.offsetWidth, h = d.offsetHeight, k = Math.min(1, (n.clientWidth - 20) / w, 170 / h);
    d.style.transform = `scale(${k})`; r.style.width = w * k + 'px'; r.style.height = h * k + 'px';
  }
  // These sizes are right as they are.
  function isRight(fields) {
    const it = item(), g = it ? guesses(st, it) : storeGuesses(plan), l = fields.filter(f => g.includes(f));
    if (!l.length) return;
    base.hist.push(); confirm(it || plan, ...l); draw(); values();
  }
  // A click on the mark of a fixture: red to green, all its sizes are right now. Green to red: they need checking again.
  function flip(it) {
    const done = markOf(st, it) === 'ok';
    base.hist.push();
    if (done) it.sure = null; else confirm(it, ...guesses(st, it));
    draw(); if (sel) values(); else panel();
    toast(done ? `${titleOf(plan, it)} is marked to check again` : `${titleOf(plan, it)}: sizes checked ✓`);
  }
  box.addEventListener('pointerdown', e => { if (!shaping && !e.button && e.target.closest('[data-mark]')) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  box.addEventListener('click', e => { const m = !shaping && e.target.closest('[data-mark]'), it = m && plan.items.find(i => i.id === m.dataset.mark); if (it) flip(it); });
  // The red marks: beside every size that nobody measured or confirmed.
  function marks() {
    const it = item(), g = it ? guesses(st, it) : storeGuesses(plan);
    $$('[data-ok]', side).forEach(b => { b.hidden = !g.includes(b.dataset.ok); });
    const all = $('.lay-allok', side), todo = $('.lay-toCheck', side);
    if (all) {
      const m = markOf(st, it), ok = m === 'ok';
      all.hidden = !m; all.classList.toggle('ok', ok);
      all.innerHTML = `${gmark(m)}<span>${ok ? 'Sizes checked.' : 'Not measured yet. Type the real sizes.'}</span><button class="pill flat sm" data-allok>${ok ? 'Check again' : 'Mark as done'}</button>`;
      $('[data-allok]', all).addEventListener('click', () => flip(it));
    }
    if (todo) {
      const n = plan.items.filter(i => guesses(st, i).length).length;
      todo.hidden = !n; todo.innerHTML = `<i class="gmark">!</i><span><b>${n} of ${plan.items.length} have a size to check.</b> Click one, then type the real size or click its red mark when it is right.</span>`;
    }
  }

  // Put the current numbers in the boxes without rebuilding them, so Tab moves on to the next box.
  function values() {
    const it = item(), b = it && bounds(it);
    const v = it ? { name: it.name, no: aisleNo(plan, it), len: L(runLen(it)), dep: L(it.dep), n: it.n, secW: L(it.secW || 0), shelves: it.shelves, shelfH: L(it.shelfH || 0, true), dryL: L(dryLen(it)), dryD: L(dryDepth(it)), dryN: it.shelves - 1, dryH: L(dryGap(it) || 0, true), a: L(it.a || 0), b: L(it.b || 0), x: L(b.x), y: L(b.y) } : { W: L(plan.w), D: L(plan.d) };
    $$('[data-f]', side).forEach(i => { i.value = i.defaultValue = v[i.dataset.f] ?? ''; });
    marks();
    if (it) { const c = { two: it.sides !== 1, capA: it.capA, capB: it.capB, one: it.one }; $$('[data-c]', side).forEach(i => { i.checked = !!c[i.dataset.c]; }); if (!shaping) $('.lay-ttl', side).textContent = titleOf(plan, it); }
    const run = it ? runOf(plan, it) : [], note = $('[data-run]', side);
    if (note) {
      note.hidden = run.length < 2 && !(isBend(it) && it.one);
      note.textContent = run.length > 1 ? `Part of one long aisle with ${run.filter(o => o !== it).map(o => o.name || 'a shelf without a name').join(' and ')}.` : 'It touches no wall shelf yet, or that shelf has an endcap, so it is an aisle of its own.';
    }
  }
  function status() {
    const s = $('.lay-state', side);
    if (s) s.textContent = st.planDraft ? 'This is a draft. The store map changes when you press Make final.' : st.plan ? 'This layout is final and on the store map.' : 'Starting from the sample layout.';
  }

  // Limits catch slips such as 48 typed for inches while the box expects feet.
  const LIM = { W: [300, 15000], D: [300, 15000], len: [30, 9000], dep: [10, 1500], secW: [20, 610], a: [10, 305], b: [10, 305], shelfH: [8, 250], dryH: [8, 250], x: [0, 15000], y: [0, 15000] };
  const COUNT = { n: 60, shelves: 12, dryN: 11, no: 99 };
  function typed(f, text) {
    const it = item();
    if (f === 'name') { base.hist.push(); const look = lookOf(it); it.name = text.trim().slice(0, 40); if (['cheese', 'bakery', 'freezer'].includes(look) && lookOf(it) !== look) it.look = look; draw(); values(); return; } // an island stays one under any name
    let v;
    if (COUNT[f]) {
      v = /^\s*\d+\s*$/.test(text) ? +text : -1;
      const lo = f === 'dryN' ? 0 : 1; if (v < lo || v > COUNT[f]) { toast(`Type a whole number from ${lo} to ${COUNT[f]}`, 'ac'); values(); return; }
    } else {
      const small = f === 'shelfH' || f === 'dryH', [lo, hi] = f === 'dryD' ? [10, it.dep] : f === 'dryL' ? [30, Math.max(bounds(it).w, bounds(it).h)] : f === 'dep' && isShelving(it) ? [10, 305] : LIM[f];
      v = parseLen(text, unit, small);
      if (v == null) { toast('Type a size like 12 ft 6 in, 150 in or 380 cm', 'ac'); values(); return; }
      if (v < lo || v > hi) { toast(`That is ${L(v, small)}. It has to be between ${L(lo, small)} and ${L(hi, small)}.`, 'ac'); values(); return; }
    }
    const run = isShelving(it || {}) && ['len', 'n', 'secW'].includes(f);
    let size = null;
    if (run) {
      if (recent.id !== it.id) recent = { id: it.id, f: [] };
      size = solveRun(it, f, v, isBend(it) ? 'n' : recent.f.find(x => x !== f) || [kept(st, it)].find(x => x !== f));
      if (size.n > COUNT.n || size.secW < LIM.secW[0] || size.secW > LIM.secW[1]) { toast(`That gives ${size.n} ${KINDS[it.kind].unit.toLowerCase()}${size.n > 1 ? 's' : ''} of ${L(size.secW)}. Check the length and the number of ${KINDS[it.kind].unit.toLowerCase()}s.`, 'ac'); values(); return; }
      recent.f = [f, ...recent.f.filter(x => x !== f)].slice(0, 2);
    }
    base.hist.push();
    if (f === 'W') plan.w = v;
    else if (f === 'D') plan.d = v;
    else if (f === 'no') renumber(plan, it, v);
    else if (f === 'x' || f === 'y') it[f] += v - bounds(it)[f];
    else if (run) Object.assign(it, size);
    else if (f === 'dryN') it.shelves = v + 1;
    else { if (f === 'shelfH' && hasDry(it)) it.dryH = dryGap(it); it[f] = v; } // the freezer's height leaves the dry shelves as they are
    if (f === 'W' || f === 'D') confirm(plan, f); else if (it && NAMES[f]) confirm(it, f);
    if (it) { const b = bounds(it); if (b.w <= plan.w && b.h <= plan.d) clampItem(plan, it); }
    draw(); values(); if (it) showNow();
  }

  // ---------- actions ----------
  function turn() { base.hist.push(); turnItem(plan, item()); draw(); panel(); }
  function put(it) { plan.items.push(it); sel = it.id; draw(); panel(); revealItem(); }
  function toKind(k) {
    base.hist.push();
    const it = setKind(plan, item(), k);
    kindOpen = false; draw(); panel();
    toast(`Now ${titleOf(plan, it)}, on the same spot${isShelving(it) ? `, ${it.n} ${KINDS[it.kind].unit.toLowerCase()}${it.n > 1 ? 's' : ''}` : ''}. Undo brings it back.`);
  }
  function duplicate(it = item()) {
    base.hist.push();
    const c = { ...clone(it), id: newId(plan), ...(isShelving(it) ? { from: null } : {}) };
    delete c.had; delete c.off; delete c.pics; if (isShelving(c)) c.name = '';
    placeNext(plan, c, it); put(c);
    toast(isShelving(c) ? `${titleOf(plan, c)} added with empty shelves` : `${titleOf(plan, c)} copied. Drag it where it goes.`);
  }
  function removeLine() { base.hist.push(); plan.draws = plan.draws.filter(o => o.id !== dsel); if (!plan.draws.length) delete plan.draws; dsel = null; draw(); panel(); toast('Removed. Undo brings it back.'); }
  function remove() { base.hist.push(); plan.items = plan.items.filter(i => i.id !== sel); sel = null; draw(); panel(); toast('Removed. Undo brings it back.'); }
  $$('[data-add]', node).forEach(b => b.addEventListener('click', () => {
    setDrawing(null); shaping = null; dsel = null; hidePrev();
    base.hist.push();
    const it = addItem(plan, b.dataset.add);
    if (!isBend(it)) placeFree(plan, it);
    else if (joinBend(plan, it, item())) toast('Added between the two shelves. Drag it or type its sizes to change it.');
    else { placeFree(plan, it); toast('Drag it to its corner, then press Fit between the two shelves'); }
    put(it);
  }));
  // The mouse (or Tab) on a name under Add or Kind: a card with the empty shelves you get. Not on what already stands on the layout.
  function showPrev(b, x) {
    const card = prev.parentNode, c = card.getBoundingClientRect(), at = b.getBoundingClientRect(), top = b.closest('.lay-add');
    prev.innerHTML = `<b>${esc(x.title)}</b>${x.html}`;
    const y = top ? at.bottom - c.top + 8 : 8, r = $('.lay-real', prev), d = r.firstChild, w = d.offsetWidth, h = d.offsetHeight, k = Math.min(1, 320 / w, 170 / h);
    d.style.transform = `scale(${k})`; r.style.width = w * k + 'px'; r.style.height = h * k + 'px';
    const right = card.clientWidth - prev.offsetWidth - 12;
    prev.style.left = (top ? Math.max(8, Math.min(at.left - c.left, right)) : right) + 'px';
    prev.style.top = (top ? y : Math.max(8, Math.min(at.top - c.top - 40, card.clientHeight - prev.offsetHeight - 12))) + 'px';
    prev.classList.add('on');
  }
  function kindCard(k) {
    const html = emptyShelves(addItem(plan, k));
    return html && { title: ADD.find(a => a[0] === k)[1], html }; // none for a checkout, the entrance, an area
  }
  function previews(b, k) {
    const show = () => { const x = b.isConnected && kindCard(k); if (x) showPrev(b, x); };
    b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { clearTimeout(prevT); prevT = setTimeout(show, 120); } });
    b.addEventListener('pointerleave', hidePrev);
    b.addEventListener('pointerdown', hidePrev);
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) show(); });
    b.addEventListener('blur', hidePrev);
    b.addEventListener('keydown', e => { if (e.key === 'Escape') hidePrev(); });
  }
  $$('[data-add]', node).forEach(b => previews(b, b.dataset.add));
  $('[data-undo]', node).addEventListener('click', () => base.hist.undo());
  $('[data-copy]', node).addEventListener('click', async () => {
    const t = planText(st.name, plan, unit, spot, it => { const g = guesses(st, it); return g.length ? `. GUESS, not measured: ${g.map(f => NAMES[f]).join(', ')}` : ''; });
    try { await navigator.clipboard.writeText(t); toast('Copied. Paste it in a message.'); }
    catch (e) { dialog(`<h2>All measurements and notes</h2><textarea class="field" readonly style="margin-top:12px;min-height:300px">${esc(t)}</textarea>`, d => $('textarea', d).select()); }
  });
  $('[data-save]', node).addEventListener('click', () => base.save());

  // ---------- open a layout: from a file, or from a link ----------
  function open(next) { entranceDown(next); base.hist.push(); plan = next; sel = null; dsel = null; shaping = null; openNote = null; drawNotes(); draw(); panel(); }
  const file = $('[data-open]', node);
  file.addEventListener('change', async () => {
    try { open(readPlan(await file.files[0].text(), st)); toast('Layout opened. Undo brings the old one back.'); }
    catch (e) { toast('That file is not a store layout', 'ac'); }
    file.value = '';
  });
  // The link holds the whole layout, or the name of a locked one on this site and its key: name.key
  async function linkText(code) {
    const [name, key] = code.split('.');
    if (!key) return unpackPlan(code);
    const r = await fetch(`layouts/${encodeURIComponent(name)}.txt`, { cache: 'no-cache' });
    if (!r.ok) throw new Error('no such layout');
    return unlockPlan(await r.text(), key);
  }
  async function openLink(code) {
    let next;
    try { next = readPlan(await linkText(code), st); }
    catch (e) { toast('That link does not hold a store layout', 'ac'); return; }
    if (!node.isConnected) return;
    const use = () => { open(next); base.save(true); if (st.photos) usePics(st.photos); /* the photos go by fixture, so match them again */ toast('The new draft is in. Move things around, then press Save draft.'); };
    if (!st.planDraft && !st.plan) { use(); return; }
    dialog(`<h2>Replace the layout you have now?</h2><div class="mut" style="margin:6px 0 10px">${esc(st.name)} already has ${st.planDraft ? 'a saved draft' : 'a final layout'}. ${st.planDraft ? 'The layout from the link would take its place.' : 'The layout from the link would open as a new draft. The store map stays as it is.'}</div>
      <div class="foot"><span></span><span class="row"><button class="pill flat" data-x>Keep mine</button><button class="pill ac" data-ok>${icon('check')} Use the new one</button></span></div>`, (d, close) => {
      $('[data-x]', d).addEventListener('click', close);
      $('[data-ok]', d).addEventListener('click', () => { close(); use(); });
    });
  }

  // ---------- store photos: a strip under the map, open only when asked for ----------
  const picBtn = $('[data-pics]', node);
  async function usePics(code, link) {
    let list;
    try { list = await loadPics(code); }
    catch (e) { toast(link ? 'That link does not hold store photos' : 'The store photos could not be loaded', 'ac'); return; }
    if (!node.isConnected) return;
    if (link && st.photos !== code) { st.photos = code; persist(); }
    if (pics) pics.destroy();
    pics = picsStrip($('.lay-pics', node), code, list, () => plan, () => { picBtn.classList.toggle('on', pics.open); $$('.lay-n,.lay-pin', layer).forEach(d => d.classList.toggle('hl', pics.isFor(d.pos))); });
    picBtn.hidden = false;
    if (!writing) drawNotes();
    if (link) pics.show(0);
    try { const got = await loadItemPics(code, plan); if (!node.isConnected) { got.destroy(); return; } if (itemPics) itemPics.destroy(); itemPics = got; if (item()) showPics(); else if (!shaping && !dsel) panel(); }
    catch (e) { /* a set from before photos were linked to fixtures */ }
  }
  picBtn.addEventListener('click', () => { if (pics.open) pics.hide(); else pics.show(0); });

  $('[data-final]', node).addEventListener('click', () => {
    const c = changes(st, plan, id => (P[id] ? P[id].w : 10)), pr = problems(plan), bad = new Set([...pr.overlap, ...pr.outside]).size;
    const row = (l, [a, b]) => `<div class="kv"><span class="mut">${l}</span><b>${a === b ? b : `${a} → ${b}`}</b></div>`;
    const cold = [st.plan, plan].map(q => (q ? q.items : []).filter(i => i.kind === 'coldcap').length);
    const warn = [
      c.removed && `${c.removed} product${c.removed > 1 ? 's' : ''} will come off, because the shelves they are on are gone in this layout.`,
      c.over && `${c.over} shel${c.over > 1 ? 'ves' : 'f'} will be too full at the new width. What doesn't fit comes off when you open it. On an endcap it stays, with a red line under the shelf.`,
      bad && `${bad} fixture${bad > 1 ? 's' : ''} overlap or stand outside the walls.`,
    ].filter(Boolean);
    dialog(`<h2>Make this the final layout?</h2><div class="mut" style="margin:6px 0 10px">It goes on the ${esc(st.name)} map, and its planograms take these sizes. You can still edit the layout later.</div>
      ${row('Aisles', c.aisles)}${row('Cooler doors', c.doors)}${row('Multideck bays', c.bays)}${cold[0] || cold[1] ? row('Cooler endcaps', cold) : ''}
      ${warn.length ? `<div class="lay-final-warn">${warn.map(w => `<div>${w}</div>`).join('')}</div>` : ''}
      <div class="foot"><span></span><span class="row"><button class="pill flat" data-x>Keep editing</button><button class="pill ac" data-ok>${icon('check')} Make final</button></span></div>`, (d, close) => {
      $('[data-x]', d).addEventListener('click', close);
      $('[data-ok]', d).addEventListener('click', async e => {
        const btn = e.currentTarget; btn.disabled = true;
        // keep a copy of the store as it is now, in case products come off by mistake
        try { await saveArchive(`archive:layout:${st.id}:${Date.now()}`, { kind: 'layout', store: st.id, name: st.name }, clone(st)); }
        catch (err) { btn.disabled = false; toast('Could not save a copy of the current layout, so nothing was changed. Check your internet and press Make final again. ' + err.message, 'ac'); return; }
        applyPlan(st, plan);
        saveBase(true);
        close(); toast(`${st.name} layout is final ✓`);
        nav(`#/store/${st.id}`, { force: true });
      });
    });
  });

  let clip = null; // the fixture copied with the keyboard
  base.key = e => {
    if (document.querySelector('.ov') || (e.target.closest && e.target.closest('input:not([type=checkbox]),textarea') && !((e.metaKey || e.ctrlKey) && /^[-+=_0]$/.test(e.key)))) return;
    const ctrl = e.metaKey || e.ctrlKey, it = item(), key = e.key;
    if (ctrl && ['+', '=', '-', '_', '0'].includes(key)) { e.preventDefault(); if (key === '0') toFit(); else zoomBy(key === '-' || key === '_' ? 1 / 1.4 : 1.4); return; }
    if (ctrl && key.toLowerCase() === 'z') { e.preventDefault(); base.hist.undo(); }
    else if (ctrl && key.toLowerCase() === 's') { e.preventDefault(); base.save(); }
    else if (ctrl && it && key.toLowerCase() === 'c' && !String(getSelection())) { e.preventDefault(); clip = it.id; toast(`${titleOf(plan, it)} copied. Paste to add it.`); }
    else if (ctrl && key.toLowerCase() === 'v' && plan.items.some(i => i.id === clip)) { e.preventDefault(); duplicate(plan.items.find(i => i.id === clip)); }
    else if (it && !shaping && !ctrl && !e.altKey && !e.repeat && key.toLowerCase() === 'r') { e.preventDefault(); turn(); }
    else if (it && !shaping && (key === 'Delete' || key === 'Backspace')) { e.preventDefault(); remove(); }
    else if (key === 'Escape' && drawing) setDrawing(null);
    else if (key === 'Escape' && shaping) shapeOff();
    else if (key === 'Escape' && openNote != null) closeNote();
    else if (key === 'Escape' && dsel) { dsel = null; draw(); panel(); }
    else if (dsel && (key === 'Delete' || key === 'Backspace')) { e.preventDefault(); removeLine(); }
    else if (placing && key === 'Escape') setPlacing(false);
    else if (it && key === 'Escape') { sel = null; draw(); panel(); }
    else if (it && /^Arrow/.test(key)) {
      e.preventDefault();
      const by = unit === 'cm' ? (e.shiftKey ? 25 : 1) : (e.shiftKey ? 30.48 : 2.54);
      if (!e.repeat) base.hist.push();
      it[/Left|Right/.test(key) ? 'x' : 'y'] += /Left|Up/.test(key) ? -by : by;
      clampItem(plan, it); draw(); values(); revealItem();
    }
  };
  addEventListener('keydown', base.key);
  const ro = new ResizeObserver(draw); ro.observe(box);
  const leave0 = base.leave;
  base.leave = () => { zoomer.stop(); gliding = 0; removeEventListener('wheel', onWheel); if (writing) writing.finish(); ro.disconnect(); if (pics) pics.destroy(); if (itemPics) itemPics.destroy(); leave0(); };
  drawNotes(); panel();
  if (route.photos || st.photos) usePics(route.photos || st.photos, !!route.photos);
  else if (SETS[st.id]) ownCode(SETS[st.id]).then(code => { if (code && node.isConnected && !st.photos) { st.photos = code; persist(); usePics(code); } });
  if (route.open) setTimeout(() => openLink(route.open));
  return base;
}
