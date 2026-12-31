// Zoom and moving around for two endcaps side by side: the endcap screen and a sent endcap in History.
// Ctrl + scroll (and trackpad pinch), -/Fit/+ and Ctrl with +, - or 0 zoom; hold and drag moves around. Same as the planograms (js/editors.js).
import { $, $$, flowZoom, wheelZoom } from './util.js';
import { icon } from './icons.js';

const GAP = .3; // gap between the two endcaps, as a share of one endcap's width

export const zoomCtl = () => `<div class="zoom-ctl"><button data-z="-1" aria-label="Zoom out" title="Zoom out (Ctrl + scroll)">${icon('minus')}</button><button data-zfit title="Fit both endcaps on screen">Fit</button><button data-z="1" aria-label="Zoom in" title="Zoom in (Ctrl + scroll)">${icon('plus')}</button></div>`;

// root holds the .ec-stage and the buttons. getEc() = the endcap on it. skip = what a drag does not start on.
// onMove() runs on every zoom and scroll, onTap() on a click that did not move.
export function capZoom(root, getEc, { skip, onMove = () => {}, onTap = () => {} } = {}) {
  const stage = $('.ec-stage', root), world = stage.firstElementChild;
  let spot = null; // the spot on a shelf that stays under the mouse while zooming
  let atFit = true;
  let zoom = 0; // px width of one endcap. Sizes inside an endcap are in cqw (% of its width), so zooming just changes that width.
  // 213 cm of shelves, of which 4 cm each for the steel
  const fitW = () => { const ec = getEc(), n = ec.shelves.length; return Math.max(120, Math.min((stage.clientWidth - 48) / (2 + GAP), (stage.clientHeight - 40 - 98 - n * 12) / ((213 - n * 4) / ec.w))); };
  function apply(u, cx, cy) {
    // keep the point under the mouse (or the middle of the view) in place while zooming
    const sr = stage.getBoundingClientRect();
    if (cx == null) { cx = sr.left + stage.clientWidth / 2; cy = sr.top + stage.clientHeight / 2; }
    // The spot is kept until the mouse or the view moves: scrolling goes by whole pixels, and working it out again on every step adds those up.
    // It is measured on a shelf: the signs, uprights and shelf edges keep their size, so the whole endcap doesn't grow evenly.
    if (!spot || spot.cx !== cx || spot.cy !== cy || !spot.n.isConnected) {
      const away = n => { const r = n.getBoundingClientRect(); return Math.hypot(Math.max(r.left - cx, 0, cx - r.right), Math.max(r.top - cy, 0, cy - r.bottom)); };
      const n = $$('.ec-shelf', world).reduce((a, b) => (away(b) < away(a) ? b : a)), r = n.getBoundingClientRect();
      spot = { n, cx, cy, fx: (cx - r.left) / (r.width || 1), fy: (cy - r.top) / (r.height || 1) };
    }
    zoom = u;
    onMove();
    $$('.ec-unit', world).forEach(n => { n.style.width = u + 'px'; });
    world.style.gap = u * GAP + 'px';
    // the empty sides at Fit stay when zooming in, so an item near the side can stay under the mouse too
    world.style.paddingInline = Math.max(24, Math.floor((stage.clientWidth - fitW() * (2 + GAP)) / 2)) + 'px';
    const r1 = spot.n.getBoundingClientRect();
    stage.scrollLeft += r1.left + spot.fx * r1.width - cx;
    stage.scrollTop += r1.top + spot.fy * r1.height - cy;
    spot.at = [stage.scrollLeft, stage.scrollTop];
    atFit = Math.abs(u - fitW()) < 1;
    $('[data-zfit]', root).textContent = atFit ? 'Fit' : Math.round(u / fitW() * 100) + '%';
  }
  const clampZ = u => Math.max(fitW() * .5, Math.min(fitW() * 10, u));
  const zoomer = flowZoom((f, cx, cy, last) => {
    const u = zoom * f, z = u / fitW();
    apply(clampZ(u), cx, cy);
    if (clampZ(u) !== u) return 0;
    if (last && Math.abs(z - 1) > .001 && Math.abs(z - 1) < .03) return -Math.log(z); // next to Fit: on to Fit
  });
  const fit = () => { zoomer.stop(); apply(fitW()); };
  const toFit = () => { zoomer.stop(); zoomer.by(fitW() / zoom); };
  const refit = () => { if (atFit) fit(); }; // the stage got another size
  const onWheel = e => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault(); // stop the browser zooming the whole page
    const sr = stage.getBoundingClientRect();
    const inside = e.clientX >= sr.left && e.clientX <= sr.right && e.clientY >= sr.top && e.clientY <= sr.bottom;
    zoomer.by(wheelZoom(e), inside ? e.clientX : null, inside ? e.clientY : null);
  };
  const onKey = e => {
    if (!(e.metaKey || e.ctrlKey) || !['=', '+', '-', '_', '0'].includes(e.key)) return;
    e.preventDefault(); // like Google Slides: zoom the endcaps, not the page
    if (e.key === '0') toFit(); else zoomer.by(e.key === '-' || e.key === '_' ? 1 / 1.4 : 1.4);
  };
  addEventListener('wheel', onWheel, { passive: false });
  addEventListener('keydown', onKey);
  addEventListener('resize', refit);
  stage.addEventListener('scroll', () => { if (spot && (spot.at[0] !== stage.scrollLeft || spot.at[1] !== stage.scrollTop)) spot = null; onMove(); }, { passive: true });
  $$('[data-z]', root).forEach(b => b.addEventListener('click', () => zoomer.by(+b.dataset.z > 0 ? 1.4 : 1 / 1.4)));
  $('[data-zfit]', root).addEventListener('click', toFit);
  // hold and drag to move around (also with the middle mouse button)
  stage.addEventListener('pointerdown', e => {
    if ((e.button !== 0 && e.button !== 1) || (skip && e.target.closest(skip))) return;
    if (e.button === 1) e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY, l0 = stage.scrollLeft, t0 = stage.scrollTop;
    let moved = false;
    const mv = ev => { if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) > 4) { moved = true; stage.classList.add('panning'); } stage.scrollLeft = l0 - (ev.clientX - x0); stage.scrollTop = t0 - (ev.clientY - y0); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); stage.classList.remove('panning'); if (!moved) onTap(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
  return { fit, refit, leave() { zoomer.stop(); removeEventListener('wheel', onWheel); removeEventListener('keydown', onKey); removeEventListener('resize', refit); } };
}
