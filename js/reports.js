// Sales reports: the buying desk (key figures, sales by month, what to decide) and ready reports to order, choose the range and check categories.
// The sums are in js/buying.js, the advice in js/advise.js and js/suggest.js, the sales in js/sales.js. No costs and no stock: the site has neither.
import { icon } from './icons.js';
import { state } from './data.js';
import { pictureOf } from './items.js';
import { loadSales, itemsOf, monthName } from './sales.js';
import { adviceOf } from './advise.js';
import { advisor, YES } from './suggest.js';
import { figuresOf, change, weeksIn, orderOf, seasonOf } from './buying.js';
import { short$, diff, tiles, mini, countUp, dial, turnDial, drawMonths, drawHeat, drawCats, itemPanel } from './dash.js';
import { esc, $, $$, plain, wordsOf, toast, reduced } from './util.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';
import { q as ask } from './planhelp.js';

const PAGE = 60, sum = l => l.reduce((a, b) => a + b, 0);
const many = v => Math.round(v).toLocaleString('en'), few = v => (v > 0 && v < 10 ? v.toFixed(1) : many(v)), usd = v => '$' + many(v), pct = v => `${Math.round(v * 100)}%`;
const calendar = m => new Date(2000, m - 1).toLocaleDateString('en', { month: 'long' }); // 1…12, and 0 is December
// Kept while the site is open, so coming back shows the same report.
const view = { rep: '', todo: '', store: '', cat: '', n: 3, weeks: 2, q: '', sort: null, show: PAGE };
// Open on one report ('' is the buying desk), for all stores and categories. Used by the home page.
export function showReport(rep, q = '') { Object.assign(view, { rep, q, store: '', cat: '', sort: null, show: PAGE }); }

export function reportsScreen(node) {
  const names = state().stores.map(s => s.name.replace(/^LFM\s+/, ''));
  let sales = null, last = null;
  const gaps = {}, advice = {};
  node.classList.add('reps');
  node.innerHTML = topbar([['Home page', '#/'], ['Sales reports']], '') + '<div class="rp"><div class="card rp-wait mut">Loading the sales…</div></div>';
  bindNav(node, nav);
  const box = $('.rp', node);

  const picked = () => (view.store === '' ? names.map((_, i) => i) : [+view.store]), inCat = r => !view.cat || r[2] === view.cat;
  const mon = i => monthName(sales.months.at(i), 'short'), span = (a, b) => (a === b ? monthName(sales.months.at(a)) : `${mon(a)} to ${mon(b)}`);
  const now = () => span(-view.n, -1), was = () => span(-2 * view.n, -view.n - 1);
  const figures = () => figuresOf(sales, picked(), view.n).filter(x => inCat(x.r));
  const adviceFor = () => advice[view.store] = advice[view.store] || adviceOf(sales, view.store === '' ? null : +view.store, names).rows;
  // Items a store doesn't carry and should: { r, s, units, money (a week), why }
  function gapsFor() {
    if (!gaps.all) {
      const d = itemsOf(sales), advise = advisor(d.items, d.weeks);
      gaps.all = d.items.flatMap(r => names.flatMap((_, s) => { const t = r[4][s] > 0 ? null : advise(r, s); return t && t.say === YES ? [{ r, s, ...t }] : []; })).sort((a, b) => b.money - a.money);
    }
    return gaps.all.filter(g => inCat(g.r) && picked().includes(g.s));
  }
  const pic = r => pictureOf(r.slice(0, 4)).src;

  // ---- The buying desk ----
  // The strongest few of each kind, mixed: the first ones are what to do first.
  function decisions() {
    const l = adviceFor().filter(r => inCat([, , r.cat])), of = f => l.filter(f).slice(0, 6);
    const kinds = [of(r => r.g === 'stop' && r.do === 'Find out why'), gapsFor().slice(0, 6).map(({ r, s, why }) => ({ plu: r[0], name: r[1], cat: r[2], sub: r[3], do: 'List it', tone: 0, why: `Not in ${names[s]}. ${why}` })),
      of(r => r.g === 'up' && r.do === 'More space'), of(r => r.g === 'down' && r.do === 'Check stock'), of(r => r.g === 'down' && r.do === 'Less space'), of(r => r.g === 'slow' && r.do === 'Take out')];
    return [0, 1, 2, 3, 4, 5].flatMap(i => kinds.flatMap(k => k[i] || []));
  }
  let todo = [], rowsOn = []; // rowsOn: the items behind the desk as it stands
  const todoList = () => todo.filter(r => !view.todo || r.do === view.todo).slice(0, 8).map(r => `<button class="ds-do" data-todo="${todo.indexOf(r)}"><img src="${pic([r.plu, r.name, r.cat, r.sub])}" alt=""><span><b>${esc(r.name)}</b><small class="mut">${esc(r.why)}</small></span><em class="rp-t${r.tone}">${esc(r.do)}</em></button>`).join('') || '<p class="mut">Nothing to decide for this choice.</p>';
  const byCat = (l, f) => { const m = new Map(); l.forEach(x => { const k = x.r[2] || 'Uncategorized'; m.has(k) ? m.get(k).push(x) : m.set(k, [x]); }); return [...m].map(f); };
  function desk() {
    const l = rowsOn = figures(), tot = k => sum(l.map(x => x[k])), on = l.filter(x => x.c > 0), g = change(tot('cm'), tot('pm')), up = on.filter(x => x.cm > x.pm), money = monthly(l, 'm');
    const price = tot('c') ? tot('cm') / tot('c') : 0, old = tot('p') ? tot('pm') / tot('p') : 0, than = d => `${diff(d)} on ${was()}`;
    todo = decisions();
    const kinds = [...new Set(todo.map(r => r.do))]; if (!kinds.includes(view.todo)) view.todo = '';
    return `<h1>${view.store === '' ? 'All stores' : esc(names[view.store])} sold ${usd(tot('cm'))} in ${now()}${g == null ? '' : `, ${g < 0 ? 'down' : 'up'} ${pct(Math.abs(g))}`}</h1>
      ${tiles([['dark', 'Sales', tot('cm'), 'usd', than(g), mini.bars(money.slice(-5))], ['', 'Units', tot('c'), 'many', than(change(tot('c'), tot('p'))), mini.line(monthly(l, 'u').slice(-8))],
        ['sand', 'Items going up', up.length, 'many', `of ${many(on.length)} sold`, mini.ring(up.length / (on.length || 1))], ['rose', 'Average price', price, 'price', than(change(price, old))]])}
      <div class="ds-r1">${dial('Sales health', `of every $100 comes from items that sell more than in ${was()}`)}
        <section class="card"><h2>Sales by month ${ask('pl-reports')} <small class="mut">${usd(sum(money))} in ${money.length} months</small></h2><div class="ds-plot"></div><div class="ds-key"><span class="c">${now()}</span><span class="p">${was()}, compared with</span></div></section></div>
      <div class="ds-r2"><section class="card"><h2>When each store sells most <span class="ds-lg mut" aria-hidden="true">quiet ${[0, 1, 2, 3, 4].map(i => `<i class="h${i}"></i>`).join('')} busy</span></h2><div class="ds-heat"></div></section>
        <section class="card"><h2>${view.cat ? 'Category' : 'Biggest categories'}</h2><div class="ds-cats"></div></section></div>
      <section class="card ds-todo"><div class="rp-hd"><h2>Decisions to make now</h2><button class="it-link" data-all>All sales advice ${icon('arrow-right')}</button></div>
        <div class="seg-tg" role="group" aria-label="Kind of decision">${[['', 'Do first'], ...kinds.map(k => [k, k])].map(([k, t]) => `<button data-kind="${esc(k)}" class="${k === view.todo ? 'on' : ''}" aria-pressed="${k === view.todo}">${esc(t)}</button>`).join('')}</div><div class="ds-list">${todoList()}</div></section>`;
  }
  const monthly = (l, k) => sales.months.map((_, i) => sum(l.map(x => x[k][i])));
  // The drawings of the desk need their place on the page first
  function fillDesk() {
    const l = rowsOn, up = sum(l.filter(x => x.cm > x.pm).map(x => x.cm)), all = sum(l.map(x => x.cm));
    countUp(box, 'desk'); turnDial($('.ds-dial', box), all ? up / all * 100 : 0);
    drawMonths($('.ds-plot', box), { money: monthly(l, 'm'), units: monthly(l, 'u'), months: sales.months, n: view.n });
    drawHeat($('.ds-heat', box), names.map((n, s) => { const f = figuresOf(sales, [s], view.n).filter(x => inCat(x.r)); return { name: brief(n), money: monthly(f, 'm'), now: sum(f.map(x => x.cm)), was: sum(f.map(x => x.pm)) }; }), sales.months, view.store === '' ? null : +view.store);
    drawCats($('.ds-cats', box), byCat(l, ([k, x]) => [k, sum(x.map(y => y.cm)), sum(x.map(y => y.pm))]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]));
  }
  const brief = n => n.replace(/^Maple Ridge \((.+)\)$/, '$1');

  // ---- The reports ----
  // A column: [heading, the value to sort and copy, how it is shown, is it text]
  const item = ['Item', x => x.r[1], x => `<button class="rp-it" data-plu="${esc(x.r[0])}"><img src="${pic(x.r)}" alt="" loading="lazy"><span>${esc(x.r[1])}<small class="mut">${esc(x.r[0])} · ${esc(x.r[2])}</small></span></button>`, 1];
  const num = (h, v, f = many) => [h, v, x => f(v(x))], text = (h, v, f = v) => [h, v, x => esc(f(x)), 1];
  const tag = (h, v, tone) => [h, v, x => `<em class="rp-t${tone(x)}">${esc(v(x))}</em>`, 1];
  const adviceRow = a => ({ r: [a.plu, a.name, a.cat, a.sub], a });
  const REPS = {
    order: ['Order', 'Order guide', 'How much do I order for each store?', () => `What each store sells in a week (average of ${span(-2, -1)}), times the weeks to cover. Take off what you still have: the site has no stock counts.`, () => {
      const st = picked(), of = (x, s) => x.o[st.indexOf(s)];
      return { rows: figures().map(x => ({ ...x, o: st.map(s => orderOf(x.r, s, sales.months, view.weeks)) })).filter(x => sum(x.o)),
        cols: [item, num('Sold a week', x => sum(st.map(s => sum(x.r[4][s].slice(-2)))) / weeksIn(sales.months, 2), few), ...st.map(s => num(st.length > 1 ? names[s] : 'Order', x => of(x, s))), ...(st.length > 1 ? [num('Order total', x => sum(x.o))] : [])], sort: st.length > 1 ? st.length + 2 : 2 };
    }],
    season: ['Order', 'Season planner', 'What is coming up, and when do I order?', () => 'Items that sell at least half of their year in three months in a row. It is one year of sales, so check each one yourself.', () => {
      const m = new Date().getMonth() + 1, wait = x => { const w = (x.s.from - 1 - m + 12) % 12; return w === 11 ? 0 : w; }; // months until the month to order in, the month before the season. 0 also when it just started
      return { rows: figures().map(x => ({ ...x, s: seasonOf(x.u, sales.months) })).filter(x => x.s),
        cols: [item, text('Best months', x => `${calendar(x.s.from)} to ${calendar((x.s.from + 1) % 12 + 1)}`), num('Share of the year', x => x.s.share, pct), num('Units in 12 months', x => x.s.year), ['Order in', wait, x => `<em class="rp-t${wait(x) ? 'n' : 2}">${wait(x) ? calendar(x.s.from - 1) : 'Now'}</em>`, 1, x => calendar(x.s.from - 1)]], sort: 4, up: 1 };
    }],
    best: ['Range', 'Best sellers', 'Which items must never run out?', () => `Ranked by sales in ${now()}. The running share shows how few items make most of the money.`, () => {
      const l = figures().filter(x => x.cm > 0).sort((a, b) => b.cm - a.cm), all = sum(l.map(x => x.cm));
      let t = 0; l.forEach((x, i) => { t += x.cm; x.no = i + 1; x.run = t / all; });
      return { rows: l, cols: [num('No.', x => x.no), item, num('Sales', x => x.cm, usd), num('Units', x => x.c), num('Running share', x => x.run, pct), num('Change', x => change(x.cm, x.pm), diff)], sort: 2 };
    }, 1],
    move: ['Range', 'Rising and falling', 'What is changing?', () => `Sales $ won or lost in ${now()} against ${was()}. Press the heading “Won or lost” to see the biggest losses first.`, () => ({ rows: figures().filter(x => x.pm > 0),
      cols: [item, num('Sales now', x => x.cm, usd), num('Sales before', x => x.pm, usd), num('Won or lost', x => x.cm - x.pm, v => `<span class="${v < 0 ? 'rp-down' : 'rp-up'}">${v < 0 ? '−' : '+'}${usd(Math.abs(v))}</span>`), num('Change', x => change(x.cm, x.pm), diff)], sort: 3 }), 1],
    gap: ['Range', 'Store gaps', 'Which store is missing a good seller?', () => 'Sells well in other stores and not carried here. The amounts are estimates, from what this store sells of the same kind.', () => ({ rows: gapsFor(),
      cols: [item, text('Missing in', x => names[x.s]), num('Could sell a week', x => x.units, few), num('Possible sales a week', x => x.money, usd), text('Why', x => x.why)], sort: 3 })],
    slow: ['Range', 'Slow and stopped', 'What do I take off the shelf?', () => 'Slow all year, or nothing sold in the last 2 months. Worked out from 12 months, the same as Sales advice.', () => ({ rows: adviceFor().filter(a => ['slow', 'stop'].includes(a.g) && inCat([, , a.cat])).map(adviceRow),
      cols: [item, num('Units in 12 months', x => sum(x.a.u)), num('Sales in 12 months', x => x.a.sales, usd), ['Last sold', x => x.a.u.findLastIndex(v => v > 0), x => mon(x.a.u.findLastIndex(v => v > 0)), 1, x => mon(x.a.u.findLastIndex(v => v > 0))], tag('What to do', x => x.a.do, x => x.a.tone), text('Why', x => x.a.why)], sort: 2 })],
    cat: ['Range', 'Category scorecard', 'Which categories earn their space?', () => `Sales, share and growth of each category in ${now()}.`, () => {
      const l = figures(), all = sum(l.map(x => x.cm));
      return { rows: byCat(l, ([k, x]) => ({ k, n: x.filter(y => y.c > 0).length, s: sum(x.map(y => y.cm)), p: sum(x.map(y => y.pm)) })).filter(x => x.s > 0), cols: [text('Category', x => x.k), num('Items sold', x => x.n), num('Sales', x => x.s, usd), num('Share', x => x.s / all, pct), num('Change', x => change(x.s, x.p), diff), num('Sales per item', x => x.s / x.n, usd)], sort: 2 };
    }, 1],
  };
  function rowsNow() {
    const R = last.R, [k, d] = view.sort || [R.sort, R.up || -1], v = R.cols[k][1], words = wordsOf(view.q);
    const low = x => v(x) ?? -Infinity;
    return { k, d, list: R.rows.filter(x => words.every(w => plain(x.r ? x.r.slice(0, 4).join(' ') : x.k).includes(w))).sort((a, b) => d * (typeof v(a) === 'string' ? v(a).localeCompare(v(b)) : low(a) === low(b) ? 0 : low(a) - low(b))) };
  }
  function table() {
    const { k, d, list } = rowsNow(), cols = last.R.cols;
    $('.rp-tb', box).innerHTML = `<table><thead><tr>${cols.map((c, i) => `<th class="${c[3] ? '' : 'n'}" aria-sort="${i === k ? (d < 0 ? 'descending' : 'ascending') : 'none'}"><button data-sort="${i}">${esc(c[0])}${i === k ? (d < 0 ? ' ↓' : ' ↑') : ''}</button></th>`).join('')}</tr></thead>
      <tbody>${list.slice(0, view.show).map(x => `<tr>${cols.map(c => `<td class="${c[3] ? '' : 'n'}">${c[2](x)}</td>`).join('')}</tr>`).join('')}</tbody></table>
      ${list.length > view.show ? `<div class="rp-more"><span class="mut">${view.show} of ${list.length.toLocaleString()}</span><button class="pill flat" data-more>Show ${PAGE} more</button></div>` : list.length ? '' : '<div class="it-none mut">Nothing found for this choice.</div>'}`;
  }
  function report() {
    const [, , title, say, make] = REPS[view.rep]; last = { R: make() };
    return `<div class="rp-hd"><div><h1>${title}</h1><p class="mut">${say()}</p></div><button class="pill ac" data-copy>${icon('sheet')} Copy for Excel</button></div>
      <label class="it-find">${icon('search')}<input type="search" data-q placeholder="Search name or PLU" aria-label="Search this report" value="${esc(view.q)}"></label><div class="rp-tb"></div>`;
  }
  // For Excel: the whole report as it is filtered and sorted, with the PLU. A text that looks like a formula gets a ' in front.
  function copy(btn) {
    const { list } = rowsNow(), cols = last.R.cols, plu = list[0] && list[0].r, safe = v => (typeof v === 'string' ? v.replace(/^[=+@-]/, "'$&").replace(/\s+/g, ' ') : v == null ? '' : Math.round(v * 1000) / 1000);
    const lines = [[...(plu ? ['PLU'] : []), ...cols.map(c => c[0])], ...list.map(x => [...(plu ? [x.r[0]] : []), ...cols.map(c => safe((c[4] || c[1])(x)))])];
    navigator.clipboard.writeText(lines.map(l => l.join('\t')).join('\n')).then(() => toast(`Copied ${list.length.toLocaleString()} rows. Paste them in Excel.`), () => toast('The browser did not allow copying. Try again.'));
    btn.focus();
  }

  function itemCard(plu, say) {
    const a = say || adviceFor().find(r => r.plu === plu && r.g !== 'best');
    itemPanel(sales, plu, names, { stores: picked(), n: view.n, who: view.store === '' ? 'all stores' : names[view.store] }, a);
  }

  let stood = view.store; // the store that was chosen before, for the dark pill that slides to the new one
  function draw() {
    const r = REPS[view.rep], on = (a, b) => `class="${a === b ? 'on' : ''}" aria-pressed="${a === b}"`, periods = [1, 3, 6].filter(n => n * 2 <= sales.months.length);
    const cats = [...new Set(figuresOf(sales, names.map((_, i) => i), 1).map(x => x.r[2]))].filter(Boolean).sort();
    box.innerHTML = `<div class="rp-bar"><div class="seg-tg" role="group" aria-label="Sales reports"><button data-rep="" ${on(!view.rep, true)}>Buying desk</button><button data-rep="order" ${on(!!view.rep, true)}>Reports</button></div>
        <div class="seg-tg ds-st" role="group" aria-label="Store">${[['', 'All stores'], ...names.map((n, i) => [String(i), brief(n)])].map(([v, t]) => `<button data-store="${v}" ${on(view.store, v)}>${esc(t)}</button>`).join('')}</div>
        <select class="pill" data-cat aria-label="Category"><option value="">All categories</option>${cats.map(c => `<option${view.cat === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>
        ${!r || r[5] ? `<div class="seg-tg" role="group" aria-label="Period">${periods.map(n => `<button data-n="${n}" ${on(view.n, n)}>${n} month${n > 1 ? 's' : ''}</button>`).join('')}</div>` : ''}
        ${view.rep === 'order' ? `<label class="pill">Weeks to cover <input type="number" data-weeks min="1" max="26" value="${view.weeks}"></label>` : ''}</div>
      ${r ? `<div class="rp-rep"><div class="card rp-list">${['Order', 'Range'].map(g => `<h2 class="mut">${g}</h2>${Object.entries(REPS).filter(([, x]) => x[0] === g).map(([k, x]) => `<button data-rep="${k}" ${on(view.rep, k)}>${x[1]}</button>`).join('')}`).join('')}</div><section class="card">${report()}</section></div>` : desk()}
      <div class="mut rp-from">Sales from ${monthName(sales.months[0])} ${sales.months[0].slice(0, 4)} to ${monthName(sales.months.at(-1))} ${sales.months.at(-1).slice(0, 4)}. You decide, nothing changes by itself.</div>`;
    if (r) table(); else fillDesk();
    const a = $(`[data-store="${stood}"]`, box), b = $(`[data-store="${view.store}"]`, box);
    if (a !== b && !reduced()) b.animate([{ transform: `translateX(${a.offsetLeft - b.offsetLeft}px) scaleX(${a.offsetWidth / b.offsetWidth})` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.16,1,.3,1)', pseudoElement: '::before' });
    stood = view.store;
  }
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !sales) return;
    const d = b.dataset;
    if ('rep' in d) { if (!(d.rep && view.rep && b.closest('.seg-tg'))) { Object.assign(view, { rep: d.rep, sort: null, q: '', show: PAGE }); draw(); ($(`.rp-list [data-rep="${view.rep}"]`, box) || $('[data-rep=""]', box)).focus({ preventScroll: true }); } }
    else if (d.n) { view.n = +d.n; draw(); $(`[data-n="${d.n}"]`, box).focus({ preventScroll: true }); }
    else if ('store' in d) { view.store = d.store; view.sort = null; view.show = PAGE; draw(); $(`[data-store="${d.store}"]`, box).focus({ preventScroll: true }); }
    else if ('kind' in d) { view.todo = d.kind; $$('[data-kind]', box).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); $('.ds-list', box).innerHTML = todoList(); }
    else if (d.todo) itemCard(todo[d.todo].plu, todo[d.todo]);
    else if (d.plu) itemCard(d.plu);
    else if (d.sort) { const now = rowsNow(), k = +d.sort; view.sort = [k, now.k === k ? -now.d : last.R.cols[k][3] ? 1 : -1]; table(); $(`[data-sort="${k}"]`, box).focus({ preventScroll: true }); }
    else if ('more' in d) { view.show += PAGE; table(); }
    else if ('copy' in d) copy(b);
    else if ('all' in d) nav('#/items/advice');
  });
  box.addEventListener('change', e => {
    if ('cat' in e.target.dataset) { view.cat = e.target.value; view.sort = null; view.show = PAGE; draw(); $('[data-cat]', box).focus({ preventScroll: true }); }
    if ('weeks' in e.target.dataset) { view.weeks = Math.min(26, Math.max(1, Math.round(+e.target.value) || 1)); e.target.value = view.weeks; last = { R: REPS.order[4]() }; table(); }
  });
  box.addEventListener('input', e => { if ('q' in e.target.dataset) { view.q = e.target.value; view.show = PAGE; table(); } });
  loadSales().then(d => {
    if (!d) { $('.rp-wait', box).textContent = 'The monthly sales can only be opened by signed-in staff, once a store has its photos link.'; return; }
    sales = d; view.n = [view.n, 3, 1].find(n => n * 2 <= d.months.length);
    draw();
  }).catch(e => { box.innerHTML = `<div class="card rp-wait">Could not load the sales. Check your internet, then reload the page. (${esc(e.message)})</div>`; });
}
