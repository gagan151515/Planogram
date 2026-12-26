// Zooming that stays smooth: the shelves are only stretched while it goes on, which the graphics card does by itself.
// Laying out and drawing hundreds of products takes too long for every step, so that happens once, sharp, when it stops.
//   view: what scrolls, els(): the parts to stretch, z(): the zoom now, to(z): the nearest zoom allowed,
//   lay(z, cx, cy): lay out at this zoom with the point under the mouse in place. It measures first, then calls clear().
//   edges(): { pad, midX, midY }: the space around the shelves, and which way they sit in the middle when they are small.
import { reduced } from './util.js';

export function liveZoom({ view, els, z, to, lay, edges, step = () => {} }) {
  let live = null; // v: the view, l: where each part was, x, y, w, h: around all of them, z: the zoom then, nx, ny, s: where they are now and how stretched
  const clear = () => { view.classList.remove('zooming', 'step'); els().forEach(el => { el.style.transform = el.style.transformOrigin = ''; }); };
  const end = () => { if (!live) return; const { nz, cx, cy, t } = live; clearTimeout(t); live = null; lay(nz, cx, cy); };
  function zoom(f, cx, cy, wait = 140) {
    if (reduced()) return lay(to(z() * f), cx, cy);
    if (!live) {
      const v = view.getBoundingClientRect(), l = els().map(el => el.getBoundingClientRect()), x = Math.min(...l.map(b => b.left)) - v.left, y = Math.min(...l.map(b => b.top)) - v.top;
      live = { v, l, x, y, w: Math.max(...l.map(b => b.right)) - v.left - x, h: Math.max(...l.map(b => b.bottom)) - v.top - y, z: z(), nx: x, ny: y, s: 1 };
      view.classList.add('zooming');
    }
    const { v, l, x, y, w, h } = live, nz = to(live.z * live.s * f), s = nz / live.z, k = s / live.s, W = view.clientWidth, H = view.clientHeight, { pad = 0, midX, midY } = edges();
    if (cx == null) { cx = v.left + W / 2; cy = v.top + H / 2; }
    const px = cx - v.left, py = cy - v.top;
    const stay = (at, size, room, pd, mid) => size + 2 * pd <= room ? (mid ? (room - size) / 2 : pd) : Math.min(pd, Math.max(room - size - pd, at)); // no further than it can scroll
    Object.assign(live, { s, nz, cx, cy, nx: stay(px - (px - live.nx) * k, w * s, W, pad, midX), ny: stay(py - (py - live.ny) * k, h * s, H, 0, midY) });
    view.classList.toggle('step', wait > 200); // a button: glide there
    els().forEach((el, i) => { el.style.transformOrigin = `${v.left + x - l[i].left}px ${v.top + y - l[i].top}px`; el.style.transform = `translate(${live.nx - x}px,${live.ny - y}px) scale(${s})`; });
    step(nz);
    clearTimeout(live.t); live.t = setTimeout(end, wait);
  }
  return { zoom, end, clear, stop: () => { if (live) clearTimeout(live.t); live = null; } };
}
