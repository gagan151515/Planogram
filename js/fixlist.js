// Products → Needs fixing: items in the products list that look wrong, so they can be corrected in LBoss.
// Worked out again from the list each time (js/checks.js), so an item that was corrected is gone the next day.
import { icon } from './icons.js';
import { state } from './data.js';
import { loadItems } from './storage.js';
import { problems, KINDS } from './checks.js';
import { itemTabs } from './items.js';
import { esc, $, $$, keepScroll, plain, wordsOf } from './util.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';

export function fixScreen(node) {
  const names = state().stores.map(s => s.name.replace(/^LFM\s+/, ''));
  let list = [], kind = KINDS[0], q = '';
  node.innerHTML = topbar([['Planogram', '#/'], ['Products', '#/items'], ['Needs fixing']], '') + `
  <div class="card items">
    <div class="it-bar">${itemTabs('fix')}
      <label class="it-find">${icon('search')}<input type="search" placeholder="Search name or PLU" aria-label="Search name or PLU"></label>
      ${KINDS.map(k => `<button class="pill flat" data-kind="${k}"></button>`).join('')}
    </div>
    <div class="it-wrap fix"><table><thead><tr>${['Description', 'PLU', 'Category now', 'What to fix', 'Carried in'].map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody></tbody></table><div class="it-none mut">Loading the products…</div></div>
    <div class="mut fix-note">Correct these in LBoss. The site never changes your list, and a corrected item leaves this page after the next daily update.</div>
  </div>`;
  bindNav(node, nav);
  const none = $('.it-none', node);

  function draw() {
    const words = wordsOf(q), hits = list.filter(x => words.every(w => plain(x.row.slice(0, 4).join(' ')).includes(w)));
    $$('[data-kind]', node).forEach(b => {
      b.classList.toggle('on', b.dataset.kind === kind); b.setAttribute('aria-pressed', b.dataset.kind === kind);
      b.textContent = `${b.dataset.kind} · ${hits.filter(x => x.kind === b.dataset.kind).length.toLocaleString()}`;
    });
    const rows = hits.filter(x => x.kind === kind);
    $('tbody', node).innerHTML = rows.map(({ row: [plu, name, cat, sub, units], say }) => `<tr><td class="c1">${esc(name)}</td><td class="c0">${esc(plu)}</td><td class="c2">${esc(cat)}${sub ? ' &gt; ' + esc(sub) : ''}</td><td><b>${esc(say)}</b></td><td class="c2">${esc(names.filter((n, i) => units[i] > 0).join(', '))}</td></tr>`).join('');
    none.textContent = rows.length ? '' : words.length ? 'No items match. Try fewer words, or another button above.' : 'Nothing to fix here.';
  }
  $$('[data-kind]', node).forEach(b => b.addEventListener('click', () => { if (!list.length) return; kind = b.dataset.kind; draw(); $('.it-wrap', node).scrollTop = 0; }));
  $('input', node).addEventListener('input', e => { q = e.target.value; if (list.length) draw(); });
  loadItems().then(d => {
    if (!d) { none.textContent = 'The product list is not here yet. It arrives every morning around 6 from your Google script “Products”.'; return; }
    list = problems(d.items); draw(); keepScroll($('.it-wrap', node), 'fix:' + kind);
  }).catch(e => { none.textContent = `Could not load the product list. Check your internet, then reload the page. (${e.message})`; });
  return {};
}
