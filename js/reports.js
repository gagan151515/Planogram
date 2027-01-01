// Sales reports: the buying desk (key figures, sales by month, what to decide) and ready reports to order, choose the range and check categories.
// The sums are in js/buying.js, the advice in js/advise.js and js/suggest.js, the sales in js/sales.js. No costs and no stock: the site has neither.
import { icon } from './icons.js';
import { state } from './data.js';
import { pictureOf } from './items.js';
import { loadSales, itemsOf, monthName } from './sales.js';
import { adviceOf } from './advise.js';
import { advisor, YES } from './suggest.js';
import { figuresOf, change, weeksIn, orderOf, seasonOf } from './buying.js';
import { esc, $, $$, plain, wordsOf, dialog, toast } from './util.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';
import { q as ask } from './planhelp.js';

const PAGE = 60, sum = l => l.reduce((a, b) => a + b, 0);
const many = v => Math.round(v).toLocaleString('en'), few = v => (v > 0 && v < 10 ? v.toFixed(1) : many(v)), usd = v => '$' + many(v), pct = v => `${Math.round(v * 100)}%`;
const short$ = v => (v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `$${Math.round(v / 1e3)}k` : usd(v));
const diff = v => (v == null ? '<span class="mut">new</span>' : Math.abs(v) < .005 ? '<span class="mut">0%</span>' : `<span class="${v < 0 ? 'rp-down' : 'rp-up'}">${v < 0 ? '▼' : '▲'} ${many(Math.abs(v) * 100)}%</span>`);
const calendar = m => new Date(2000, m - 1).toLocaleDateString('en', { month: 'long' }); // 1…12, and 0 is December
// Kept while the site is open, so coming back shows the same report.
const view = { rep: '', store: '', cat: '', n: 3, weeks: 2, q: '', sort: null, show: PAGE };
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
  function decisions() {
    const l = adviceFor().filter(r => inCat([, , r.cat])), first = (say, g) => l.find(r => r.do === say && r.g === g);
    const gap = gapsFor()[0];
    return [first('Find out why', 'stop'), gap && { plu: gap.r[0], name: gap.r[1], cat: gap.r[2], sub: gap.r[3], do: 'List it', tone: 0, why: `Not in ${names[gap.s]}. ${gap.why}` },
      first('More space', 'up'), first('Check stock', 'down') || first('Less space', 'down'), first('Take out', 'slow')].filter(Boolean);
  }
  // Bars by month: the chosen months dark, the ones they are compared with lighter
  function chart(v, f) {
    const top = Math.max(...v, 1), L = v.length, kind = i => (i >= L - view.n ? 'c' : i >= L - 2 * view.n ? 'p' : '');
    return `<div class="rp-bars" role="img" aria-label="${v.map((x, i) => `${mon(i)} ${f(x)}`).join(', ')}">${v.map((x, i) => `<div class="${kind(i)}"><span>${f(x)}</span><i style="height:${x / top * 76}%"></i><b>${mon(i)}</b></div>`).join('')}</div>
      <div class="rp-key"><span class="c">${now()}</span><span class="p">${was()}, compared with</span></div>`;
  }
  const lines = l => { const top = Math.max(...l.map(x => x[1]), 1); return l.map(([name, v, w]) => `<div class="rp-line"><span>${esc(name)}</span><div><i style="width:${v / top * 100}%"></i></div><b>${short$(v)}</b><em>${diff(change(v, w))}</em></div>`).join(''); };
  const byCat = (l, f) => { const m = new Map(); l.forEach(x => { const k = x.r[2] || 'Uncategorized'; m.has(k) ? m.get(k).push(x) : m.set(k, [x]); }); return [...m].map(f); };
  function desk() {
    const l = figures(), tot = k => sum(l.map(x => x[k])), on = l.filter(x => x.c > 0).length, before = l.filter(x => x.p > 0).length, g = change(tot('cm'), tot('pm'));
    const price = tot('c') ? tot('cm') / tot('c') : 0, old = tot('p') ? tot('pm') / tot('p') : 0, todo = decisions();
    const tiles = [['Sales', usd(tot('cm')), g], ['Units', many(tot('c')), change(tot('c'), tot('p'))], ['Items sold', many(on), change(on, before)], ['Average price', '$' + price.toFixed(2), change(price, old)]];
    return `<h1>${view.store === '' ? 'All stores' : esc(names[view.store])} sold ${usd(tot('cm'))} in ${now()}${g == null ? '' : `, ${g < 0 ? 'down' : 'up'} ${pct(Math.abs(g))}`}</h1>
      <div class="rp-two"><section class="card"><div class="rp-tiles">${tiles.map(([t, v, d]) => `<div><span class="mut">${t}</span><b>${v}</b><small>${diff(d)} <span class="mut">on ${was()}</span></small></div>`).join('')}</div>
        <h2>Sales by month ${ask('pl-reports')}</h2>${chart(sales.months.map((_, i) => sum(l.map(x => x.m[i]))), short$)}</section>
      <section class="card"><div class="rp-hd"><h2>Decisions to make now</h2><button class="it-link" data-all>All sales advice ${icon('arrow-right')}</button></div>
        ${todo.map(r => `<button class="rp-do" data-plu="${esc(r.plu)}"><img src="${pic([r.plu, r.name, r.cat, r.sub])}" alt=""><span><b>${esc(r.name)}</b><small class="mut">${esc(r.why)}</small></span><em class="rp-t${r.tone}">${esc(r.do)}</em></button>`).join('') || '<p class="mut">Nothing to decide for this choice.</p>'}</section></div>
      <div class="rp-half"><section class="card"><h2>Stores</h2>${lines(names.map((n, s) => { const f = figuresOf(sales, [s], view.n).filter(x => inCat(x.r)); return [n, sum(f.map(x => x.cm)), sum(f.map(x => x.pm))]; }).sort((a, b) => b[1] - a[1]))}</section>
      <section class="card"><h2>${view.cat ? 'Category' : 'Biggest categories'}</h2>${lines(byCat(l, ([k, x]) => [k, sum(x.map(y => y.cm)), sum(x.map(y => y.pm))]).sort((a, b) => b[1] - a[1]).slice(0, 8))}</section></div>`;
  }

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

  function itemCard(plu) {
    const x = figuresOf(sales, picked(), view.n).find(f => f.r[0] === plu);
    if (!x) return;
    const w = weeksIn(sales.months, view.n), each = names.map((_, s) => sum(x.r[4][s].slice(-view.n)) / w), top = Math.max(...each, .1), a = adviceFor().find(r => r.plu === plu && r.g !== 'best');
    dialog(`<div class="rp-card"><img src="${pic(x.r)}" alt=""><div><h2>${esc(x.r[1])}</h2><div class="mut">PLU ${esc(plu)} · ${esc(x.r[2])}${x.r[3] ? ' · ' + esc(x.r[3]) : ''}</div>${a ? `<p class="rp-say"><b>${esc(a.do)}.</b> ${esc(a.why)}</p>` : ''}</div></div>
      <div class="rp-tiles">${[['Sold a week', few(x.c / w)], ['Sales', usd(x.cm)], ['Change', diff(change(x.cm, x.pm))], ['Average price', x.c ? '$' + (x.cm / x.c).toFixed(2) : '–']].map(([t, v]) => `<div><span class="mut">${t}</span><b>${v}</b></div>`).join('')}</div>
      <h3>Units by month, ${view.store === '' ? 'all stores' : esc(names[view.store])}</h3>${chart(x.u, many)}
      <h3>Sold a week in each store</h3>${names.map((n, s) => `<div class="rp-line"><span>${esc(n)}</span><div><i style="width:${each[s] / top * 100}%"></i></div><b>${few(each[s])}</b></div>`).join('')}
      <div class="foot"><span></span><button class="pill ac" data-x>Close</button></div>`, (d, close) => { d.classList.add('wide-pd', 'rp-dlg'); const b = $('[data-x]', d); b.addEventListener('click', close); b.focus({ preventScroll: true }); });
  }

  function draw() {
    const r = REPS[view.rep], on = (a, b) => `class="${a === b ? 'on' : ''}" aria-pressed="${a === b}"`, periods = [1, 3, 6].filter(n => n * 2 <= sales.months.length);
    const cats = [...new Set(figuresOf(sales, names.map((_, i) => i), 1).map(x => x.r[2]))].filter(Boolean).sort();
    box.innerHTML = `<div class="rp-bar"><div class="seg-tg" role="group" aria-label="Sales reports"><button data-rep="" ${on(!view.rep, true)}>Buying desk</button><button data-rep="order" ${on(!!view.rep, true)}>Reports</button></div>
        <select class="pill" data-store aria-label="Store"><option value="">All stores</option>${names.map((n, i) => `<option value="${i}"${view.store === String(i) ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>
        <select class="pill" data-cat aria-label="Category"><option value="">All categories</option>${cats.map(c => `<option${view.cat === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>
        ${!r || r[5] ? `<div class="seg-tg" role="group" aria-label="Period">${periods.map(n => `<button data-n="${n}" ${on(view.n, n)}>${n} month${n > 1 ? 's' : ''}</button>`).join('')}</div>` : ''}
        ${view.rep === 'order' ? `<label class="pill">Weeks to cover <input type="number" data-weeks min="1" max="26" value="${view.weeks}"></label>` : ''}</div>
      ${r ? `<div class="rp-rep"><div class="card rp-list">${['Order', 'Range'].map(g => `<h2 class="mut">${g}</h2>${Object.entries(REPS).filter(([, x]) => x[0] === g).map(([k, x]) => `<button data-rep="${k}" ${on(view.rep, k)}>${x[1]}</button>`).join('')}`).join('')}</div><section class="card">${report()}</section></div>` : desk()}
      <div class="mut rp-from">Sales from ${monthName(sales.months[0])} ${sales.months[0].slice(0, 4)} to ${monthName(sales.months.at(-1))} ${sales.months.at(-1).slice(0, 4)}. You decide, nothing changes by itself.</div>`;
    if (r) table();
  }
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !sales) return;
    const d = b.dataset;
    if ('rep' in d) { if (!(d.rep && view.rep && b.closest('.seg-tg'))) { Object.assign(view, { rep: d.rep, sort: null, q: '', show: PAGE }); draw(); ($(`.rp-list [data-rep="${view.rep}"]`, box) || $('[data-rep=""]', box)).focus({ preventScroll: true }); } }
    else if (d.n) { view.n = +d.n; draw(); $(`[data-n="${d.n}"]`, box).focus({ preventScroll: true }); }
    else if (d.plu) itemCard(d.plu);
    else if (d.sort) { const now = rowsNow(), k = +d.sort; view.sort = [k, now.k === k ? -now.d : last.R.cols[k][3] ? 1 : -1]; table(); $(`[data-sort="${k}"]`, box).focus({ preventScroll: true }); }
    else if ('more' in d) { view.show += PAGE; table(); }
    else if ('copy' in d) copy(b);
    else if ('all' in d) nav('#/items/advice');
  });
  box.addEventListener('change', e => {
    const k = 'store' in e.target.dataset ? 'store' : 'cat' in e.target.dataset ? 'cat' : '';
    if (k) { view[k] = e.target.value; view.sort = null; view.show = PAGE; draw(); $(`[data-${k}]`, box).focus({ preventScroll: true }); }
    if ('weeks' in e.target.dataset) { view.weeks = Math.min(26, Math.max(1, Math.round(+e.target.value) || 1)); e.target.value = view.weeks; last = { R: REPS.order[4]() }; table(); }
  });
  box.addEventListener('input', e => { if ('q' in e.target.dataset) { view.q = e.target.value; view.show = PAGE; table(); } });
  loadSales().then(d => {
    if (!d) { $('.rp-wait', box).textContent = 'The monthly sales can only be opened by signed-in staff, once a store has its photos link.'; return; }
    sales = d; view.n = [view.n, 3, 1].find(n => n * 2 <= d.months.length);
    draw();
  }).catch(e => { box.innerHTML = `<div class="card rp-wait">Could not load the sales. Check your internet, then reload the page. (${esc(e.message)})</div>`; });
}
