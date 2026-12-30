// Right-click a product while planning: what it sells in this store, to decide on its facings.
import { P, salesRows, salesWeeks, salesWhen, salesMonths, state, yearOf } from './data.js';
import { facingsBySales } from './autofill.js';
import { el, esc, $, bars } from './util.js';
import { icon } from './icons.js';
import { monthName } from './sales.js';

// { units, money (a week), rank, of (items this store sells in the subcategory), share (of its sales $), group } or null: not in the list.
export function itemSales(rows, weeks, plu, store) {
  const r = rows.find(x => x[0] === plu);
  if (!r) return null;
  const near = rows.filter(x => x[2] === r[2] && x[3] === r[3] && x[4][store] > 0), all = near.reduce((t, x) => t + x[5][store], 0);
  return { units: r[4][store] / weeks, money: r[5][store] / weeks, group: r[3] || r[2], of: near.length,
    rank: r[4][store] > 0 ? 1 + near.filter(x => x[4][store] > r[4][store]).length : 0, share: all ? r[5][store] / all : 0 };
}
// The facings each product of a shelf would get by its sales: { id: facings }. What is stacked needs fewer.
export function facingsFor(blocks, width, store) {
  const high = new Map(blocks.map(b => [b.id, b.s || 1]));
  return facingsBySales([...high.keys()].filter(id => P[id]), width, id => (P[id].units ? P[id].units[store] || 0 : 0) / high.get(id));
}

let close = () => {};
// at: the right-click. on: { block, blocks, width, holds } when it stands on a shelf, holds: how many units are on it (0: not known).
export function showSales(p, store, at, on) {
  close();
  const s = itemSales(salesRows(), salesWeeks(), p.plu, store), n = v => (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString('en');
  const row = (k, v, more = '') => `<div class="sl-r"><span>${k}</span><b>${v}</b>${more ? `<small>${more}</small>` : ''}</div>`;
  let body = `<p>${salesRows().length ? 'This item is not in the products list, so there are no sales for it.' : 'The sales have not loaded yet. Try again in a moment.'}</p>`;
  if (s && !s.rank) body = `<p>No sales in this store lately (${salesWhen()}).</p>`;
  else if (s) {
    const best = on && facingsFor(on.blocks, on.width, store)[p.id], days = on && on.holds ? on.holds / s.units * 7 : 0;
    body = `<div class="sl-big"><div><b>${n(s.units)}</b><span>sold a week</span></div><div><b>$${n(s.money)}</b><span>a week</span></div></div>
      ${row('Sales rank', `No. ${s.rank} of ${s.of}`, `in ${esc(s.group)}`)}
      ${row('Share of sales', `${(s.share * 100).toFixed(1)}%`, `of ${esc(s.group)}`)}
      ${on ? row('On this shelf now', `${on.block.f} facing${on.block.f > 1 ? 's' : ''}`, days ? `lasts about ${days >= 14 ? `${Math.round(days / 7)} weeks` : `${Math.max(1, Math.round(days))} day${days >= 1.5 ? 's' : ''}`}` : '') : ''}
      ${best ? `<div class="sl-best">By sales, on this shelf: <b>${best} facing${best > 1 ? 's' : ''}</b></div>` : ''}`;
  }
  const y = yearOf(p.plu), m = salesMonths().map(x => monthName(x, 'short'));
  if (y) body += `<div class="sl-y"><span>Sold each month in this store</span>${bars(y[4][store], m)}<div class="sl-m">${m.map(x => `<i>${x[0]}</i>`).join('')}</div></div>`;
  const box = el(`<div class="card sl" role="dialog" aria-label="Sales of ${esc(p.name)}"><div class="sl-hd"><b>${esc(p.name)}</b><button data-x aria-label="Close">${icon('x')}</button></div>
    <div class="mut">${esc(state().stores[store].name)}, ${salesWhen()}</div>${body}</div>`);
  document.body.appendChild(box);
  box.style.left = Math.max(8, Math.min(innerWidth - box.offsetWidth - 8, at.clientX + 12)) + 'px';
  box.style.top = Math.max(8, Math.min(innerHeight - box.offsetHeight - 8, at.clientY + 12)) + 'px';
  const off = e => { if (e.type === 'keydown' ? e.key === 'Escape' : !box.contains(e.target)) close(); };
  const evs = ['pointerdown', 'keydown', 'wheel', 'hashchange'];
  close = () => { box.remove(); evs.forEach(k => removeEventListener(k, off, true)); close = () => {}; };
  evs.forEach(k => addEventListener(k, off, true));
  $('[data-x]', box).addEventListener('click', () => close());
}
