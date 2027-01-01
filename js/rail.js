import { icon } from './icons.js';
import { $$, el } from './util.js';

// The icon strip on the left of every page. Sent endcaps is not here: it opens from the endcap page (History).
export const LINKS = [
  ['#/', 'store', 'Home page', ['home']],
  ['#/plans', 'planogram', 'Planogram', ['plans', 'map', 'layout', 'aisle', 'end', 'island', 'cooler', 'multideck', 'sales', 'copy']],
  ['#/endcap', 'endcaps', 'Endcaps', ['endcap', 'history']],
  ['#/prices', 'apple-tag', 'Produce Live Price', ['prices']],
  ['#/items', 'shopping-bag', 'Products', ['items', 'fix', 'advice', 'top']],
  ['#/reports', 'chart-column', 'Sales reports', ['reports']],
  ['#/ideas', 'flask-conical', 'Future ideas', ['ideas']],
];
let rail = null;

export function addRail(nav) {
  rail = el(`<nav class="rail" aria-label="Main menu"><img src="img/lfm-logo.png" alt="">${LINKS.map(([to, ic, name]) => `<a href="${to}" aria-label="${name}">${icon(ic)}<span class="rail-tip" aria-hidden="true">${name}</span></a>`).join('')}</nav>`);
  $$('a', rail).forEach((a, i) => a.addEventListener('click', e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return; // a new tab or window
    e.preventDefault(); nav(LINKS[i][0]);
  }));
  document.body.prepend(rail);
  document.body.classList.add('railed');
}

// Mark the icon of the page on screen.
export function markRail(page) {
  if (rail) $$('a', rail).forEach((a, i) => { if (LINKS[i][3].includes(page)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
}
