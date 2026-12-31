// Right-click a product while planning: what it sells in this store, to decide on its facings.
import { P, salesRows, salesWeeks, salesWhen, salesMonths, state, yearOf, adviceFor } from './data.js';
import { topOf } from './autofill.js';
import { avgOf, kindOf } from './goods.js';
import { el, esc, $, bars } from './util.js';
import { icon } from './icons.js';
import { monthName } from './sales.js';
import { sayHTML } from './shelves.js';
import { q } from './planhelp.js';

// Not sold in this store: the same for an average store, over the stores that sell it, with stores: how many those are.
// { units, money (a week), rank, of (items this store sells in the subcategory), share (of its sales $), group } or null: not in the list.
export function itemSales(rows, weeks, plu, store) {
  const r = rows.find(x => x[0] === plu);
  if (!r) return null;
  const same = rows.filter(x => x[2] === r[2] && x[3] === r[3]), stores = r[4].filter(u => u > 0).length;
  if (!(r[4][store] > 0) && stores) {
    const m = x => avgOf(x[4], x[5]), on = same.filter(x => m(x) > 0), sum = on.reduce((t, x) => t + m(x), 0);
    return { units: avgOf(r[4]) / weeks, money: m(r) / weeks, group: r[3] || r[2], of: on.length, rank: 1 + on.filter(x => m(x) > m(r)).length, share: sum ? m(r) / sum : 0, stores };
  }
  const near = same.filter(x => x[4][store] > 0), all = near.reduce((t, x) => t + x[5][store], 0);
  return { units: r[4][store] / weeks, money: r[5][store] / weeks, group: r[3] || r[2], of: near.length,
    rank: r[4][store] > 0 ? 1 + near.filter(x => x[4][store] > r[4][store]).length : 0, share: all ? r[5][store] / all : 0 };
}
let close = () => {};
// at: the right-click. on: { block, ids, holds } when it stands on a shelf. ids: all products on these shelves, holds: how many units are on it (0: not known).
export function showSales(p, store, at, on) {
  close();
  const s = itemSales(salesRows(), salesWeeks(), p.plu, store), n = v => (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString('en');
  const all = state().stores, row = (k, v, more = '', ask = '') => `<div class="sl-r"><span>${k}${ask ? ' ' + q(ask) : ''}</span><b>${v}</b>${more ? `<small>${more}</small>` : ''}</div>`;
  let body = `<p>${salesRows().length ? 'This item is not in the products list, so there are no sales for it.' : 'The sales have not loaded yet. Try again in a moment.'}</p>`;
  if (s && !s.rank) body = `<p>No sales in any store lately (${salesWhen()}).</p>`;
  else if (s) {
    const two = on && topOf(on.ids).has(p.id), days = on && on.holds ? on.holds / s.units * 7 : 0;
    body = `${s.stores ? `<div class="sl-avg"><div><b>Not carried here</b>${q('pl-avg')}</div>${s.stores === 1 ? `Only 1 of ${all.length} stores sells it, so these are the sales of that store` : `Average of the ${s.stores} stores that sell it, out of ${all.length}`}:<ul>${all.map((x, i) => (p.units[i] > 0 ? `<li>${esc(x.name.replace(/^LFM\s+/, ''))} <b>${n(p.units[i] / salesWeeks())} a week</b></li>` : '')).join('')}</ul></div>` : ''}<div class="sl-big"><div><b>${n(s.units)}</b><span>sold a week${s.stores > 1 ? ', average' : ''}</span></div><div><b>$${n(s.money)}</b><span>a week${s.stores > 1 ? ', average' : ''}</span></div></div>
      ${row('Sales rank', `No. ${s.rank} of ${s.of}`, `in ${esc(s.group)}`, s.stores ? '' : 'pl-here')}
      ${row('Share of sales', `${(s.share * 100).toFixed(1)}%`, `of ${esc(s.group)}`)}
      ${on ? row('On this shelf now', `${on.block.f} facing${on.block.f > 1 ? 's' : ''}`, days ? `lasts about ${days >= 14 ? `${Math.round(days / 7)} weeks` : `${Math.max(1, Math.round(days))} day${days >= 1.5 ? 's' : ''}`}` : '') : ''}
      ${on ? `<div class="sl-best">By sales: <b>${two ? '2 facings' : '1 facing'}</b> <small>${two ? `one of the top 10% of ${esc(kindOf(p))} on these shelves` : p.sub === 'Eggs' ? 'eggs always get 1' : `only the top 10% of ${esc(kindOf(p))} on these shelves get 2`} ${q('pl-face')}</small></div>` : ''}`;
  }
  if (p.units && !(p.units[store] > 0)) body += `<div class="sl-list"><span>List it in this store? ${q('pl-list')}</span>${sayHTML(adviceFor(p, store))}</div>`;
  const y = yearOf(p.plu), m = salesMonths().map(x => monthName(x, 'short'));
  const per = s && s.stores ? m.map((_, i) => Math.round(avgOf(y ? y[4].map(l => l[i]) : []))) : y && y[4][store];
  if (y) body += `<div class="sl-y"><span>Sold each month in ${s && s.stores ? 'an average store' : 'this store'} ${q('pl-month')}</span>${bars(per, m)}<div class="sl-m">${m.map(x => `<i>${x[0]}</i>`).join('')}</div></div>`;
  const box = el(`<div class="card sl" role="dialog" aria-label="Sales of ${esc(p.name)}"><div class="sl-hd"><b>${esc(p.name)}</b><button data-x aria-label="Close">${icon('x')}</button></div>
    <div class="mut">${s && s.stores ? 'All stores' : esc(state().stores[store].name)}, ${salesWhen()}</div>${body}</div>`);
  document.body.appendChild(box);
  box.style.left = Math.max(8, Math.min(innerWidth - box.offsetWidth - 8, at.clientX + 12)) + 'px';
  box.style.top = Math.max(8, Math.min(innerHeight - box.offsetHeight - 8, at.clientY + 12)) + 'px';
  const off = e => { if (e.target.closest?.('.pr-why')) return; if (e.type === 'keydown' ? e.key === 'Escape' : !box.contains(e.target)) close(); };
  const evs = ['pointerdown', 'keydown', 'wheel', 'hashchange'];
  close = () => { box.remove(); evs.forEach(k => removeEventListener(k, off, true)); close = () => {}; };
  evs.forEach(k => addEventListener(k, off, true));
  $('[data-x]', box).addEventListener('click', () => close());
}
