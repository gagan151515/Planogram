// Products → Sales advice: what 12 months of sales say to take out, look into, shrink, grow, never run out of or order for a season.
// The rules are in js/advise.js, the sales in js/sales.js.
import { icon } from './icons.js';
import { state } from './data.js';
import { itemTabs, pictureOf } from './items.js';
import { loadSales, monthName } from './sales.js';
import { adviceOf } from './advise.js';
import { esc, $, $$, plain, wordsOf, bars, sendOff } from './util.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';
import { q as ask } from './planhelp.js';

const PAGE = 60, NOWHERE = 'None in the last 2 months';
const HEAD = [['pic', 'pic', 'Picture'], ['name', '', 'Description'], ['do', '', 'What to do'], ['month', 'ad-m', 'Sold each month'], ['sales', 'ad-n', 'Sales in 12 months'], ['st', '', 'Which stores']];
const SORTS = { name: [[1, 'Sort A to Z'], [-1, 'Sort Z to A']], month: [[-1, 'Most sold first'], [1, 'Least sold first']], sales: [[-1, 'Highest first'], [1, 'Lowest first']] };
const NOTE = { name: 'Category', month: 'Items sold in any of these months', st: 'Items in any of these stores' };
const pct = v => `${Math.round(v * 1000) / 10}%`;
const say = (i, one, when) => ({
  stop: `Sold earlier in the year, nothing in ${when}. They made ${pct(i.stopShare)} of the year's grocery sales.`,
  slow: `Less than ${one ? '2 a month in this store' : '1 a week in all six stores added up'}. Only ${pct(i.slowShare)} of grocery sales, but a lot of shelf.`,
  down: `Sold a week in ${when}, well below the six months before. The rest of the category did not drop like that.`,
  up: `Sold a week in ${when}, well above the six months before. Give them room before they run out.`,
  best: `These ${i.best} of ${i.total.toLocaleString()} grocery items make half of all grocery sales.`,
  season: 'Only sell around the holidays. Order in time, then free the shelf.',
});
const KINDS = [['stop', 'Not sold for 2 months'], ['slow', 'Slow all year'], ['down', 'Going down'], ['up', 'Going up'], ['best', 'Best sellers'], ['season', 'Seasonal']];

export function adviceScreen(node) {
  const names = state().stores.map(s => s.name.replace(/^LFM\s+/, ''));
  let sales = null, months = [], when = '', kind = 'stop', q = '', store = '', show = PAGE, menu = null;
  let pick = {}, text = {}, sort = null; // the filters on the headings. pick: { do: Set of ticked choices }, text: { name, min, max, pic }
  node.innerHTML = topbar([['Home page', '#/'], ['Products', '#/items'], ['Sales advice']], '') + `
  <div class="card items">
    <div class="it-bar">${itemTabs('advice')}
      <label class="it-find">${icon('search')}<input type="search" placeholder="Search name or PLU" aria-label="Search name or PLU"></label>
      <select class="pill flat" data-store aria-label="Store"><option value="">All stores</option>${names.map((n, i) => `<option value="${i}">${esc(n)}</option>`).join('')}</select>
      <button class="pill flat on" data-clear hidden>${icon('x')} Clear filters</button>
    </div>
    <div class="it-bar ad-kinds">${KINDS.map(([k, l]) => `<button class="pill flat" data-kind="${k}">${l} <span></span></button>`).join('')}${ask('pl-advice')}</div>
    <div class="ad-say"></div>
    <div class="it-wrap fix ad"><table><thead><tr>${HEAD.map(([k, cls, l]) => `<th class="${cls}"><button data-h="${k}" aria-haspopup="dialog"><span>${l}</span><i class="it-dir"></i>${icon('list-filter')}${k === 'month' ? '<div></div>' : ''}</button></th>`).join('')}</tr></thead><tbody></tbody></table><div class="it-none mut">Loading the sales…</div><div class="ad-more" hidden><button class="pill flat" data-more>Show ${PAGE} more</button></div></div>
    <div class="mut fix-note"><span data-from></span> You decide, nothing changes by itself.</div>
  </div>`;
  bindNav(node, nav);
  const none = $('.it-none', node);

  const done = {}, adviceFor = () => done[store] = done[store] || adviceOf(sales, store === '' ? null : +store, names); // worked out once for each store
  // What a row holds under a heading with ticks
  const vals = (r, k) => (k === 'name' ? [r.cat] : k === 'do' ? [r.do] : k === 'month' ? months.filter((_, i) => r.u[i] > 0) : r.st.length ? r.st.map(i => names[i]) : [NOWHERE]);
  const isOn = k => !!(pick[k] || (k === 'name' ? text.name : k === 'pic' ? text.pic : k === 'sales' && (text.min || text.max)));
  // The rows that pass the search and every heading. `skip` leaves one heading's ticks out, to count its choices.
  function passing(skip) {
    const words = wordsOf(q + ' ' + (text.name || ''));
    return adviceFor().rows.filter(r => words.every(w => plain(`${r.name} ${r.plu} ${r.cat} ${r.sub}`).includes(w))
      && !(text.min && r.sales < +text.min) && !(text.max && r.sales > +text.max)
      && Object.keys(pick).every(k => k === skip || vals(r, k).some(v => pick[k].has(v)))
      && (!text.pic || pictureOf([r.plu, r.name, r.cat, r.sub]).photo === (text.pic === 'yes')));
  }
  function draw(fresh, more) {
    if (fresh) delete pick.do; // each list has its own advice
    show = more ? show + PAGE : PAGE;
    const from = adviceFor(), hits = passing('do');
    $$('[data-kind]', node).forEach(b => {
      const on = b.dataset.kind === kind;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
      $('span', b).textContent = '· ' + hits.filter(r => r.g === b.dataset.kind).length.toLocaleString();
    });
    $('.ad-m span', node).textContent = `Sold each month, ${store === '' ? 'all stores' : names[store]}`;
    const rows = hits.filter(r => r.g === kind && (!pick.do || pick.do.has(r.do)));
    if (sort) {
      const by = { name: r => r.name.toLowerCase(), month: r => r.u.reduce((a, b) => a + b, 0), sales: r => r.sales }[sort.k];
      rows.sort((a, b) => sort.dir * (sort.k === 'name' ? by(a).localeCompare(by(b)) : by(a) - by(b)));
    }
    $$('[data-h]', node).forEach(b => { b.classList.toggle('on', isOn(b.dataset.h)); $('.it-dir', b).textContent = sort && sort.k === b.dataset.h ? (sort.dir < 0 ? '↓' : '↑') : ''; });
    $('[data-clear]', node).hidden = !sort && !HEAD.some(([k]) => isOn(k));
    $('.ad-say', node).textContent = say(from.info, store !== '', when)[kind];
    $('tbody', node).innerHTML = rows.slice(0, show).map(r => `<tr>
      <td class="pic"><img src="${pictureOf([r.plu, r.name, r.cat, r.sub]).src}" alt="" loading="lazy"></td>
      <td class="c1">${esc(r.name)}<small>${esc(r.plu)} · ${esc(r.cat)}${r.sub ? ' &gt; ' + esc(r.sub) : ''}</small></td>
      <td class="ad-do"><b class="ad-t${r.tone}">${esc(r.do)}</b><small>${esc(r.why)}</small></td>
      <td>${bars(r.u, months)}</td><td class="ad-n">$${r.sales.toLocaleString()}</td>
      <td class="ad-st">${r.st.length === 6 ? 'All 6 stores' : esc(r.st.map(i => names[i]).join(', ')) || NOWHERE}${kind === 'stop' && store === '' && r.st.length ? '<small>sold it before</small>' : ''}</td></tr>`).join('');
    none.textContent = !rows.length ? 'No items match. Try another store, fewer words, or press Clear filters.' : rows.length > show ? `${show} of ${rows.length.toLocaleString()}, ${sort ? 'sorted your way' : 'most important first'}.` : '';
    $('.ad-more', node).hidden = rows.length <= show;
    if (!more) $('.it-wrap', node).scrollTop = 0;
  }
  $$('[data-kind]', node).forEach(b => b.addEventListener('click', () => { if (sales) { kind = b.dataset.kind; draw(true); } }));
  $('[data-more]', node).addEventListener('click', () => draw(false, true));
  $('input', node).addEventListener('input', e => { q = e.target.value; if (sales) draw(); });
  $('[data-store]', node).addEventListener('change', e => { store = e.target.value; if (sales) draw(true); });
  $('[data-clear]', node).addEventListener('click', () => { pick = {}; text = {}; sort = null; draw(); });
  $$('[data-h]', node).forEach(b => b.addEventListener('click', () => { const same = menu && menu.key === b.dataset.h; closeMenu(); if (sales && !same) openMenu(b); }));

  function closeMenu() { if (menu) { sendOff(menu.box); menu = null; } }
  function openMenu(btn) {
    const k = btn.dataset.h, box = document.createElement('div'), on = pick[k];
    const links = l => `<div class="it-az">${l.map(([a, t]) => `<button class="it-link" ${a}>${t}</button>`).join('')}</div>`;
    const field = (f, type, label) => `<input class="field" type="${type}" min="0" data-text="${f}" placeholder="${label}" aria-label="${label}" value="${esc(text[f] || '')}">`;
    let html = k === 'name' ? field('name', 'search', 'Contains…') : k === 'sales' ? field('min', 'number', 'At least $') + field('max', 'number', 'At most $')
      : k === 'pic' ? [['', 'All items'], ['yes', 'Has a photo'], ['no', 'No photo yet']].map(([v, l]) => `<label><input type="radio" name="ad-pic" data-text="pic" value="${v}"${(text.pic || '') === v ? ' checked' : ''}> ${l}</label>`).join('') : '';
    if (k !== 'pic' && k !== 'sales') {
      const n = new Map((k === 'month' ? months : k === 'st' ? [...names, NOWHERE] : []).map(v => [v, 0]));
      passing(k).filter(r => r.g === kind && (k === 'do' || !pick.do || pick.do.has(r.do))).forEach(r => vals(r, k).forEach(v => n.set(v, (n.get(v) || 0) + 1)));
      if (on) on.forEach(v => n.has(v) || n.set(v, 0));
      const list = [...n]; if (k === 'name' || k === 'do') list.sort((a, b) => a[0].localeCompare(b[0]));
      html += (NOTE[k] ? `<div class="mut">${NOTE[k]}</div>` : '') + links([['data-tick="1"', 'Tick all'], ['data-tick=""', 'Untick all']])
        + `<div class="it-opts">${list.map(([v, c]) => `<label><input type="checkbox" value="${esc(v)}"${!on || on.has(v) ? ' checked' : ''}> <span>${esc(v)}</span><em>${c.toLocaleString()}</em></label>`).join('')}</div>`;
    }
    box.className = 'it-menu card'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Filter ' + $('span', btn).textContent);
    box.innerHTML = html + (SORTS[k] ? links(SORTS[k].map(([d, t]) => [`data-sort="${d}"`, t])) : '') + links([['data-off', 'Clear this filter']]);
    node.appendChild(box); menu = { key: k, box };
    const b = btn.getBoundingClientRect(), n = node.getBoundingClientRect();
    box.style.top = b.bottom - n.top + 6 + 'px';
    box.style.left = Math.max(12, Math.min(b.left - n.left, n.width - box.offsetWidth - 28)) + 'px';
    $('input', box).focus();
    const ticks = () => { const all = $$('.it-opts input', box), l = all.filter(x => x.checked); if (l.length === all.length) delete pick[k]; else pick[k] = new Set(l.map(x => x.value)); draw(); };
    box.addEventListener('input', e => { const f = e.target.dataset.text; if (f) { text[f] = e.target.value.trim(); draw(); } else ticks(); });
    box.addEventListener('click', e => {
      const t = e.target.closest('[data-tick]'), s = e.target.closest('[data-sort]');
      if (t) { $$('.it-opts input', box).forEach(x => { x.checked = !!t.dataset.tick; }); ticks(); }
      if (s) { sort = { k, dir: +s.dataset.sort }; closeMenu(); draw(); }
      if (e.target.closest('[data-off]')) {
        delete pick[k]; (k === 'sales' ? ['min', 'max'] : [k]).forEach(f => delete text[f]);
        if (sort && sort.k === k) sort = null;
        closeMenu(); draw();
      }
    });
  }
  const outside = e => { if (menu && !e.target.closest('.it-menu,[data-h]')) closeMenu(); };
  const esckey = e => { if (e.key === 'Escape' && menu) { const k = menu.key; closeMenu(); $(`[data-h="${k}"]`, node).focus(); } };
  document.addEventListener('pointerdown', outside); document.addEventListener('keydown', esckey);
  loadSales().then(d => {
    if (!d) { none.textContent = 'The monthly sales can only be opened by signed-in staff, once a store has its photos link.'; return; }
    sales = d; months = d.months.map(m => monthName(m, 'short')); when = d.months.slice(-2).map(m => monthName(m)).join(' and ');
    $('.ad-m div', node).innerHTML = months.map(m => `<i>${m[0]}</i>`).join('');
    const full = m => `${monthName(m)} ${m.slice(0, 4)}`;
    $('[data-from]', node).textContent = `Monthly sales, ${full(d.months[0])} to ${full(d.months.at(-1))}.`;
    draw(true);
  }).catch(e => { none.textContent = `Could not load the sales. Check your internet, then reload the page. (${e.message})`; });
  return { leave() { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', esckey); } };
}
