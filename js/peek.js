// Big product preview that follows the mouse over a shelf, so a small product can be read
// without zooming. It never covers the product itself and hides while dragging.
import { P } from './data.js';
import { esc } from './util.js';

export function productPeek(root) {
  let card = null, cur = null;
  const hide = () => { if (card) card.remove(); card = null; cur = null; };
  const place = e => {
    if (!card) return;
    const w = card.offsetWidth, h = card.offsetHeight;
    let x = e.clientX + 22, y = e.clientY - h - 18;
    if (x + w > innerWidth - 10) x = e.clientX - w - 22;
    if (y < 10) y = e.clientY + 24;
    card.style.left = x + 'px'; card.style.top = y + 'px';
  };
  const over = e => {
    if (document.querySelector('body > .ghost') || e.buttons) { hide(); return; }
    const b = e.target.closest && e.target.closest('.blk');
    if (!b || !root.contains(b)) { hide(); return; }
    if (b !== cur) {
      hide(); cur = b;
      const p = P[b.dataset.id]; if (!p) return;
      const f = +b.dataset.f || 1, st = +b.dataset.st || 1;
      card = document.createElement('div'); card.className = 'peek';
      card.innerHTML = `<div class="pi">${p.src ? `<img src="${p.src}" alt="">` : `<span style="width:90px;height:120px;border-radius:8px;background:${esc(p.color)}"></span>`}</div>
        <b>${esc(p.name)}</b><div class="mut">${esc(p.brand || '')}</div>
        <div class="row2"><span class="tag">${f} facing${f > 1 ? 's' : ''}</span>${st > 1 ? `<span class="tag">stacked ${st} high</span>` : ''}<span class="tag">${Math.round(p.w)} × ${Math.round(p.h)} cm</span></div>`;
      document.body.appendChild(card);
    }
    place(e);
  };
  root.addEventListener('pointermove', over, { passive: true });
  root.addEventListener('pointerleave', hide);
  root.addEventListener('pointerdown', hide);
  root.addEventListener('scroll', hide, { passive: true });
  return () => { hide(); root.removeEventListener('pointermove', over); root.removeEventListener('pointerleave', hide); root.removeEventListener('pointerdown', hide); };
}
