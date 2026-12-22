// GSAP motion (demo). Every effect checks that GSAP loaded and that the person hasn't asked for less motion,
// so the site works the same without it.
const G = () => (window.gsap && !matchMedia('(prefers-reduced-motion: reduce)').matches ? window.gsap : null);

// E1 · products slide to their new spot. Call before a redraw, then call the returned function after it.
export function flipBlocks(root) {
  const g = G(); if (!g) return () => {};
  const before = new Map();
  root.querySelectorAll('.blk[data-pid]').forEach(b => { const k = b.dataset.pid + '@' + b.closest('.bay').dataset.sec; if (!before.has(k)) before.set(k, b.getBoundingClientRect()); });
  return () => {
    root.querySelectorAll('.blk[data-pid]').forEach(b => {
      const k = b.dataset.pid + '@' + b.closest('.bay').dataset.sec, r0 = before.get(k);
      if (!r0) return;
      const r1 = b.getBoundingClientRect();
      const dx = r0.left - r1.left, dy = r0.top - r1.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      g.fromTo(b, { x: dx, y: dy }, { x: 0, y: 0, duration: .38, ease: 'power3.out', clearProps: 'transform' });
    });
  };
}

// E2 · Auto-fill / big changes: products drop onto the shelves one shelf at a time, bottom shelf first.
export function cascade(root) {
  const g = G(); if (!g) return false;
  const shelves = [...root.querySelectorAll('.shf')];
  const rows = new Map();
  shelves.forEach(s => { const i = +s.dataset.loc.split(':')[1]; if (!rows.has(i)) rows.set(i, []); rows.get(i).push(...s.querySelectorAll('.blk')); });
  const order = [...rows.keys()].sort((a, b) => b - a);
  order.forEach((i, n) => {
    const els = rows.get(i); if (!els.length) return;
    els.forEach(e => e.classList.remove('drop-in'));
    g.fromTo(els, { y: -40, opacity: 0, scale: .9 }, { y: 0, opacity: 1, scale: 1, duration: .45, ease: 'back.out(1.7)', delay: n * .12, stagger: { each: .012, from: 'start' }, clearProps: 'transform,opacity' });
  });
  return true;
}

// E3 · pop-ups spring in
export function popIn(ov) {
  const g = G(); if (!g) return;
  g.fromTo(ov, { opacity: 0 }, { opacity: 1, duration: .16, ease: 'none' });
  g.fromTo(ov.firstElementChild, { y: 24, scale: .96, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: .32, ease: 'back.out(1.5)', clearProps: 'transform,opacity' });
}

// E4 · screens come in with their parts arriving in order (store cards, aisle rows, sections)
// E5 · fill numbers count up and fill bars grow
export function screenIn(node, name) {
  const g = G(); if (!g) return;
  const items = name === 'home' ? node.querySelectorAll('.store-card')
    : name === 'map' ? node.querySelectorAll('.alist .arow')
    : node.querySelectorAll('.sec, .tray .ti');
  if (items.length) g.from([...items].slice(0, 40), { y: 18, opacity: 0, duration: .35, ease: 'power2.out', stagger: .035, delay: .08, clearProps: 'transform,opacity' });
  node.querySelectorAll('.alist .bar i').forEach((b, i) => g.from(b, { width: 0, duration: .7, ease: 'power3.out', delay: .2 + i * .04 }));
  countUp(node, name === 'map' ? '.alist .pct' : '.secfills .fillnum, .secpct', .25);
}
export function countUp(node, sel, delay = 0) {
  const g = G(); if (!g) return;
  node.querySelectorAll(sel).forEach(n => {
    const m = /(\d+)%/.exec(n.textContent); if (!m) return;
    const end = +m[1], o = { v: 0 };
    g.to(o, { v: end, duration: .8, delay, ease: 'power2.out', onUpdate: () => { n.textContent = n.textContent.replace(/\d+%/, Math.round(o.v) + '%'); } });
  });
}
