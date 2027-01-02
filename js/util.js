import { icon } from './icons.js';
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const MOVE = 'cubic-bezier(.32,.72,0,1)', OUT = 'cubic-bezier(.23,1,.32,1)'; // MOVE: something travels across the screen, off at once. OUT: something comes or goes, quick at the start
// A date as 2027-01-04 on this computer's clock (toISOString is already tomorrow in the evening here).
export const localDay = (d = new Date()) => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
export const clone = o => JSON.parse(JSON.stringify(o));

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

// After the browser has drawn what is on the page now: a big new screen takes a moment, and that must not eat the start of a movement.
export const drawn = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 100 }) : r()))));

export function animate(node, frames, ms, opts = {}) {
  if (reduced() || !node.animate) return Promise.resolve();
  node.style.willChange = 'transform, opacity';
  const a = node.animate(frames, { duration: ms, easing: OUT, fill: 'both', ...opts });
  a.pause(); drawn().then(() => { if (a.playState === 'paused') a.play(); });
  return a.finished.then(() => { node.style.willChange = ''; }).catch(() => {});
}

// Zooming that flows: wheel steps and button presses add up, and every drawn frame takes a share of what is left,
// picking up speed first and slowing down at the end (80 and 20 ms: as fast as it goes without overshooting).
// step(f, cx, cy, last) zooms by the factor f around a point. It returns a number to change what is left: 0 stops, as at the largest zoom.
export function flowZoom(step) {
  let left = 0, v = 0, x = null, y = null, frame = 0, was = 0; // left: as a logarithm, so in and out feel the same. v: speed per ms
  const go = now => {
    const dt = Math.min(50, was ? now - was : 16);
    v += (left / 80 - v) * (1 - Math.exp(-dt / 20)); was = now;
    const d = Math.abs(left) < .004 || v * dt / left > 1 ? left : v * dt;
    left -= d;
    const more = step(Math.exp(d), x, y, !left);
    if (more != null) left = more;
    if (!left) v = 0;
    frame = left ? requestAnimationFrame(go) : 0;
  };
  return {
    by(f, cx = null, cy = null) { left += Math.log(f); x = cx; y = cy; if (reduced()) { step(Math.exp(left), x, y, true); left = 0; } else if (!frame) { was = 0; frame = requestAnimationFrame(go); } },
    stop() { cancelAnimationFrame(frame); left = v = frame = 0; },
  };
}
// How much one wheel event zooms. A trackpad pinch sends many small steps, a mouse wheel a few big ones: small steps count for more.
export const wheelZoom = e => { const d = e.deltaMode === 1 ? e.deltaY * 20 : e.deltaY; return Math.exp(-Math.sign(d) * Math.min(Math.abs(d) * .01, .06 + Math.abs(d) * .002)); };

// Take something off the page with its short way out (css: .out). It can't be clicked meanwhile.
export function sendOff(node, cls = 'out') { node.classList.add(cls); node.inert = true; setTimeout(() => node.remove(), reduced() ? 0 : 200); }

// The small bar above a selected product. A click on its own buttons draws it again: then it stays exactly where it was,
// so the button is still under the mouse, however much wider the product got.
let held = null;
export function showBar(bar, node, gap) {
  document.body.appendChild(bar);
  if (held) Object.assign(bar.style, held, { animation: 'none' });
  else {
    const r = node.getBoundingClientRect(), w = bar.offsetWidth;
    bar.style.left = Math.max(72, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    bar.style.top = Math.max(8, r.top - bar.offsetHeight - gap) + 'px';
  }
  bar.addEventListener('pointerdown', e => e.stopPropagation());
  bar.addEventListener('click', () => { held = { left: bar.style.left, top: bar.style.top }; }, true);
  bar.addEventListener('click', () => { held = null; });
}

let toastT;
const kept = new Map(); // where a list was scrolled to, until the site is closed
// Bring a list back to the spot it was at, also after another page. Set before the first paint, so nothing jumps.
export function keepScroll(box, key) {
  requestAnimationFrame(() => { if (kept.get(key)) box.scrollTop = kept.get(key); });
  box.addEventListener('scroll', () => kept.set(key, box.scrollTop), { passive: true });
}

// An Undo button says why it is grey.
export function setUndo(btn, n) { btn.disabled = !n; btn.title = n ? 'Undo (Ctrl or Cmd + Z)' : 'Nothing to undo yet'; }

export function toast(text, kind = 'dk') {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = el(`<div class="toast pill ${kind}" role="status">${esc(text)}</div>`);
  document.body.appendChild(t);
  clearTimeout(toastT);
  toastT = setTimeout(() => sendOff(t), 2600);
}

// Pointer-based drag: works with mouse, pen and touch.
// opts: { threshold, onStart(e), onMove(e, dx, dy), onEnd(e, dx, dy, moved), onClick(e) }
export function drag(node, opts) {
  node.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    if (opts.filter && !opts.filter(e)) return;
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX, y0 = e.clientY, th = opts.threshold ?? 4;
    let started = false;
    const move = ev => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (!started && Math.hypot(dx, dy) < th) return;
      if (!started) { started = true; opts.onStart && opts.onStart(e); }
      opts.onMove && opts.onMove(ev, dx, dy);
    };
    const up = ev => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      if (started) opts.onEnd && opts.onEnd(ev, ev.clientX - x0, ev.clientY - y0, true);
      else opts.onClick && opts.onClick(ev);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  });
}

// Floating ghost that follows the pointer while dragging a product.
export function makeGhost(src, color, label) {
  const g = el(`<div class="ghost">${src ? `<img src="${src}" alt="">` : `<div style="width:72px;height:84px;border-radius:6px;background:${esc(color)}"></div>`}<div class="plus">${esc(label || '+1')}</div></div>`);
  const tip = el(`<div class="ghost-tip pill ac" style="display:none"></div>`);
  document.body.append(g, tip);
  return {
    move(x, y) { g.style.left = (x - 44) + 'px'; g.style.top = (y - 60) + 'px'; tip.style.left = (x - 40) + 'px'; tip.style.top = (y + 52) + 'px'; },
    tip(text) { if (text) { tip.textContent = text; tip.style.display = ''; } else tip.style.display = 'none'; },
    remove() { g.remove(); tip.remove(); },
  };
}

export function dialog(html, onMount) {
  const ov = el(`<div class="ov"><div class="dlg card" role="dialog" aria-modal="true" tabindex="-1"><button class="dlg-x" aria-label="Close" title="Close">${icon('x')}</button>${html}</div></div>`);
  document.body.appendChild(ov);
  const from = document.activeElement, app = $('#app');
  app.inert = true; // the keyboard stays in the dialog
  const close = () => { if (!ov.classList.contains('ov')) return; ov.classList.remove('ov'); sendOff(ov, 'ov-out'); removeEventListener('keydown', key); if (!$('.ov')) { app.inert = false; from && from.isConnected && from.focus({ preventScroll: true }); } };
  const key = e => { if (e.key === 'Escape') close(); };
  addEventListener('keydown', key);
  ov.addEventListener('pointerdown', e => { if (e.target === ov) close(); });
  $('.dlg-x', ov).addEventListener('click', close);
  onMount && onMount(ov.firstElementChild, close);
  if (ov.isConnected && !ov.contains(document.activeElement)) ov.firstElementChild.focus();
  return close;
}

// Simple undo stack for one editor.
export function history(get, set, onChange) {
  const stack = [];
  return {
    push() { stack.push(JSON.stringify(get())); if (stack.length > 80) stack.shift(); onChange && onChange(); },
    undo() { if (!stack.length) return false; set(JSON.parse(stack.pop())); onChange && onChange(); return true; },
    get size() { return stack.length; },
  };
}

// Search text: capitals, accents, apostrophes, hyphens and & don't matter ("lays" finds Lay's, "cocacola" finds Coca-Cola).
export const plain = s => String(s).normalize('NFD').replace(/[\u0300-\u036f'’‘`&-]/g, '').toLowerCase();
export const wordsOf = q => plain(q).split(/\s+/).filter(Boolean);

// Units sold a month, one bar each. months: ['Dec', 'Jan', …].
export function bars(u, months) {
  const top = Math.max(...u, 1);
  return `<div class="ad-bars" role="img" aria-label="${u.map((v, i) => `${months[i]} ${v}`).join(', ')}">${u.map((v, i) => `<span data-tip="${months[i]}: ${v.toLocaleString()} sold"><i style="height:${v ? Math.max(6, v / top * 100) : 0}%"></i></span>`).join('')}</div>`;
}
