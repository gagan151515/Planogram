import { icon } from './icons.js';
import { $, $$, el, esc } from './util.js';

// The floating menu on the left of every page: icons, and with the mouse over it (or the arrow, by touch and keyboard) the names and the count of due ideas.
// [address, icon, name, page names of js/app.js]
export const LINKS = [
  ['#/', 'store', 'Home page', ['home']],
  ['#/plans', 'layout-grid', 'Planogram', ['plans', 'map', 'layout', 'aisle', 'end', 'island', 'cooler', 'multideck', 'sales', 'copy', 'older']],
  ['#/endcap', 'badge-percent', 'Endcaps', ['endcap', 'history']],
  ['#/prices', 'apple-tag', 'Produce Live Price', ['prices']],
  ['#/items', 'shopping-basket', 'Products', ['items', 'fix', 'advice', 'top']],
  ['#/reports', 'trending-up', 'Sales reports', ['reports']],
  ['#/ideas', 'flask-conical', 'Future ideas', ['ideas']],
  ['#/users', 'users', 'Users', ['users']],
];
let rail = null;

// Without an email (local copy) there is nobody to sign out.
export function addRail(nav, { email, signOut }) {
  const row = ([to, ic, name]) => `<a class="rail-r" href="${to}" data-main="${to}" aria-label="${name}"><span class="rail-i">${icon(ic)}</span><span class="rail-n">${name}</span>${to === '#/ideas' ? '<span class="rail-due" hidden></span>' : ''}<span class="rail-tip" aria-hidden="true">${name}</span></a>`;
  rail = el(`<nav class="rail" aria-label="Main menu"><i class="rail-hi"></i>
    <div class="rail-h"><span><img src="img/lfm-logo.png" alt=""></span><b class="rail-n">Langley Farm Market</b><button class="rail-t" aria-expanded="false" aria-label="Open the menu">${icon('chevron-down')}</button></div>
    ${LINKS.map(row).join('')}
    ${email ? `<div class="rail-u"><i title="${esc(email)}">${esc(email[0].toUpperCase())}</i><span class="rail-n">${esc(email)}</span><button title="Sign out" aria-label="Sign out">${icon('log-out')}</button></div>` : ''}</nav>`);
  const toggle = $('.rail-t', rail), hi = $('.rail-hi', rail);
  const mark = (a = $('[aria-current]', rail)) => { hi.hidden = !a; if (a) hi.style.transform = `translateY(${a.getBoundingClientRect().top - rail.getBoundingClientRect().top}px)`; };
  const open = on => { rail.classList.toggle('open', on); toggle.setAttribute('aria-expanded', on); toggle.setAttribute('aria-label', on ? 'Close the menu' : 'Open the menu'); mark(); };
  // A mouse opens it by being there. The short wait keeps it shut when the mouse only passes by, and a drag never opens it.
  let wait;
  const soon = (on, ms) => { clearTimeout(wait); wait = setTimeout(() => open(on), ms); };
  rail.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && !e.buttons) soon(true, 90); });
  rail.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') soon(false, 180); });
  toggle.addEventListener('click', () => open(!rail.classList.contains('open')));
  rail.addEventListener('click', e => {
    const a = e.target.closest('a');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return; // a new tab or window
    e.preventDefault();
    if (e.pointerType !== 'mouse') open(false); // the mouse is still on it
    a.blur();
    nav(a.getAttribute('href'));
  });
  // The highlight follows the mouse and the keyboard.
  const over = e => { if (rail.classList.contains('open')) mark(e.target.closest('.rail-r') || undefined); };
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
