// Products → Sales advice: what 12 months of sales say to take out, look into, shrink, grow, never run out of or order for a season.
// The rows are worked out beforehand and come locked with the site (layouts/photos/sales1), or from a newer file that staff loaded. Sales figures: never commit them unlocked.
// shortcut: the months and the texts are for December 2025 to November 2026, move them into the file when it gets newer months or sales per store.
import { icon } from './icons.js';
import { state } from './data.js';
import { itemTabs, pictureOf } from './items.js';
import { loadAdvice, saveAdvice } from './storage.js';
import { ownCode, photoBytes } from './sitepics.js';
import { esc, $, $$, plain, wordsOf, toast } from './util.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';

const MONTHS = 'Dec Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov'.split(' ');
const PAGE = 60;
const pct = v => `${Math.round(v * 1000) / 10}%`;
const say = i => ({
  stop: `Sold earlier in the year, nothing since October 1 (checked up to December 20). They made ${pct(i.stopShare)} of the year's grocery sales.`,
  slow: `Less than 1 a week in all six stores added up. Only ${pct(i.slowShare)} of grocery sales, but a lot of shelf.`,
  down: 'Well below the same weeks last year, so it is not just the season.',
  up: 'Well above the same weeks last year. Give them room before they run out.',
  best: `These ${i.best} of ${i.total.toLocaleString()} grocery items make half of all grocery sales.`,
  season: 'Only sell around the holidays. Order in time, then free the shelf.',
});
const KINDS = [['stop', 'Not sold for 2 months'], ['slow', 'Slow all year'], ['down', 'Going down'], ['up', 'Going up'], ['best', 'Best sellers'], ['season', 'Seasonal']];

function bars(u) {
  const top = Math.max(...u, 1);
  return `<div class="ad-bars" role="img" aria-label="${u.map((v, i) => `${MONTHS[i]} ${v}`).join(', ')}">${u.map((v, i) => `<span data-tip="${MONTHS[i]}: ${v.toLocaleString()} sold"><i style="height:${v ? Math.max(6, v / top * 100) : 0}%"></i></span>`).join('')}</div>`;
}

async function lockedAdvice() {
  const code = await ownCode('sales1');
  return code ? JSON.parse(new TextDecoder().decode(await photoBytes(code, 'sales'))) : null;
}

export function adviceScreen(node) {
  const names = state().stores.map(s => s.name.replace(/^LFM\s+/, ''));
  let data = null, kind = 'stop', q = '', store = '', to = '', show = PAGE;
  node.innerHTML = topbar([['Planogram', '#/'], ['Products', '#/items'], ['Sales advice']], '') + `
  <div class="card items">
    <div class="it-bar">${itemTabs('advice')}
      <label class="it-find">${icon('search')}<input type="search" placeholder="Search name or PLU" aria-label="Search name or PLU"></label>
      <select class="pill flat" data-store aria-label="Store"><option value="">All stores</option>${names.map((n, i) => `<option value="${i}">${esc(n)}</option>`).join('')}</select>
      <select class="pill flat" data-do aria-label="What to do"><option>All advice</option></select>
    </div>
    <div class="it-bar ad-kinds">${KINDS.map(([k, l]) => `<button class="pill flat" data-kind="${k}">${l} <span></span></button>`).join('')}</div>
    <div class="ad-say"></div>
    <div class="it-wrap fix ad"><table><thead><tr><th class="pic">Picture</th><th>Description</th><th>What to do</th><th class="ad-m">Sold each month, all stores<div>${MONTHS.map(m => `<i>${m[0]}</i>`).join('')}</div></th><th class="ad-n">Sales in 12 months</th><th>Which stores</th></tr></thead><tbody></tbody></table><div class="it-none mut">Loading the sales…</div><div class="ad-more" hidden><button class="pill flat" data-more>Show ${PAGE} more</button></div></div>
    <div class="mut fix-note">Monthly sales are all six stores added up, December 2025 to November 2026. Stores come from the weekly report. You decide, nothing changes by itself. <label class="it-link ad-file">Load a new sales file<input type="file" accept=".json,application/json"></label></div>
  </div>`;
  bindNav(node, nav);
  const none = $('.it-none', node), pick = $('[data-do]', node);

  function draw(fresh, more) {
    show = more ? show + PAGE : PAGE;
    const words = wordsOf(q), hits = data.rows.filter(r => (store === '' || r.st.includes(+store)) && words.every(w => plain(`${r.name} ${r.plu} ${r.cat} ${r.sub}`).includes(w)));
    $$('[data-kind]', node).forEach(b => {
      const on = b.dataset.kind === kind;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
      $('span', b).textContent = '· ' + hits.filter(r => r.g === b.dataset.kind).length.toLocaleString();
    });
    const all = hits.filter(r => r.g === kind);
    if (fresh) { to = ''; pick.innerHTML = '<option value="">All advice</option>' + [...new Set(all.map(r => r.do))].map(d => `<option>${esc(d)}</option>`).join(''); }
    const rows = all.filter(r => !to || r.do === to);
    $('.ad-say', node).textContent = say(data.info)[kind];
    $('tbody', node).innerHTML = rows.slice(0, show).map(r => `<tr>
      <td class="pic"><img src="${pictureOf([r.plu, r.name, r.cat, r.sub]).src}" alt="" loading="lazy"></td>
      <td class="c1">${esc(r.name)}<small>${esc(r.plu)} · ${esc(r.cat)}${r.sub ? ' &gt; ' + esc(r.sub) : ''}</small></td>
      <td class="ad-do"><b class="ad-t${r.tone}">${esc(r.do)}</b><small>${esc(r.why)}</small></td>
      <td>${bars(r.u)}</td><td class="ad-n">$${r.sales.toLocaleString()}</td>
      <td class="ad-st">${r.st.length === 6 ? 'All 6 stores' : esc(r.st.map(i => names[i]).join(', ')) || 'None in the last 8 weeks'}${kind === 'stop' && r.st.length ? '<small>sold it before</small>' : ''}</td></tr>`).join('');
    none.textContent = !rows.length ? 'No items match. Try another store or fewer words.' : rows.length > show ? `${show} of ${rows.length.toLocaleString()}, most important first.` : '';
    $('.ad-more', node).hidden = rows.length <= show;
    if (!more) $('.it-wrap', node).scrollTop = 0;
  }
  $$('[data-kind]', node).forEach(b => b.addEventListener('click', () => { if (data) { kind = b.dataset.kind; draw(true); } }));
  $('[data-more]', node).addEventListener('click', () => draw(false, true));
  $('input', node).addEventListener('input', e => { q = e.target.value; if (data) draw(); });
  $('[data-store]', node).addEventListener('change', e => { store = e.target.value; if (data) draw(true); });
  pick.addEventListener('change', e => { to = e.target.value; if (data) draw(); });
  $('.ad-file input', node).addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { const d = JSON.parse(await f.text()); await saveAdvice(d); data = d; draw(true); toast('Sales file loaded for all staff'); }
    catch (err) { toast(`Could not load that file: ${err.message}`, 'ac'); }
  });
  loadAdvice().then(d => d || lockedAdvice()).then(d => {
    if (!d) { none.textContent = 'The sales are not here yet. Press “Load a new sales file” below and pick sales-advice.json.'; return; }
    data = d; draw(true);
  }).catch(e => { none.textContent = `Could not load the sales. Check your internet, then reload the page. (${e.message})`; });
  return {};
}
