// A page this person may not open, and a page they may see but not edit.
import { can, canStore, notSetUp, seesSales, EDIT } from './access.js';
import { LINKS } from './rail.js';
import { findStore } from './data.js';
import { icon } from './icons.js';
import { $, esc, toast } from './util.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';

const linkOf = route => LINKS.find(l => l[3].includes(route.name));
const sectionOf = route => (linkOf(route) || ['#/'])[0].slice(2);

// What is missing to open this page, '' when it may be opened
export function denied(route) {
  const sec = sectionOf(route);
  if (!sec || (sec === 'users' && notSetUp())) return ''; // the page says what is missing
  if (!can(sec)) return linkOf(route)[2];
  const st = route.store && findStore(route.store);
  if (st && !canStore(st.id)) return st.name;
  return ['layout', 'copy', 'sales', 'older'].includes(route.name) && !can(sec, EDIT) ? 'editing the planograms' : '';
}
export function deniedScreen(what) {
  return (node, route) => {
    const st = route.store && findStore(route.store);
    node.innerHTML = topbar([['Home page', '#/'], ...(st && can('plans') ? [['Planogram', '#/plans']] : []), ['No access']]) + `
      <div class="na"><div class="card">${icon('lock')}<h1>You don't have access</h1><p>Your login can't open ${esc(what)}. If you need it, ask the owner of this website.</p><button class="pill ac" data-nav="#/">Go to the home page</button></div></div>`;
    bindNav(node, nav);
    return {};
  };
}

// Pages that are for looking: every control that would change something answers with a note. open = what still works,
// shut = what does not. A section with open has everything else shut, so a new button there starts out safe.
const RULES = {
  plans: { shut: '.edit-btn', open: '[data-nav],[data-back],[data-store],[data-aisle],[data-end],[data-island],[data-go],[data-side],[data-part],[data-view],[data-z],[data-zfit],[data-spot],[data-hit],[data-open],[data-prods],[data-mark=kinds],input[type=search]' },
  endcap: { shut: '[data-hide]', open: '[data-nav],[data-back],[data-history],[data-z],[data-zfit],[data-t],[data-id],[data-toec]' },
  prices: { shut: '[data-new],[data-run],[data-plan],[data-add],[data-check],.pr-ours,.pr-w,#pr-start' },
  ideas: { shut: '.ib-add' },
};
const CONTROL = 'button,a,input,select,textarea,label,[contenteditable],.shf,.blk,.tray,.it,.ec-sign,.ec-title,.ec-missing';
export function lookOnly(node, route) {
  const sec = sectionOf(route), rule = RULES[sec];
  if (!rule || can(sec, EDIT)) return;
  const sales = e => e.target.closest('[data-heat],[data-by],[data-zone]') && seesSales();
  const shut = e => !!e.target.closest(rule.shut) || !!rule.open && !!e.target.closest(CONTROL) && !e.target.closest(rule.open) && !sales(e);
  const stop = say => e => {
    if (!shut(e)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (say) toast('You can look at this, but not change it.');
  };
  node.addEventListener('click', stop(true), true);
  ['dblclick', 'change', 'submit'].forEach(n => node.addEventListener(n, stop(), true));
  // no dragging of products. The click after it still says why
  node.addEventListener('pointerdown', e => { if (e.button === 0 && shut(e) && !e.target.closest('.shf:not(:has(.blk:hover))')) e.stopImmediatePropagation(); }, true);
  node.addEventListener('dragstart', e => { e.preventDefault(); e.stopImmediatePropagation(); }, true);
  node.addEventListener('focusin', e => { if (e.target.matches('input,textarea,select') && shut(e)) e.target.blur(); });
  if (!seesSales()) node.addEventListener('contextmenu', e => { if (e.target.closest('.blk,.tray')) { e.preventDefault(); e.stopImmediatePropagation(); } }, true); // the sales card
}
