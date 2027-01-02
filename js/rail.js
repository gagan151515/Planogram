import { icon } from './icons.js';
import { $, $$, el, esc } from './util.js';

// The floating menu on the left of every page: icons, and with the arrow the names, the count of due ideas and the pages inside a section.
// [address, icon, name, page names of js/app.js, colour of a section]
export const LINKS = [
  ['#/', 'store', 'Home page', ['home']],
  ['#/plans', 'planogram', 'Planogram', ['plans', 'map', 'layout', 'aisle', 'end', 'island', 'cooler', 'multideck', 'sales', 'copy'], '#8a2a2a'],
  ['#/endcap', 'endcaps', 'Endcaps', ['endcap', 'history'], '#a86a10'],
  ['#/prices', 'apple-tag', 'Produce Live Price', ['prices']],
  ['#/items', 'shopping-bag', 'Products', ['items', 'fix', 'advice', 'top'], '#4f7a46'],
  ['#/reports', 'chart-column', 'Sales reports', ['reports'], '#3f6c8f'],
  ['#/ideas', 'flask-conical', 'Future ideas', ['ideas']],
];
let rail = null;

// pages: [section address, name, address, what to set before it opens]. Without an email (local copy) there is nobody to sign out.
export function addRail(nav, { pages, email, signOut }) {
  const row = ([to, ic, name, , col]) => {
    const subs = pages.filter(p => p[0] === to);
    return `<div class="rail-g"><a class="rail-r${col ? ' rail-s' : ''}" href="${to}" data-main="${to}" aria-label="${name}"${col ? ` style="--c:${col}"` : ''}><span class="rail-i">${icon(ic)}</span><span class="rail-n">${name}</span>${to === '#/ideas' ? '<span class="rail-due" hidden></span>' : ''}${subs.length ? icon('chevron-down') : ''}<span class="rail-tip" aria-hidden="true">${name}</span></a>${subs.length
      ? `<div class="rail-sub"><div><h2>${name}</h2>${subs.map(p => `<a href="${p[2]}" data-sub="${pages.indexOf(p)}">${esc(p[1])}</a>`).join('')}</div></div>` : ''}</div>`;
  };
  rail = el(`<nav class="rail" aria-label="Main menu"><i class="rail-hi"></i>
    <div class="rail-h"><span><img src="img/lfm-logo.png" alt=""></span><b class="rail-n">Langley Farm Market</b><button class="rail-t" aria-expanded="false" aria-label="Open the menu">${icon('chevron-down')}</button></div>
    <a class="rail-r find" href="#/" data-find aria-label="Search"><span class="rail-i">${icon('search')}</span><span class="rail-n">Search</span><span class="rail-tip" aria-hidden="true">Search</span></a>
    <h2>Menu</h2>${LINKS.filter(l => !l[4]).map(row).join('')}<hr><h2>Sections</h2>${LINKS.filter(l => l[4]).map(row).join('')}
    ${email ? `<div class="rail-u"><i title="${esc(email)}">${esc(email[0].toUpperCase())}</i><span class="rail-n">${esc(email)}</span><button title="Sign out" aria-label="Sign out">${icon('log-out')}</button></div>` : ''}</nav>`);
  const toggle = $('.rail-t', rail), hi = $('.rail-hi', rail);
  const mark = (a = $('[aria-current]', rail)) => { hi.hidden = !a; if (a) hi.style.transform = `translateY(${a.getBoundingClientRect().top - rail.getBoundingClientRect().top}px)`; };
  const open = on => { rail.classList.toggle('open', on); toggle.setAttribute('aria-expanded', on); toggle.setAttribute('aria-label', on ? 'Close the menu' : 'Open the menu'); mark(); };
  toggle.addEventListener('click', () => open(!rail.classList.contains('open')));
  rail.addEventListener('click', e => {
    const a = e.target.closest('a');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return; // a new tab or window
    e.preventDefault();
    open(false); a.blur(); // or the side list stays open
    const p = pages[a.dataset.sub];
    if (p && p[3]) p[3]();
    nav(a.getAttribute('href'));
    if ('find' in a.dataset) { const i = $('.screen:last-child .hs input'); i && i.focus(); }
  });
  // The highlight follows the mouse and the keyboard, and the side list stays inside the window.
  const over = e => {
    const g = e.target.closest('.rail-g'), sub = g && $('.rail-sub', g);
    if (!rail.classList.contains('open')) return;
    mark(g ? g.firstElementChild : undefined);
    if (!sub) return;
    const r = g.getBoundingClientRect(), h = sub.offsetHeight;
    sub.style.top = Math.max(8, Math.min(r.top + r.height / 2 - h / 2, innerHeight - h - 8)) - r.top + 'px';
  };
  rail.addEventListener('pointerover', over); rail.addEventListener('focusin', over);
  rail.addEventListener('pointerleave', () => mark());
  addEventListener('resize', () => mark());
  document.addEventListener('pointerdown', e => { if (!rail.contains(e.target)) open(false); });
  rail.addEventListener('keydown', e => { if (e.key === 'Escape' && rail.classList.contains('open')) { open(false); toggle.focus(); } });
  if (email) $('.rail-u button', rail).addEventListener('click', signOut);
  rail.mark = mark;
  document.body.prepend(rail);
  document.body.classList.add('railed');
}

// Mark the page on screen, and how many ideas are due.
export function markRail(page, due) {
  if (!rail) return;
  $$('[data-main]', rail).forEach(a => { if (LINKS.find(l => l[0] === a.dataset.main)[3].includes(page)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const b = $('.rail-due', rail); b.hidden = !due; b.textContent = `${due} due`;
  rail.mark();
}
