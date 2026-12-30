// Products → Sales advice: what 12 months of sales say to take out, look into, shrink, grow, never run out of or order for a season.
// The rules are in js/advise.js, the sales in js/sales.js.
import { icon } from './icons.js';
import { state } from './data.js';
import { itemTabs, pictureOf } from './items.js';
import { loadSales, monthName } from './sales.js';
import { adviceOf } from './advise.js';
import { esc, $, $$, plain, wordsOf, bars } from './util.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';

const PAGE = 60;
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
  let sales = null, months = [], when = '', kind = 'stop', q = '', store = '', to = '', show = PAGE;
  node.innerHTML = topbar([['Planogram', '#/'], ['Products', '#/items'], ['Sales advice']], '') + `
  <div class="card items">
    <div class="it-bar">${itemTabs('advice')}
      <label class="it-find">${icon('search')}<input type="search" placeholder="Search name or PLU" aria-label="Search name or PLU"></label>
      <select class="pill flat" data-store aria-label="Store"><option value="">All stores</option>${names.map((n, i) => `<option value="${i}">${esc(n)}</option>`).join('')}</select>
      <select class="pill flat" data-do aria-label="What to do"><option>All advice</option></select>
    </div>
    <div class="it-bar ad-kinds">${KINDS.map(([k, l]) => `<button class="pill flat" data-kind="${k}">${l} <span></span></button>`).join('')}</div>
    <div class="ad-say"></div>
    <div class="it-wrap fix ad"><table><thead><tr><th class="pic">Picture</th><th>Description</th><th>What to do</th><th class="ad-m"><span data-where>Sold each month, all stores</span><div></div></th><th class="ad-n">Sales in 12 months</th><th>Which stores</th></tr></thead><tbody></tbody></table><div class="it-none mut">Loading the sales…</div><div class="ad-more" hidden><button class="pill flat" data-more>Show ${PAGE} more</button></div></div>
    <div class="mut fix-note"><span data-from></span> You decide, nothing changes by itself.</div>
  </div>`;
  bindNav(node, nav);
  const none = $('.it-none', node), pick = $('[data-do]', node);

  const done = {}, adviceFor = () => done[store] = done[store] || adviceOf(sales, store === '' ? null : +store, names); // worked out once for each store
  function draw(fresh, more) {
    show = more ? show + PAGE : PAGE;
    const words = wordsOf(q), from = adviceFor(), hits = from.rows.filter(r => words.every(w => plain(`${r.name} ${r.plu} ${r.cat} ${r.sub}`).includes(w)));
    $$('[data-kind]', node).forEach(b => {
      const on = b.dataset.kind === kind;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
      $('span', b).textContent = '· ' + hits.filter(r => r.g === b.dataset.kind).length.toLocaleString();
    });
    $('[data-where]', node).textContent = `Sold each month, ${store === '' ? 'all stores' : names[store]}`;
    const all = hits.filter(r => r.g === kind);
    if (fresh) { to = ''; pick.innerHTML = '<option value="">All advice</option>' + [...new Set(all.map(r => r.do))].map(d => `<option>${esc(d)}</option>`).join(''); }
    const rows = all.filter(r => !to || r.do === to);
    $('.ad-say', node).textContent = say(from.info, store !== '', when)[kind];
    $('tbody', node).innerHTML = rows.slice(0, show).map(r => `<tr>
      <td class="pic"><img src="${pictureOf([r.plu, r.name, r.cat, r.sub]).src}" alt="" loading="lazy"></td>
      <td class="c1">${esc(r.name)}<small>${esc(r.plu)} · ${esc(r.cat)}${r.sub ? ' &gt; ' + esc(r.sub) : ''}</small></td>
      <td class="ad-do"><b class="ad-t${r.tone}">${esc(r.do)}</b><small>${esc(r.why)}</small></td>
      <td>${bars(r.u, months)}</td><td class="ad-n">$${r.sales.toLocaleString()}</td>
      <td class="ad-st">${r.st.length === 6 ? 'All 6 stores' : esc(r.st.map(i => names[i]).join(', ')) || 'None in the last 2 months'}${kind === 'stop' && store === '' && r.st.length ? '<small>sold it before</small>' : ''}</td></tr>`).join('');
    none.textContent = !rows.length ? 'No items match. Try another store or fewer words.' : rows.length > show ? `${show} of ${rows.length.toLocaleString()}, most important first.` : '';
    $('.ad-more', node).hidden = rows.length <= show;
    if (!more) $('.it-wrap', node).scrollTop = 0;
  }
  $$('[data-kind]', node).forEach(b => b.addEventListener('click', () => { if (sales) { kind = b.dataset.kind; draw(true); } }));
  $('[data-more]', node).addEventListener('click', () => draw(false, true));
  $('input', node).addEventListener('input', e => { q = e.target.value; if (sales) draw(); });
  $('[data-store]', node).addEventListener('change', e => { store = e.target.value; if (sales) draw(true); });
  pick.addEventListener('change', e => { to = e.target.value; if (sales) draw(); });
  loadSales().then(d => {
    if (!d) { none.textContent = 'The monthly sales can only be opened by signed-in staff, once a store has its photos link.'; return; }
    sales = d; months = d.months.map(m => monthName(m, 'short')); when = d.months.slice(-2).map(m => monthName(m)).join(' and ');
    $('.ad-m div', node).innerHTML = months.map(m => `<i>${m[0]}</i>`).join('');
    const full = m => `${monthName(m)} ${m.slice(0, 4)}`;
    $('[data-from]', node).textContent = `Monthly sales, ${full(d.months[0])} to ${full(d.months.at(-1))}.`;
    draw(true);
  }).catch(e => { none.textContent = `Could not load the sales. Check your internet, then reload the page. (${e.message})`; });
  return {};
}
