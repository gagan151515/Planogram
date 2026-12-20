// Small motion extras for the Studio preview: magnetic buttons and a nav pill that tightens on scroll.
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const MAG = '.top .pill.dk, .top .pill.ac, .badge, .ec-card .pill, .crumb .logo';

addEventListener('pointermove', e => {
  if (reduced()) return;
  document.querySelectorAll(MAG).forEach(b => {
    const r = b.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const dx = e.clientX - cx, dy = e.clientY - cy, d = Math.hypot(dx, dy), reach = Math.max(r.width, r.height) * .9;
    b.classList.add('mag');
    b.style.translate = d < reach ? `${dx * .22}px ${dy * .28}px` : '';
  });
}, { passive: true });

addEventListener('scroll', e => {
  const s = e.target;
  if (!(s instanceof Element) || !s.classList.contains('screen')) return;
  const top = s.querySelector('.top');
  if (top) top.style.width = s.scrollTop > 40 ? 'min(980px, calc(100% - 48px))' : '';
}, { capture: true, passive: true });
