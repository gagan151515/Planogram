import { icon } from './icons.js';
// Item list: every product by PLU, with its category and which stores sell it.
// The rows hold sales figures, so they never go in this public repository: see loadItems in js/storage.js.
import { state } from './data.js';
import { loadItems } from './storage.js';
import { esc, $, $$ } from './util.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';

// Row: [plu, name, category, subcategory, units 4 wk, sales 4 wk, units 8 wk, sales 8 wk]; each figure is a list in store order (s1…s6).
const PLU = 0, NAME = 1, CAT = 2, SUB = 3;
const HEAD = [[NAME, 'Description'], [PLU, 'PLU'], [CAT, 'Main category'], [SUB, 'Subcategory']];
const COOLER = ['Chilled Dairy', 'Chilled (Non-Dairy)'];
const PAGE = 150;
const byText = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare;

// Kept while the site is open, so coming back shows the same list.
const view = { weeks: 4, show: 'carry', idle: false, q: '', text: {}, pick: { [CAT]: new Set(COOLER) }, store: {}, sort: null };

const units = r => r[view.weeks === 4 ? 4 : 6];
const sales = r => r[view.weeks === 4 ? 5 : 7];
// How many products sold anywhere in the last 4 weeks (the number on the home page button).
export const sellingCount = rows => rows.filter(r => r[4].some(u => u > 0)).length;
const carries = (r, i) => units(r)[i] > 0;

// The rows that pass every filter. `skip` leaves one column's own filter out, to count its choices.
function filtered(rows, skip) {
  const words = view.q.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter(r => {
    if (!view.idle && !units(r).some(u => u > 0)) return false;
    if (words.length) { const t = r.slice(0, 4).join(' ').toLowerCase(); if (!words.every(w => t.includes(w))) return false; }
    for (const c of [PLU, NAME]) if (c !== skip && view.text[c] && !r[c].toLowerCase().includes(view.text[c].toLowerCase())) return false;
    for (const c of [CAT, SUB]) if (c !== skip && view.pick[c] && !view.pick[c].has(r[c])) return false;
    for (const i in view.store) if (carries(r, i) !== (view.store[i] === 'yes')) return false;
    return true;
  });
}
const cool = r => (COOLER.indexOf(r[CAT]) + 3) % 3; // cooler categories first: dairy 0, non-dairy 1, the rest 2
function sorted(rows) {
  const s = view.sort, tie = (a, b) => cool(a) - cool(b) || byText(a[CAT], b[CAT]) || byText(a[SUB], b[SUB]) || byText(a[NAME], b[NAME]);
  if (!s) return rows.sort(tie);
  if (s.store != null) return rows.sort((a, b) => (view.show === 'sales' ? sales(b)[s.store] - sales(a)[s.store] : units(b)[s.store] - units(a)[s.store]) || tie(a, b));
  return rows.sort((a, b) => s.dir * byText(a[s.col], b[s.col]) || tie(a, b));
}

const day = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const seg = (name, opts, on) => `<span class="seg-tg" data-seg="${name}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(v) === String(on) ? 'on' : ''}" aria-pressed="${String(v) === String(on)}">${l}</button>`).join('')}</span>`;

export function itemsScreen(node) {
  const stores = state().stores;
  let rows = [], shown = [], drawn = 0, info = null, menu = null;
  node.innerHTML = topbar([['Planogram', '#/'], ['Products']], '') + `
  <div class="card items">
    <div class="it-bar">
      <label class="it-find">${icon('search')}<input id="it-q" type="search" placeholder="Search name or PLU" aria-label="Search name or PLU" value="${esc(view.q)}"></label>
      <button class="pill flat" data-all></button>
      <span class="it-sp"></span>
      ${seg('weeks', [[4, 'Last 4 weeks'], [8, 'Last 8 weeks']], view.weeks)}
      ${seg('show', [['carry', 'Carries'], ['units', 'Units'], ['sales', 'Sales $']], view.show)}
    </div>
    <div class="it-sum"></div>
    <div class="it-wrap"><table><thead></thead><tbody></tbody></table><div class="it-none mut">Loading the item list…</div></div>
  </div>`;
  bindNav(node, nav);
  const wrap = $('.it-wrap', node), body = $('tbody', node), none = $('.it-none', node);

  loadItems().then(d => {
    if (!d) { none.textContent = 'The item list has not been loaded yet.'; return; }
    info = d; rows = d.items; draw();
  }).catch(e => { none.textContent = 'Could not load the item list: ' + e.message; });

  const isOn = c => c.store != null ? !!view.store[c.store] : !!(view.text[c.col] || view.pick[c.col]);
  function head() {
    const arrow = c => { const s = view.sort; return s && (c.store != null ? s.store === c.store : s.col === c.col) ? `<i class="it-dir">${c.store != null || s.dir < 0 ? '↓' : '↑'}</i>` : ''; };
    const th = (c, label, sub = '') => `<th class="${c.store != null ? 'st' : 'c' + c.col}"><button data-h="${c.store != null ? 's' + c.store : c.col}" class="${isOn(c) ? 'on' : ''}" aria-haspopup="dialog"><span>${esc(label)}${sub}</span>${arrow(c)}${icon('list-filter')}</button></th>`;
    $('thead', node).innerHTML = `<tr>${HEAD.map(([col, l]) => th({ col }, l)).join('')}${stores.map((s, i) => {
      const total = view.show === 'carry' ? shown.filter(r => carries(r, i)).length : shown.reduce((t, r) => t + (view.show === 'sales' ? sales(r) : units(r))[i], 0);
      return th({ store: i }, s.name.replace(/^LFM\s+/, ''), `<small>${view.show === 'sales' ? '$' : ''}${Math.round(total).toLocaleString()}${view.show === 'carry' ? ' items' : view.show === 'units' ? ' units' : ''}</small>`);
    }).join('')}</tr>`;
  }
  const cell = (r, i) => {
    if (!carries(r, i)) return '<td class="st no" aria-label="Not carried">–</td>';
    const v = view.show === 'carry' ? icon('check') : view.show === 'units' ? units(r)[i].toLocaleString() : '$' + sales(r)[i].toLocaleString();
    return `<td class="st yes"${view.show === 'carry' ? ' aria-label="Carried"' : ''}>${v}</td>`;
  };
  function more() {
    const part = shown.slice(drawn, drawn + PAGE);
    drawn += part.length;
    body.insertAdjacentHTML('beforeend', part.map(r => `<tr><td class="c1">${esc(r[NAME])}</td><td class="c0">${esc(r[PLU])}</td><td class="c2">${esc(r[CAT])}</td><td class="c3">${esc(r[SUB])}</td>${stores.map((s, i) => cell(r, i)).join('')}</tr>`).join(''));
  }
  const coolersOnly = () => view.pick[CAT] && view.pick[CAT].size === 2 && COOLER.every(c => view.pick[CAT].has(c));
  function draw() {
    shown = sorted(filtered(rows));
    drawn = 0; body.innerHTML = ''; wrap.scrollTop = 0;
    head(); more();
    none.textContent = shown.length ? '' : 'No items match these filters.';
    const any = view.q || Object.keys(view.text).length || Object.keys(view.pick).length || Object.keys(view.store).length;
    const b = $('[data-all]', node);
    b.innerHTML = coolersOnly() ? `${icon('list')} Show all categories` : `${icon('snowflake')} Show cooler items`;
    const was = view.idle; view.idle = true; const idle = filtered(rows).length; view.idle = was;
    const quiet = idle - (was ? shown.filter(r => units(r).some(u => u > 0)).length : shown.length);
    $('.it-sum', node).innerHTML = `<b>${shown.length.toLocaleString()} ${shown.length === 1 ? 'item' : 'items'}</b>
      <span class="mut">Sold ${day(view.weeks === 4 ? info.from4 : info.from8)} to ${day(info.to)}. A store carries an item if it sold at least one in that time.</span>
      ${any ? `<button class="it-link" data-clear>${icon('x')} Clear all filters</button>` : ''}
      ${quiet ? `<label class="it-idle"><input type="checkbox"${was ? ' checked' : ''}> Include ${quiet.toLocaleString()} not sold in this time</label>` : ''}`;
  }
  wrap.addEventListener('scroll', () => { closeMenu(); if (drawn < shown.length && wrap.scrollTop + wrap.clientHeight > wrap.scrollHeight - 800) more(); });

  $('#it-q', node).addEventListener('input', e => { view.q = e.target.value.trim(); if (info) draw(); });
  node.addEventListener('click', e => {
    const s = e.target.closest('[data-seg] button');
    if (s) {
      const name = s.parentNode.dataset.seg;
      view[name] = name === 'weeks' ? +s.dataset.v : s.dataset.v;
      $$('button', s.parentNode).forEach(b => { b.classList.toggle('on', b === s); b.setAttribute('aria-pressed', b === s); });
      if (info) draw();
      return;
    }
    if (!info) return;
    if (e.target.closest('[data-clear]')) { Object.assign(view, { q: '', text: {}, pick: {}, store: {} }); $('#it-q', node).value = ''; draw(); return; }
    if (e.target.closest('[data-all]')) { if (coolersOnly()) delete view.pick[CAT]; else view.pick[CAT] = new Set(COOLER); delete view.pick[SUB]; draw(); return; }
    const h = e.target.closest('[data-h]');
    if (h) { const same = menu && menu.key === h.dataset.h; closeMenu(); if (!same) openMenu(h); }
  });
  node.addEventListener('change', e => { if (e.target.closest('.it-idle')) { view.idle = e.target.checked; draw(); } });

  function closeMenu() { if (menu) { menu.box.remove(); menu = null; } }
  function openMenu(btn) {
    const key = btn.dataset.h, st = key[0] === 's' ? +key.slice(1) : null, col = st == null ? +key : null;
    const box = document.createElement('div');
    box.className = 'it-menu card';
    box.setAttribute('role', 'dialog');
    let html;
    if (st != null) {
      const on = view.store[st] || '';
      html = [['', 'All items'], ['yes', 'Carries it'], ['no', "Doesn't carry it"]].map(([v, l]) => `<label><input type="radio" name="it-st" value="${v}"${on === v ? ' checked' : ''}> ${l}</label>`).join('') + '<button class="it-link" data-sort="1">Best sellers first</button>';
    } else {
      const sort = '<div class="it-az"><button class="it-link" data-sort="1">Sort A to Z</button><button class="it-link" data-sort="-1">Sort Z to A</button></div>';
      if (col === PLU || col === NAME) html = `<input class="field" type="search" placeholder="Contains…" aria-label="Contains" value="${esc(view.text[col] || '')}">${sort.replace(/A to Z/, col === PLU ? 'low to high' : 'A to Z').replace(/Z to A/, col === PLU ? 'high to low' : 'Z to A')}`;
      else {
        const n = new Map();
        filtered(rows, col).forEach(r => n.set(r[col], (n.get(r[col]) || 0) + 1));
        const on = view.pick[col];
        if (on) on.forEach(v => n.has(v) || n.set(v, 0));
        html = `<div class="it-az"><button class="it-link" data-tick="1">Tick all</button><button class="it-link" data-tick="0">Untick all</button></div>
          <div class="it-opts">${[...n].sort((a, b) => byText(a[0], b[0])).map(([v, c]) => `<label><input type="checkbox" value="${esc(v)}"${!on || on.has(v) ? ' checked' : ''}> <span>${esc(v)}</span><em>${c}</em></label>`).join('')}</div>${sort}`;
      }
    }
    box.innerHTML = html;
    node.appendChild(box);
    const r = btn.getBoundingClientRect(), n = node.getBoundingClientRect();
    box.style.top = r.bottom - n.top + 6 + 'px';
    box.style.left = Math.max(12, Math.min(r.left - n.left, n.width - box.offsetWidth - 16)) + 'px';
    menu = { key, box };
    const first = $('input', box); first && first.focus();
    const ticks = () => {
      const all = $$('.it-opts input', box), on = all.filter(x => x.checked);
      if (on.length === all.length) delete view.pick[col]; else view.pick[col] = new Set(on.map(x => x.value));
      if (col === CAT) delete view.pick[SUB]; // its choices belong to the old categories
      draw();
    };
    box.addEventListener('input', e => {
      if (st != null) { if (e.target.value) view.store[st] = e.target.value; else delete view.store[st]; draw(); }
      else if (e.target.type === 'search') { const v = e.target.value.trim(); if (v) view.text[col] = v; else delete view.text[col]; draw(); }
      else ticks();
    });
    box.addEventListener('click', e => {
      const t = e.target.closest('[data-tick]'), s = e.target.closest('[data-sort]');
      if (t) { $$('.it-opts input', box).forEach(x => { x.checked = t.dataset.tick === '1'; }); ticks(); }
      if (s) { view.sort = st != null ? { store: st } : { col, dir: +s.dataset.sort }; closeMenu(); draw(); }
    });
  }
  const outside = e => { if (menu && !e.target.closest('.it-menu,[data-h]')) closeMenu(); };
  const key = e => { if (e.key === 'Escape' && menu) { const k = menu.key; closeMenu(); const b = $(`[data-h="${k}"]`, node); b && b.focus(); } };
  document.addEventListener('pointerdown', outside);
  document.addEventListener('keydown', key);
  return { leave() { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key); } };
}
