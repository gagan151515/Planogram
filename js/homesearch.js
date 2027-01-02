// The home page: search an item, a store or a page and go straight to it, over a cut onion with a ring for each section.
import { icon } from './icons.js';
import { state, P, widthOf, goodsReady } from './data.js';
import { loadItems } from './sales.js';
import { remote } from './storage.js';
import { loadPrices } from './pricestore.js';
import { pictureOf, showItems } from './items.js';
import { showReport } from './reports.js';
import { showPrices } from './prices.js';
import { floorMap } from './floormap.js';
import { spotsOf, findPlaced, findItems } from './finder.js';
import { LINKS } from './rail.js';
import { can, canStore } from './access.js';
import { esc, $, $$, el, plain, wordsOf } from './util.js';
import { nav } from './app.js';

const SECTIONS = LINKS.slice(1).filter(l => l[0] !== '#/users'); // without the home page itself, and Users, which is in the menu only
const RINGS = [[770, 78], [660, 78], [550, 78], [440, 74], [330, 63], [220, 48]]; // outside to inside: radius and letter size
let grown = false; // the onion grows once, when the website opens; after that it is simply there
// One ring: a link with its name written around it, as often as it fits
function ring([to, , name], i) {
  const [R, z] = RINGS[i], r = R - 59 - z * .27, n = Math.max(1, Math.floor(2 * Math.PI * r / (z * (name.length * .5 + 1.3))));
  return `<a href="${to}" data-nav="${to}" aria-label="${name}" style="--r:${R};--i:${i}"><svg viewBox="${-R} ${-R} ${2 * R} ${2 * R}" aria-hidden="true"><path id="ring-${i}" d="M0 ${r}A${r} ${r} 0 0 1 0 ${-r}A${r} ${r} 0 0 1 0 ${r}"/>
    ${[34, 52, 70].map(q => `<circle r="${R - q}"/>`).join('')}${Array.from({ length: n }, (_, k) => `<text font-size="${z}" transform="rotate(${k * 360 / n})"><textPath href="#ring-${i}" startOffset="50%">${name}</textPath></text>`).join('')}</svg></a>`;
}
// The pages inside the sections, found by typing. [section address, name, address, what to set before it opens]
const PAGES = [
  ['#/endcap', 'Sent endcaps', '#/history'],
  ['#/prices', 'Summary and trends', '#/prices', () => showPrices({ sum: true })],
  ['#/items', 'Top sellers', '#/items/top'], ['#/items', 'Sales advice', '#/items/advice'], ['#/items', 'Needs fixing', '#/items/fix'],
  ...[['', 'Buying desk'], ['order', 'Order guide'], ['season', 'Season planner'], ['best', 'Best sellers'], ['move', 'Rising and falling'], ['gap', 'Store gaps'], ['slow', 'Slow and stopped'], ['cat', 'Category scorecard']]
    .map(([rep, name]) => ['#/reports', name, '#/reports', () => showReport(rep)]),
];
const short = st => st.name.replace(/^LFM\s+/, '');

export function homeSearch(node) {
  const stores = state().stores, mine = stores.filter(s => canStore(s.id)); // the shelves this person may open
  const onion = el(`<nav class="onion ${grown ? '' : 'new'}" aria-label="Sections">${SECTIONS.map(ring).join('')}<i></i></nav>`);
  grown = true;
  const box = el(`<div class="hs shut"><div class="hs-in"><input type="text" role="combobox" aria-expanded="false" aria-controls="hs-list" placeholder="Search an item, a PLU, a store or a page" aria-label="Search an item, a PLU, a store or a page" autocomplete="off" spellcheck="false"><button class="hs-x" aria-label="Clear the search" hidden>${icon('x')}</button><button class="hs-ok" aria-label="Search" aria-expanded="false" title="Search an item, a PLU, a store or a page">${icon('search')}</button></div><div class="card hs-list" id="hs-list" hidden></div></div>`);
  node.append(box, onion);
  const input = $('input', box), list = $('.hs-list', box), clear = $('.hs-x', box);
  let items = [], weeks = 1, produce = [], hits = [], at = 0;
  let where = null; // the places behind "Show on map", while one item or the shelves are open
  const late = () => { if (input.value && !where) find(); }; // typed before the lists were in
  Promise.all([loadItems(), goodsReady]).then(([d]) => { if (d) { items = d.items; weeks = d.weeks; late(); } }).catch(() => { /* stores and pages are still found */ });
  if (remote && can('prices')) loadPrices().then(d => { produce = d.items; late(); }).catch(() => { /* the rest is still found */ });

  function find() {
    const q = input.value.trim(), words = wordsOf(q);
    const has = t => { const l = plain(t).split(/[\s()]+/); return words.every(w => l.some(x => x.startsWith(w))); };
    where = null; at = 0; clear.hidden = !input.value; list.hidden = !words.length; input.setAttribute('aria-expanded', !!words.length);
    if (!words.length) { hits = []; return; }
    hits = stores.filter(s => has(s.name)).map(s => ({ g: 'Stores', pic: `<span class="hs-map">${floorMap(170, 118, s, { sm: 1 })}</span>`, name: s.name, side: 'Open the store', go: () => nav(`#/store/${s.id}`) }));
    const page = (to, name, side, set) => { const s = SECTIONS.find(x => x[0] === to || x[2] === side); return { g: 'Pages', ic: s[1], name, side, go: () => { if (set) set(); nav(to); } }; };
    SECTIONS.filter(s => has(s[2])).forEach(([to, , name]) => hits.push(page(to, name, 'Section')));
    PAGES.filter(p => has(p[1])).forEach(([sec, name, to, set]) => hits.push(page(to, name, SECTIONS.find(s => s[0] === sec)[2], set)));
    const all = findItems(items, q), few = all.slice(0, Math.max(3, 4 - hits.length));
    few.forEach(r => hits.push({ g: 'Items', pic: `<img src="${esc(pictureOf(r.slice(0, 4)).src)}" alt="">`, name: r[1], sub: `PLU ${r[0]}`, side: r[3] || r[2], go: () => openItem(r) }));
    if (all.length > few.length) hits.push({ g: 'Items', ic: 'list', name: `See all ${all.length.toLocaleString()} in Products`, go: () => { showItems(q); nav('#/items'); } });
    produce.filter(i => words.every(w => plain(`${i.name} ${i.plu}`).includes(w))).slice(0, 3)
      .forEach(i => hits.push({ g: 'Produce prices', ic: 'apple-tag', name: i.name, sub: `PLU ${i.plu}`, side: 'Produce Live Price', go: () => { showPrices({ q: i.plu }); nav('#/prices'); } }));
    if (all.length) hits.push({ g: 'More about it', ic: 'layout-grid', name: `Find “${q}” on the shelves of a store`, side: 'Planogram', go: () => openShelves(q) },
      { g: 'More about it', ic: 'trending-up', name: `How “${q}” is selling`, side: 'Sales reports', go: () => { showReport('best', q); nav('#/reports'); } });
    draw();
  }
  function draw() {
    list.innerHTML = hits.length ? `<div role="listbox" aria-label="Results">${hits.map((h, i) => `${i && hits[i - 1].g === h.g ? '' : `<h3 role="presentation">${h.g}</h3>`}<button class="hs-row" role="option" tabindex="-1" id="hs-${i}" data-i="${i}">${h.pic || `<span class="hs-ic">${icon(h.ic)}</span>`}<span class="hs-nm"><b>${esc(h.name)}</b>${h.sub ? `<small>${esc(h.sub)}</small>` : ''}</span>${h.side ? `<em>${esc(h.side)}</em>` : ''}</button>`).join('')}</div>`
      : `<p class="mut" role="status">Nothing found for “${esc(input.value.trim())}”. Try the PLU, or fewer words.</p>`;
    mark(at);
  }
  function mark(i) {
    at = i;
    $$('.hs-row', list).forEach((r, k) => { r.classList.toggle('on', k === i); r.setAttribute('aria-selected', k === i); });
    input.setAttribute('aria-activedescendant', hits[i] ? `hs-${i}` : '');
  }
  function open(html, places) { where = places; list.innerHTML = html; list.scrollTop = 0; input.setAttribute('aria-activedescendant', ''); }
  const back = `<button class="hs-back">${icon('arrow-left')} Back to the results</button>`, arrow = icon('arrow-right');
  // One item: where it is on the shelves, and what each store sells of it
  function openItem(r) {
    const places = mine.flatMap(s => { const l = spotsOf(s, widthOf).filter(x => P[x.id] && String(P[x.id].plu) === r[0]); return l.length ? [{ s, id: l[0].id, text: l[0].where + (l.length > 1 ? ` and ${l.length - 1} more` : '') }] : []; });
    const sold = r[4].map(v => v / weeks), top = Math.max(...sold), n = v => (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString('en');
    open(`<div class="hs-one"><div class="hs-pic"><img src="${esc(pictureOf(r.slice(0, 4)).src)}" alt=""></div><div>${back}<h2>${esc(r[1])}</h2><div class="mut">PLU ${esc(r[0])}, ${esc(r[3] || r[2])}</div>
      ${places.map((w, i) => `<button class="hs-at" data-w="${i}">${icon('layout-grid')}<span><b>${esc(w.s.name)}</b><small>${esc(w.text)}</small></span><em>Show on map ${arrow}</em></button>`).join('') || '<p class="mut">Not on the shelves of any store plan yet.</p>'}
      <button class="hs-at" data-plu="${esc(r[0])}">${icon('shopping-basket')}<span><b>Products</b><small>Stores, category and size</small></span><em>Open ${arrow}</em></button></div>
      <div class="hs-sold"><h3>Sold a week</h3>${stores.map((s, i) => `<div><span>${esc(short(s))}</span><b>${sold[i] > 0 ? n(sold[i]) : 'not carried'}</b><i><u style="width:${Math.max(0, sold[i] / top * 100)}%"></u></i></div>`).join('')}</div></div>`, places);
  }
  // Every matching item that stands on a shelf, store by store
  function openShelves(q) {
    const by = mine.map(s => ({ s, l: findPlaced(spotsOf(s, widthOf), P, q) })), off = by.filter(x => !x.l.length), places = [];
    open(back + by.filter(x => x.l.length).map(({ s, l }) => `<h3>${esc(s.name)}, ${l.length} ${l.length > 1 ? 'items' : 'item'} on the shelves</h3>${l.map(({ p, spots }) => `<button class="hs-row" data-w="${places.push({ s, id: p.id }) - 1}"><img src="${esc(p.src || '')}" alt=""><span class="hs-nm"><b>${esc(p.name)}</b><small>${esc(spots[0].where)}${spots.length > 1 ? ` and ${spots.length - 1} more` : ''}</small></span><em class="hs-go">Show on map ${arrow}</em></button>`).join('')}`).join('')
      + (off.length ? `<p class="mut">Not on the shelves in ${esc(off.map(x => short(x.s)).join(', '))}.</p>` : ''), places);
  }
  const onMap = i => { if (where[i]) nav(`#/store/${where[i].s.id}`, { find: where[i].id }); };
  const enter = () => (where ? onMap(0) : hits[at] && hits[at].go());
  const reset = () => { input.value = ''; find(); input.focus(); };

  // Closed it is only the icon. It opens on a click, and closes with Esc or a click beside it while nothing is typed.
  const ok = $('.hs-ok', box);
  const shut = v => { box.classList.toggle('shut', v); ok.setAttribute('aria-expanded', !v); ok.setAttribute('aria-label', v ? 'Search' : 'Open the marked result'); if (!v) input.focus(); };
  box.addEventListener('focusout', e => { if (!input.value && !box.contains(e.relatedTarget) && document.hasFocus()) shut(true); });
  input.addEventListener('input', find);
  box.addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (where) { find(); input.focus(); } else if (input.value) reset(); else { shut(true); ok.focus(); } return; }
    if (e.target !== input) return;
    if (e.key === 'Enter') enter();
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && hits.length && !where) { e.preventDefault(); mark((at + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length); $('.on', list).scrollIntoView({ block: 'nearest' }); }
  });
  box.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); }); // keep typing after a click
  list.addEventListener('mousemove', e => { const b = e.target.closest('[data-i]'); if (b && +b.dataset.i !== at) mark(+b.dataset.i); });
  list.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.i) hits[+b.dataset.i].go(); else if (b.dataset.w) onMap(+b.dataset.w); else if (b.dataset.plu) { showItems(b.dataset.plu); nav('#/items'); } else { find(); input.focus(); }
  });
  clear.addEventListener('click', reset);
  ok.addEventListener('click', () => { if (box.classList.contains('shut')) shut(false); else { input.focus(); enter(); } });
}
