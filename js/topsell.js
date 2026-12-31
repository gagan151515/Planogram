// Products → Top sellers: every grocery item ranked by units or by sales $ in all stores together, to pick what to ask a volume deal for.
// The ranking and its rules are in js/advise.js, the sales in js/sales.js.
import { icon } from './icons.js';
import { itemTabs, pictureOf } from './items.js';
import { topOf, dealOf, KEEPS } from './advise.js';
import { loadSales, monthName } from './sales.js';
import { esc, $, $$, plain, wordsOf, bars } from './util.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';
import { q as ask } from './planhelp.js';

const PAGE = 50, sum = l => l.reduce((a, b) => a + b, 0);
const many = v => Math.round(v).toLocaleString('en');

export function topScreen(node) {
  let sales = null, by = 'units', cat = '', steady = false, q = '', show = PAGE, list = [];
  node.innerHTML = topbar([['Planogram', '#/'], ['Products', '#/items'], ['Top sellers']], '') + `
  <div class="card items">
    <div class="it-bar">${itemTabs('top')}
      <label class="it-find">${icon('search')}<input type="search" placeholder="Search name or PLU" aria-label="Search name or PLU"></label>
      <select class="pill flat" data-cat aria-label="Category"></select>
    </div>
    <div class="it-bar ad-kinds"><span class="mut">Rank by</span>
      <div class="seg-tg" role="group" aria-label="Rank by"><button data-by="units">Units sold</button><button data-by="money">Sales $</button></div>
      <button class="pill flat" data-steady>${icon('check')} Steady sellers only</button>${ask('pl-top')}
    </div>
    <div class="ad-say"></div>
    <div class="it-wrap fix ad tps"><table><thead><tr><th class="tp-no">Rank</th><th class="pic">Picture</th><th>Description</th><th class="ad-n">Units a month<small>average</small></th><th class="ad-n">Sales a month<small>average</small></th><th class="ad-n">Units in 12 months</th><th class="ad-n">Sales in 12 months</th><th class="ad-n">Average price<small>on the shelf</small></th><th class="ad-m">Sold each month<div></div></th><th class="tp-do">Volume deal?</th></tr></thead><tbody></tbody></table>
      <div class="it-none mut">Loading the sales…</div><div class="ad-more" hidden><button class="pill flat" data-more>Show ${PAGE} more</button></div></div>
    <div class="mut fix-note"><span data-from></span> Prices are what shoppers paid, not what SFT pays.</div>
  </div>`;
  bindNav(node, nav);
  const none = $('.it-none', node), money = v => '$' + many(v);
  function rank() { list = topOf(sales, by, cat).map(r => ({ ...r, deal: dealOf(r.u, sales.months, r.st.length) })); draw(); }
  function draw(more) {
    show = more ? show + PAGE : PAGE;
    const words = wordsOf(q), n = sales.months.length, short = sales.months.map(m => monthName(m, 'short'));
    const rows = list.filter(r => (!steady || r.deal[0]) && words.every(w => plain(`${r.name} ${r.plu} ${r.cat} ${r.sub}`).includes(w)));
    $$('[data-by]', node).forEach(b => { b.classList.toggle('on', b.dataset.by === by); b.setAttribute('aria-pressed', b.dataset.by === by); });
    $('[data-steady]', node).classList.toggle('on', steady); $('[data-steady]', node).setAttribute('aria-pressed', steady);
    const top = list.slice(0, PAGE);
    $('.ad-say', node).textContent = list.length > PAGE ? `The top ${PAGE} of these ${list.length.toLocaleString()} items make ${Math.round(sum(top.map(r => r.money)) / sum(list.map(r => r.money)) * 100)}% of their sales $.` : '';
    $('tbody', node).innerHTML = rows.slice(0, show).map(r => `<tr>
      <td class="tp-no">${r.no}</td><td class="pic"><img src="${pictureOf([r.plu, r.name, r.cat, r.sub]).src}" alt="" loading="lazy"></td>
      <td class="c1">${esc(r.name)}<small>${esc(r.plu)} · ${esc(r.cat)}${r.sub ? ' &gt; ' + esc(r.sub) : ''}</small></td>
      <td class="ad-n${by === 'units' ? ' tp-by' : ''}">${many(r.units / n)}</td><td class="ad-n${by === 'money' ? ' tp-by' : ''}">${money(r.money / n)}</td>
      <td class="ad-n">${many(r.units)}</td><td class="ad-n">${money(r.money)}</td><td class="ad-n">$${(r.money / r.units).toFixed(2)}</td>
      <td>${bars(r.u, short)}</td><td class="ad-do"><b class="ad-t${r.deal[0] ? 0 : 1}">${r.deal[0] ? 'Good to ask' : 'Check first'}</b><small>${esc(r.deal[1])}</small></td></tr>`).join('');
    none.textContent = !rows.length ? 'No items match. Try another category, or fewer words.' : rows.length > show ? `${show} of ${rows.length.toLocaleString()}` : '';
    $('.ad-more', node).hidden = rows.length <= show;
    if (!more) $('.it-wrap', node).scrollTop = 0;
  }
  $$('[data-by]', node).forEach(b => b.addEventListener('click', () => { by = b.dataset.by; if (sales) rank(); }));
  $('[data-steady]', node).addEventListener('click', () => { steady = !steady; if (sales) draw(); });
  $('[data-more]', node).addEventListener('click', () => draw(true));
  $('input', node).addEventListener('input', e => { q = e.target.value; if (sales) draw(); });
  $('[data-cat]', node).addEventListener('change', e => { cat = e.target.value; if (sales) rank(); });
  loadSales().then(d => {
    if (!d) { none.textContent = 'The monthly sales can only be opened by signed-in staff, once a store has its photos link.'; return; }
    sales = d;
    const full = m => `${monthName(m)} ${m.slice(0, 4)}`;
    $('[data-cat]', node).innerHTML = `<option value="">All categories</option><option value="${KEEPS}">Keeps well (no chilled, no bread)</option>${[...new Set(topOf(d, 'units', '').map(r => r.cat))].filter(Boolean).sort().map(c => `<option>${esc(c)}</option>`).join('')}`;
    $('.ad-m div', node).innerHTML = d.months.map(m => `<i>${monthName(m, 'short')[0]}</i>`).join('');
    $('[data-from]', node).textContent = `Monthly sales, ${full(d.months[0])} to ${full(d.months.at(-1))}, all stores added up.`;
    rank();
  }).catch(e => { none.textContent = `Could not load the sales. Check your internet, then reload the page. (${e.message})`; });
}
