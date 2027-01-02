import { icon } from './icons.js';
// Products: every item by PLU, with its category, which stores carry it, and whether the other stores should list it.
// A store carries an item if it sold at least one in the last 2 months (the list only holds items sold somewhere).
// The rows never go in this public repository: see js/sales.js.
import { state, P } from './data.js';
import { loadItems, loadSales } from './sales.js';
import { tiles, mini, countUp, itemPanel } from './dash.js';
import { advisor, YES, MAYBE, NO } from './suggest.js';
import { COOLER, sizeOf, brandsOf, drawPack } from './goods.js';
import { libFor, factsOf, typedSize } from './products.js';
import { esc, $, $$, dialog, sendOff, plain, wordsOf } from './util.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';
import { q as ask } from './planhelp.js';

// Row: see js/suggest.js. Figures are lists in store order (s1…s6).
const PLU = 0, NAME = 1, CAT = 2, SUB = 3, UNITS = 4, TIP = 9;
const HEAD = [[NAME, 'Description'], [PLU, 'PLU'], [CAT, 'Main category'], [SUB, 'Subcategory']];
const EVERYWHERE = 'Carried in all stores';
const SAY = [YES, MAYBE, NO, EVERYWHERE];
const PAGE = 20;
const byText = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare;

// Kept while the site is open, so coming back shows the same list. store: { 2: 'yes' } = carried by the third store, 'no' = not carried.
const view = { q: '', text: {}, pick: {}, store: {}, sort: null, top: 0, tall: [] };
let ready = null; // the sorted list with its suggestions: worked out once, not at every visit

// Open the list on what one store doesn't carry in these categories, best chances first. Used by the shelf screens.
export function showNotCarried(store, cats) { Object.assign(view, { top: 0, tall: [], q: '', text: {}, pick: { [CAT]: new Set(cats) }, store: { [store]: 'no' }, sort: { col: TIP, dir: -1 } }); }

// Open the list on a search, without the filters of last time. Used by the home page.
export function showItems(q) { Object.assign(view, { top: 0, tall: [], q, text: {}, pick: {}, store: {}, sort: null }); }

const carries = (r, i) => r[UNITS][i] > 0;
const picked = v => Object.keys(view.store).filter(i => view.store[i] === v).map(Number);

const cool = r => (COOLER.indexOf(r[CAT]) + 3) % 3; // cooler categories first: dairy 0, non-dairy 1, the rest 2

// The item's photo and size. Without a photo: the pack that is drawn for the planograms.
let brand = () => '';
const drawn = new Map();
export function pictureOf(r) {
  const lib = libFor(r[PLU]), f = factsOf(r[PLU]), on = lib && P[lib.id] || P['u' + r[PLU]], own = typedSize({ id: lib && lib.id, plu: r[PLU] });
  const size = on || lib && lib.w && lib || sizeOf(r[PLU], r[NAME], r[CAT], r[SUB]);
  const photo = lib && lib.photo || f && f.photo;
  if (!photo && !drawn.has(r[PLU])) drawn.set(r[PLU], 'data:image/svg+xml,' + encodeURIComponent(drawPack({ ...sizeOf(r[PLU], r[NAME], r[CAT], r[SUB]), name: r[NAME], brand: brand(r[NAME]) })));
  return { src: photo || drawn.get(r[PLU]), photo: !!photo, by: lib && lib.photo ? null : f && f.by, w: size.w, h: size.h, d: size.d, est: !own && !!size.est, f: lib || own ? null : f, own: !!own };
}
const cm = v => (v ? `${Math.round(v * 10) / 10} cm` : 'Not known yet');
function pictureDialog(r, stores) {
  const p = pictureOf(r);
  const how = p.own ? 'Size typed in by staff' : !p.est ? (p.f && p.f.how === 'r' ? 'Listed size of this pack' : 'Real size') : p.f && p.f.how === 'c' ? 'Usual size of this kind of container. Not measured yet' : 'Worked out from the pack size. Not measured yet';
  dialog(`<div class="pd"><div class="pd-img"><img src="${p.src}" alt="${esc(r[NAME])}">${p.photo ? '' : '<span class="tag">No photo yet, this is a drawing</span>'}</div>
    <div class="pd-txt"><h2>${esc(r[NAME])}</h2><div class="mut">PLU ${esc(r[PLU])} · ${esc(r[CAT])}${r[SUB] ? ' · ' + esc(r[SUB]) : ''}</div>
      <dl>${[['Length (front to back)', p.d], ['Width', p.w], ['Height', p.h]].map(([l, v]) => `<dt>${l}</dt><dd>${cm(v)}</dd>`).join('')}</dl>
      <div class="pd-how${p.est ? ' est' : ''}">${how}${p.f && p.f.source ? `. <a href="${esc(p.f.source[1])}" target="_blank" rel="noopener">${esc(p.f.source[0])}</a>` : ''}</div>
      <div class="pd-st">${stores.length ? `Carried in ${esc(stores.join(', '))}` : 'Not carried in any store'}</div>
      ${p.by ? `<div class="mut pd-by">Photo: <a href="${esc(p.by[1])}" target="_blank" rel="noopener">${esc(p.by[0])}</a></div>` : ''}
    </div></div><div class="foot"><span></span><button class="pill ac" data-x>Close</button></div>`, (d, close) => { d.classList.add('wide-pd'); const x = $('[data-x]', d); x.addEventListener('click', close); x.focus(); });
}
// The pages of Products. The others: js/topsell.js, js/advice.js and js/fixlist.js.
export const itemTabs = on => `<div class="seg-tg" role="group" aria-label="Products">${[['list', '#/items', 'All products'], ['top', '#/items/top', 'Top sellers'], ['advice', '#/items/advice', 'Sales advice'], ['fix', '#/items/fix', 'Needs fixing']].map(([k, to, l]) => `<button data-nav="${to}" class="${k === on ? 'on' : ''}">${l}</button>`).join('')}</div>`;

export function itemsScreen(node) {
  const stores = state().stores, names = stores.map(s => s.name.replace(/^LFM\s+/, ''));
  let rows = [], shown = [], parts = [], menu = null, tips = new Map();
  node.innerHTML = topbar([['Home page', '#/'], ['Products']], '') + `
  <div class="it-top"></div>
  <div class="card items">
    <div class="it-bar">${itemTabs('list')}
      <label class="it-find">${icon('search')}<input id="it-q" type="search" placeholder="Search name or PLU" aria-label="Search name or PLU" value="${esc(view.q)}"></label>
      <button class="pill flat" data-h="yes" aria-haspopup="dialog"></button>
      <button class="pill flat" data-h="no" aria-haspopup="dialog"></button>${ask('pl-items')}
      <div class="it-sum"></div>
    </div>
    <div class="it-chips" role="group" aria-label="Filters and sorting that are on" hidden></div>
    <div class="it-wrap"><table><thead></thead></table><div class="it-none mut">Loading the products…</div></div>
  </div>`;
  bindNav(node, nav);
  const wrap = $('.it-wrap', node), table = $('table', node), none = $('.it-none', node);

  loadItems().then(d => {
    if (!d) { none.textContent = 'The product list is not here yet. It arrives every morning around 6 from your Google script “Products”. If it stays empty, run setupProducts there again.'; return; }
    if (!ready || ready.d !== d) {
      const sortedRows = d.items.slice().sort((a, b) => cool(a) - cool(b) || byText(a[CAT], b[CAT]) || byText(a[SUB], b[SUB]) || byText(a[NAME], b[NAME]));
      brand = brandsOf(d.items.map(r => r[NAME]));
      const advise = advisor(d.items, d.weeks);
      ready = { d, rows: sortedRows, tips: new Map(sortedRows.map(r => [r, stores.map((s, i) => (carries(r, i) ? null : advise(r, i)))])) };
    }
    ({ rows, tips } = ready);
    drawTiles();
    draw(true);
  }).catch(e => { none.textContent = `Could not load the product list. Check your internet, then reload the page. (${e.message})`; });

  // The tiles over the list: each one shows its items in the list, and a second press shows everything again.
  const few = { at: 0, go: {} }; // at: the store with the fewest items
  function drawTiles() {
    const by = stores.map((_, i) => rows.filter(r => carries(r, i)).length), all = rows.filter(r => r[UNITS].every(u => u > 0)).length, yes = stores.map((_, i) => rows.filter(r => tips.get(r)[i]?.say === YES).length);
    const list = rows.filter(r => tips.get(r).some(t => t && t.say === YES)).length, cats = new Map(); few.at = by.indexOf(Math.min(...by));
    rows.forEach(r => cats.set(r[CAT], (cats.get(r[CAT]) || 0) + 1));
    few.go = { yes: { pick: { [TIP]: new Set([YES]) }, sort: { col: TIP, dir: -1 } }, every: { store: Object.fromEntries(stores.map((_, i) => [i, 'yes'])) }, few: { store: { [few.at]: 'no' } }, all: {} };
    $('.it-top', node).innerHTML = tiles([['dark', 'All products', rows.length, 'many', `in ${cats.size} categories`, mini.bars([...cats.values()].sort((a, b) => b - a).slice(0, 7).reverse()), 'all'],
      ['', 'Carried in all stores', all, 'many', `the same item in all ${stores.length}`, mini.ring(all / (rows.length || 1)), 'every'], ['sand', 'Worth listing', list, 'many', 'sell well in other stores', mini.bars(yes), 'yes'],
      ['rose', `Not carried in ${names[few.at]}`, rows.length - by[few.at], 'many', 'it has the fewest items', mini.bars(by), 'few']]);
    countUp($('.it-top', node), 'items');
  }
  const same = (a, b) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => (a[k] instanceof Set ? b[k] && a[k].size === b[k].size && [...a[k]].every(v => b[k].has(v)) : a[k] === b[k]));
  const tileOn = k => k !== 'all' && !view.q && !Object.values(view.text).some(Boolean) && same(few.go[k].pick || {}, view.pick) && same(few.go[k].store || {}, view.store);
  $('.it-top', node).addEventListener('click', e => {
    const b = e.target.closest('[data-go]'); if (!b) return;
    const on = tileOn(b.dataset.go);
    clear('all');
    if (!on) { Object.assign(view, few.go[b.dataset.go]); view.pick = { ...view.pick }; view.store = { ...view.store }; draw(); }
  });

  // One item with its sales. Without the monthly sales: its picture and size.
  async function openItem(plu) {
    const r = rows.find(x => x[PLU] === plu), t = tips.get(r).map((t, i) => t && { ...t, i }).filter(Boolean).sort((a, b) => SAY.indexOf(a.say) - SAY.indexOf(b.say) || b.money - a.money)[0], d = await loadSales().catch(() => null);
    const say = t && t.say !== NO && { do: `${t.say === YES ? YES : 'Maybe list it'} in ${names[t.i]}`, tone: t.say === YES ? 0 : 1, why: t.why };
    if (node.isConnected && !(d && itemPanel(d, plu, names, { stores: stores.map((_, i) => i), n: Math.min(3, Math.floor(d.months.length / 2)), who: 'all stores' }, say))) pictureDialog(r, names.filter((n, i) => carries(r, i)));
  }

  // The suggestions that matter now: for the stores picked in "Not carried by", else for every store without the item.
  const tipsOf = r => { const only = picked('no'); return tips.get(r).map((t, i) => t && (!only.length || only.includes(i)) ? { ...t, i } : null).filter(Boolean); };
  const says = r => { const t = tipsOf(r); return t.length ? [...new Set(t.map(x => x.say))] : [EVERYWHERE]; };
  const vals = (r, c) => (c === TIP ? says(r) : [r[c]]);

  // The rows that pass every filter. `skip` leaves one column's own filter out, to count its choices.
  function filtered(skip) {
    const words = wordsOf(view.q);
    return rows.filter(r => {
      if (words.length) { const t = plain(r.slice(0, 4).join(' ')); if (!words.every(w => t.includes(w))) return false; }
      for (const c of [PLU, NAME]) if (c !== skip && view.text[c] && !plain(r[c]).includes(plain(view.text[c]))) return false;
      for (const i in view.store) if (carries(r, +i) !== (view.store[i] === 'yes')) return false;
      for (const c of [CAT, SUB, TIP]) if (c !== skip && view.pick[c] && !vals(r, c).some(v => view.pick[c].has(v))) return false;
      return true;
    });
  }
  function sorted(list) {
    const s = view.sort; // the rows come in their usual order, and sorting keeps it between equals
    if (!s) return list;
    if (s.col === TIP) {
      const best = new Map(list.map(r => [r, Math.max(-1, ...tipsOf(r).map(t => (2 - SAY.indexOf(t.say)) * 1e6 + t.money))]));
      return list.sort((a, b) => best.get(b) - best.get(a));
    }
    return list.sort((a, b) => s.dir * byText(a[s.col], b[s.col]));
  }

  function head() {
    const th = (key, cls, label, on, sub = '') => `<th class="${cls}"><button data-h="${key}" class="${on ? 'on' : ''}" aria-haspopup="dialog"><span>${esc(label)}${sub}</span>${view.sort && String(view.sort.col) === key ? `<i class="it-dir">${view.sort.dir < 0 ? '↓' : '↑'}</i>` : ''}${icon('list-filter')}</button></th>`;
    $('thead', node).innerHTML = `<tr><th class="pic"><span>Picture</span></th>${HEAD.map(([c, l]) => th(String(c), 'c' + c, l, view.text[c] || view.pick[c])).join('')}${
      names.map((n, i) => th('s' + i, 'st', n, view.store[i], `<small>${shown.filter(r => carries(r, i)).length.toLocaleString()} items</small>`)).join('')}${
      th(String(TIP), 'sug', 'Suggestion', view.pick[TIP], '<small>for stores that don\'t carry it</small>')}</tr>`;
    for (const [v, l] of [['yes', 'Carried by'], ['no', 'Not carried by']]) {
      const b = $(`.it-bar [data-h="${v}"]`, node), on = picked(v);
      b.classList.toggle('on', !!on.length);
      b.innerHTML = `${l}${on.length ? ': ' + esc(on.map(i => names[i]).join(', ')) : ''} ${icon('chevron-down')}`;
    }
  }
  function tipCell(r) {
    const t = tipsOf(r);
    if (!t.length) return `<span class="mut">${EVERYWHERE}</span>`;
    const one = picked('no').length === 1;
    const lines = SAY.map((say, k) => [say, k, t.filter(x => x.say === say)]).filter(l => l[2].length)
      .map(([say, k, l]) => `<div><b class="say${k}">${say}</b>${one ? '' : ' ' + esc(l.map(x => names[x.i]).join(', '))}</div>`).join('');
    // one reason: the store's own, or the one behind the strongest suggestion
    const lead = t.slice().sort((a, b) => SAY.indexOf(a.say) - SAY.indexOf(b.say) || b.money - a.money)[0];
    return `${lines}<small>${esc(one || t.length === 1 ? lead.why : lead.why.replace(/, about .* expected here$/, '').replace(/ here$/, ' there'))}</small>`;
  }
  // Only the rows near the screen are on the page: thousands of them make scrolling lag. The table is cut in parts of PAGE rows,
  // and a part that is far away is one empty row, as tall as it was (or 100 px a row until it has been seen).
  const ROW = 100, NEAR = 1200;
  const gap = i => `<tr aria-hidden="true"><td colspan="${HEAD.length + stores.length + 2}" style="height:${view.tall[i] || Math.min(PAGE, shown.length - i * PAGE) * ROW}px;padding:0;border:0"></td></tr>`;
  function fill() {
    const top = wrap.scrollTop, end = top + wrap.clientHeight + NEAR, add = [];
    let y = 0;
    parts.forEach((p, i) => {
      const h = view.tall[i] || Math.min(PAGE, shown.length - i * PAGE) * ROW, near = y + h > top - NEAR && y < end;
      y += h;
      if (near === p.on) return;
      p.on = near;
      if (near) { p.body.innerHTML = lines(i); add.push(i); } else p.body.innerHTML = gap(i);
    });
    add.map(i => [i, parts[i].body.offsetHeight]).forEach(([i, h]) => { view.tall[i] = h; });
    return add.length;
  }
  function lines(i) {
    return shown.slice(i * PAGE, (i + 1) * PAGE).map(r => `<tr><td class="pic"><button data-pic="${esc(r[PLU])}" title="See the picture" aria-label="Picture of ${esc(r[NAME])}"><img src="${pictureOf(r).src}" alt="" loading="lazy" decoding="async"></button></td><td class="c1"><button data-item="${esc(r[PLU])}">${esc(r[NAME])}</button></td><td class="c0">${esc(r[PLU])}</td><td class="c2">${esc(r[CAT])}</td><td class="c3">${esc(r[SUB])}</td>${
      stores.map((s, i) => (carries(r, i) ? `<td class="st yes" aria-label="Carried">${icon('check')}</td>` : '<td class="st no" aria-label="Not carried">–</td>')).join('')}<td class="sug">${tipCell(r)}</td></tr>`).join('');
  }
  // Every filter that is on: [key, its heading, what it is set to]. The key goes to clear().
  function filtersOn() {
    const some = s => (s.size > 2 ? `${s.size} picked` : [...s].join(', ') || 'nothing ticked'), label = c => (c === TIP ? 'Suggestion' : HEAD.find(h => h[0] === c)[1]);
    return [...(view.q ? [['q', 'Search', view.q]] : []),
      ...[NAME, PLU].filter(c => view.text[c]).map(c => ['c' + c, label(c), view.text[c]]),
      ...[CAT, SUB, TIP].filter(c => view.pick[c]).map(c => ['c' + c, label(c), some(view.pick[c])]),
      ...[['yes', 'Carried by'], ['no', 'Not carried by']].flatMap(([v, l]) => picked(v).map(i => ['s' + i, l, names[i]])),
      ...(view.sort ? [['sort', 'Sorted by', `${label(view.sort.col)}, ${view.sort.col === TIP ? 'best chances first' : (view.sort.col === PLU ? ['low to high', 'high to low'] : ['A to Z', 'Z to A'])[view.sort.dir < 0 ? 1 : 0]}`]] : [])];
  }
  function clear(k) {
    if (k === 'all') Object.assign(view, { q: '', text: {}, pick: {}, store: {}, sort: null });
    else if (k === 'sort') view.sort = null;
    else if (k === 'q') view.q = '';
    else if (k[0] === 's') delete view.store[k.slice(1)];
    else { delete view.text[k.slice(1)]; delete view.pick[k.slice(1)]; }
    $('#it-q', node).value = view.q; closeMenu(); draw();
  }
  // back: the same list as last time, at the spot it was at
  function draw(back) {
    const top = back === true ? view.top : 0;
    if (!top) view.tall = [];
    shown = sorted(filtered());
    parts.forEach(p => p.body.remove());
    parts = Array.from({ length: Math.ceil(shown.length / PAGE) }, (_, i) => { const body = document.createElement('tbody'); body.innerHTML = gap(i); return { body, on: false }; });
    head(); table.append(...parts.map(p => p.body));
    wrap.scrollTop = view.top = top;
    fill();
    none.textContent = shown.length ? '' : 'No items match these filters. Take one off above, or press Clear all.';
    $('.it-sum', node).innerHTML = `<b>${shown.length.toLocaleString()} ${shown.length === 1 ? 'item' : 'items'}</b>`;
    $$('.it-top [data-go]', node).forEach(b => b.setAttribute('aria-pressed', tileOn(b.dataset.go)));
    const on = filtersOn(), chips = $('.it-chips', node);
    chips.hidden = !on.length;
    chips.innerHTML = on.map(([k, label, what]) => `<button class="chip" data-off="${k}" title="Remove" aria-label="Remove ${esc(label)}: ${esc(what)}"><span>${esc(label)}: <b>${esc(what)}</b></span>${icon('x')}</button>`).join('') + `<button class="pill ac sm" data-off="all">${icon('x')} Clear all</button>`;
    placeMenu(on);
  }
  wrap.addEventListener('scroll', () => { view.top = wrap.scrollTop; fill(); }, { passive: true });

  $('#it-q', node).addEventListener('input', e => { view.q = e.target.value.trim(); if (rows.length) draw(); });
  node.addEventListener('click', e => {
    if (!rows.length) return;
    const off = e.target.closest('[data-off]');
    if (off) { clear(off.dataset.off); return; }
    const pic = e.target.closest('[data-pic]');
    if (pic) { closeMenu(); const r = rows.find(x => x[PLU] === pic.dataset.pic); if (r) pictureDialog(r, names.filter((n, i) => carries(r, i))); return; }
    const row = e.target.closest('.it-wrap tbody tr'), item = row && $('[data-item]', row);
    if (item && !String(getSelection())) { closeMenu(); openItem(item.dataset.item); return; } // not while copying a PLU
    const h = e.target.closest('[data-h]');
    if (h) { const same = menu && menu.key === h.dataset.h; closeMenu(); if (!same) openMenu(h); }
  });

  // Under its button, which moves down when the row of filters appears. "Clear this filter" and "Clear sorting" show only when they are on.
  function placeMenu(on) {
    if (!menu) return;
    const { box } = menu, r = $(`[data-h="${menu.key}"]`, node).getBoundingClientRect(), n = node.getBoundingClientRect();
    for (const b of $$('[data-off]', box)) b.hidden = b.dataset.off === 'sort' ? !view.sort || String(view.sort.col) !== menu.key : !on.some(f => f[0] === b.dataset.off);
    const row = $('.it-off', box);
    if (row) row.hidden = $$('[data-off]', row).every(b => b.hidden);
    box.style.top = r.bottom - n.top + 6 + 'px';
    box.style.left = Math.max(12, Math.min(r.left - n.left, n.width - box.offsetWidth - 28)) + 'px';
  }
  function closeMenu() { if (menu) { sendOff(menu.box); menu = null; } }
  function openMenu(btn) {
    const key = btn.dataset.h, st = key[0] === 's' ? +key.slice(1) : null, many = key === 'yes' || key === 'no', col = +key;
    const box = document.createElement('div');
    box.className = 'it-menu card';
    box.setAttribute('role', 'dialog');
    const links = l => `<div class="it-az">${l.map(([a, t]) => `<button class="it-link" ${a}>${t}</button>`).join('')}</div>`;
    if (many) {
      box.innerHTML = `<div class="mut">${key === 'yes' ? 'Items these stores carry' : "Items these stores don't carry"}</div>` + names.map((n, i) => `<label><input type="checkbox" value="${i}"${view.store[i] === key ? ' checked' : ''}> ${esc(n)}</label>`).join('');
    } else if (st != null) {
      const on = view.store[st] || '';
      box.innerHTML = [['', 'All items'], ['yes', 'Carries it'], ['no', "Doesn't carry it"]].map(([v, l]) => `<label><input type="radio" name="it-st" value="${v}"${on === v ? ' checked' : ''}> ${l}</label>`).join('');
    } else if (col === PLU || col === NAME) {
      box.innerHTML = `<input class="field" type="search" placeholder="Contains…" aria-label="Contains" value="${esc(view.text[col] || '')}">` + links(col === PLU ? [['data-sort="1"', 'Sort low to high'], ['data-sort="-1"', 'Sort high to low']] : [['data-sort="1"', 'Sort A to Z'], ['data-sort="-1"', 'Sort Z to A']]);
    } else {
      const n = new Map(), on = view.pick[col];
      filtered(col).forEach(r => vals(r, col).forEach(v => n.set(v, (n.get(v) || 0) + 1)));
      if (on) on.forEach(v => n.has(v) || n.set(v, 0));
      const order = col === TIP ? (a, b) => SAY.indexOf(a[0]) - SAY.indexOf(b[0]) : (a, b) => byText(a[0], b[0]);
      box.innerHTML = links([['data-tick="1"', 'Tick all'], ['data-tick="0"', 'Untick all']])
        + `<div class="it-opts">${[...n].sort(order).map(([v, c]) => `<label><input type="checkbox" value="${esc(v)}"${!on || on.has(v) ? ' checked' : ''}> <span>${esc(v)}</span><em>${c.toLocaleString()}</em></label>`).join('')}</div>`
        + links(col === TIP ? [['data-sort="-1"', 'Best chances first']] : [['data-sort="1"', 'Sort A to Z'], ['data-sort="-1"', 'Sort Z to A']]);
    }
    if (!many) box.insertAdjacentHTML('beforeend', `<div class="it-az it-off"><button class="it-link" data-off="${st != null ? key : 'c' + key}">${icon('x')} Clear this filter</button><button class="it-link" data-off="sort">${icon('x')} Clear sorting</button></div>`);
    node.appendChild(box);
    menu = { key, box };
    placeMenu(filtersOn());
    const first = $('input', box); first && first.focus();
    const ticks = () => {
      const all = $$('.it-opts input', box), on = all.filter(x => x.checked);
      if (on.length === all.length) delete view.pick[col]; else view.pick[col] = new Set(on.map(x => x.value));
      if (col === CAT) delete view.pick[SUB]; // its choices belong to the old categories
      draw();
    };
    box.addEventListener('input', e => {
      const t = e.target;
      if (many) { if (t.checked) view.store[t.value] = key; else delete view.store[t.value]; draw(); }
      else if (st != null) { if (t.value) view.store[st] = t.value; else delete view.store[st]; draw(); }
      else if (t.type === 'search') { const v = t.value.trim(); if (v) view.text[col] = v; else delete view.text[col]; draw(); }
      else ticks();
    });
    box.addEventListener('click', e => {
      const t = e.target.closest('[data-tick]'), s = e.target.closest('[data-sort]');
      if (t) { $$('.it-opts input', box).forEach(x => { x.checked = t.dataset.tick === '1'; }); ticks(); }
      if (s) { view.sort = { col, dir: +s.dataset.sort }; closeMenu(); draw(); }
    });
  }
  const outside = e => { if (menu && !e.target.closest('.it-menu,[data-h]')) closeMenu(); };
  const key = e => { if (e.key === 'Escape' && menu) { const k = menu.key; closeMenu(); const b = $(`[data-h="${k}"]`, node); b && b.focus(); } };
  document.addEventListener('pointerdown', outside);
  document.addEventListener('keydown', key);
  return { leave() { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key); } };
}
