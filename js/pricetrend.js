// The Summary side of Produce Live Price: how LFM compares, what moved since the check before, and one item's price at every past check.
import { $, $$, esc } from './util.js';
import { icon } from './icons.js';
import { loadPast } from './pricestore.js';
import { ST, comp, calc, m, near, per } from './pricecalc.js';

export const COLOR = { ours: '#8a2a2a', ss: '#257de0', wm: '#f2a600', tt: '#00b894', ps: '#6a4ce2', so: '#ee7fac' };
const ALL = [['ours', 'LFM'], ...ST], NAME = Object.fromEntries(ALL);
const see = { plu: '', tab: 'moves', q: '', reg: false, off: new Set() };
export const pickTrend = plu => { see.plu = plu; see.q = ''; };
const day = d => new Date(d + 'T12:00').toLocaleDateString([], { month: 'short', day: 'numeric' });
const pc = g => `${Math.abs(g * 100).toFixed(0)}%`;

// The regular price behind a sale, from what the store showed ("$1.54, was $1.85"). null when it didn't show one.
export function regular(p) {
  const cash = t => { const x = /\$\s*([\d.]+)|([\d.]+)\s*¢/.exec(t || ''); return x ? (x[1] ? +x[1] : x[2] / 100) : null; };
  const [now, was] = String(p.listed || '').split(/\bwas\b/i).map(cash), up = was / now;
  return !p.sale ? p.price : up > 1 && up < 10 ? p.price * up : null;
}
// Another product, or the same one at another branch: then a step is not a price change.
export const other = (a, b) => !!a && (!!b.changed || (a.store || '') !== (b.store || '') || !!(a.url && b.url && a.url !== b.url));
// One store's past prices in LFM's own basis. reg: without discounts; a sale whose regular price the store didn't show is left out.
export function points(it, list, reg = false) {
  return (list || []).map((p, i) => ({ d: p.d, p, other: other(list[i - 1], p), v: comp(it, reg ? { ...p, price: regular(p) } : p) })).filter(x => x.v != null);
}
// Stores whose price differs between their last two checks, biggest first. A new product match is not a price move.
export function moves(items, hist) {
  return items.flatMap(it => ST.flatMap(([k]) => {
    const [a, b] = points(it, hist[it.plu]?.[k]).slice(-2);
    return b && !b.other && Math.abs(b.v - a.v) > 0.004 ? [{ it, k, a, b, g: b.v / a.v - 1 }] : [];
  })).sort((x, y) => Math.abs(y.g) - Math.abs(x.g));
}
// Item by item against one store: how often LFM is cheaper, the same or dearer, and the middle gap
export function versus(items, k) {
  const g = items.map(it => [it.ours, comp(it, it.stores?.[k])]).filter(([o, v]) => o != null && v != null).map(([o, v]) => (Math.abs(o - v) <= 0.004 ? 0 : (o - v) / v)).sort((a, b) => a - b);
  return { n: g.length, win: g.filter(x => x < 0).length, tie: g.filter(x => !x).length, lose: g.filter(x => x > 0).length, mid: g.length ? (g[(g.length - 1) >> 1] + g[g.length >> 1]) / 2 : null };
}
const beaten = items => items.map(it => ({ it, r: calc(it) })).filter(({ it, r }) => r.flag === 'Undercut' && !near(it.stores[ST.find(s => s[1] === r.at)[0]])).sort((a, b) => b.r.gap - a.r.gap);

const share = (cls, n, all, label) => (n ? `<i class="${cls}" style="flex:${n}" title="${n} items: ${label}">${n / all > .07 ? n : ''}</i>` : '');
const bar = (v, name) => `<span class="ps-bar" role="img" aria-label="LFM cheaper on ${v.win}, same on ${v.tie}, ${name} cheaper on ${v.lose} items">${share('win', v.win, v.n, 'LFM is cheaper')}${share('tie', v.tie, v.n, 'same price')}${share('lose', v.lose, v.n, `${name} is cheaper`)}</span>`;

// recent: each store's last two prices by PLU, or null when they could not be read
export function summary(box, items, recent) {
  const hist = recent || {};
  if (!items.length) { box.innerHTML = '<p class="mut ps-none">Loading prices…</p>'; return; }
  const flags = items.map(it => calc(it).flag), n = f => flags.filter(x => x === f).length;
  const v = { win: n('Cheapest'), tie: n('Tied'), lose: n('Undercut') }; v.n = v.win + v.tie + v.lose;
  const mv = moves(items, hist), bt = beaten(items);
  if (!items.some(i => i.plu === see.plu)) see.plu = (mv.find(x => x.it.ours != null && ST.filter(([k]) => hist[x.it.plu]?.[k]?.length > 1).length > 2) || mv[0] || { it: items[0] }).it.plu;
  box.innerHTML = `<div class="ps-top">
      <section class="ps-lead"><h2>${v.n ? `LFM has the lowest price on ${v.win} of ${v.n} items` : 'No prices to compare yet'}</h2>
        ${v.n ? bar(v, 'a store') : ''}
        <p class="ps-key"><span><i class="win"></i>LFM is cheaper</span><span><i class="tie"></i>Same price</span><span><i class="lose"></i>A store is cheaper</span></p>
        <p class="mut">${items.length - v.n} more items can't be compared: ${n('Not found')} were not found at any store and ${n('No LFM price')} have no LFM price.</p></section>
      <section class="ps-vs"><h3>Against each store</h3>${ST.map(([k, name]) => {
        const s = versus(items, k), g = s.mid;
        return `<div><b>${esc(name)}</b>${s.n ? `${bar(s, name)}<span>LFM is ${Math.abs(g) < .005 ? 'about the same' : `<b>${pc(g)}</b> ${g < 0 ? 'cheaper' : 'dearer'}`}</span>` : '<span class="ps-wait">No prices yet, not checked so far</span>'}</div>`;
      }).join('')}<p class="mut">The percentage is the middle item: half the items are above it, half below.</p></section></div>
    <div class="ps-main">
      <section class="ps-pick" aria-label="Choose an item">
        <label class="it-find">${icon('search')}<input type="search" id="ps-q" placeholder="Search any item or PLU" aria-label="Search any item or PLU" value="${esc(see.q)}"></label>
        <div class="seg-tg" role="group" aria-label="List">${[['moves', `Price moves ${mv.length}`], ['beaten', `Store cheaper ${bt.length}`], ['all', 'All']].map(([t, l]) => `<button data-tab="${t}" class="${see.tab === t ? 'on' : ''}" aria-pressed="${see.tab === t}">${l}</button>`).join('')}</div>
        <p class="mut ps-say"></p><div class="ps-list"></div></section>
      <section class="ps-item" aria-label="Price trend"></section></div>`;

  const list = () => {
    const q = see.q.trim().toLowerCase(), t = q ? 'all' : see.tab;
    let on = false; // an item can be in the list for two stores
    const btn = (it, sub, end) => `<button data-plu="${esc(it.plu)}"${it.plu === see.plu && !on && (on = true) ? ' aria-current="true"' : ''}><span><b>${esc(it.name)}</b><small>${sub}</small></span><em>${end}</em></button>`;
    $('.ps-say', box).textContent = { moves: recent ? 'Biggest change since the store\'s check before' : 'The past prices could not be loaded.', beaten: 'How far LFM is above the lowest store', all: q ? 'Search results' : 'Every item' }[t];
    $('.ps-list', box).innerHTML = (t === 'moves' ? mv.map(x => btn(x.it, `${NAME[x.k]} ${m(x.a.v)} → ${m(x.b.v)}`, `${x.g > 0 ? '▲' : '▼'} ${pc(x.g)}`))
      : t === 'beaten' ? bt.map(({ it, r }) => btn(it, `LFM ${m(it.ours)}, ${esc(r.at)} ${m(r.lo)}`, `+${pc(r.gap)}`))
      : items.filter(it => !q || it.name.toLowerCase().includes(q) || it.plu.includes(q)).map(it => btn(it, `PLU ${esc(it.plu)}`, it.ours == null ? '' : m(it.ours)))).join('') || '<p class="mut ps-none">Nothing here.</p>';
  };
  const item = async () => {
    const it = items.find(i => i.plu === see.plu), place = $('.ps-item', box);
    let h = null; place.setAttribute('aria-busy', 'true');
    try { h = await loadPast(it.plu); } catch (e) { /* said below */ }
    if (see.plu !== it.plu || !place.isConnected) return; // another item was chosen meanwhile
    place.removeAttribute('aria-busy');
    if (h) trend(place, it, h); else place.innerHTML = `<h2>${esc(it.name)}</h2><p class="mut ps-none">The past prices could not be loaded. Check your internet, then open this page again.</p>`;
  };
  list(); item();
  $('#ps-q', box).addEventListener('input', e => { see.q = e.target.value; list(); });
  $$('[data-tab]', box).forEach(b => b.addEventListener('click', () => { see.tab = b.dataset.tab; see.q = $('#ps-q', box).value = ''; $$('[data-tab]', box).forEach(o => { o.classList.toggle('on', o === b); o.setAttribute('aria-pressed', o === b); }); list(); }));
  $('.ps-list', box).addEventListener('click', e => {
    const b = e.target.closest('[data-plu]'); if (!b) return;
    see.plu = b.dataset.plu; $$('[aria-current]', box).forEach(o => o.removeAttribute('aria-current')); b.setAttribute('aria-current', 'true'); item();
    if (matchMedia('(max-width:900px)').matches) $('.ps-item', box).scrollIntoView({ block: 'start' });
  });
}

let watch = null;
function trend(box, it, h) {
  const r = calc(it), basis = per(it), pts = Object.fromEntries(ST.map(([k]) => [k, points(it, h[k], see.reg)]));
  const read = [...new Set(ST.flatMap(([k]) => pts[k].map(p => p.d)))].sort();
  const days = [...new Set([...read, ...(h.ours || []).map(o => o.d).filter(d => d > read[0])])].sort(), sales = ST.some(([k]) => (h[k] || []).some(p => p.sale));
  // LFM's price holds until it is changed, so it has a value on every check day from its first one on
  pts.ours = days.map(d => ({ d, v: (h.ours || []).filter(o => o.d <= d).pop()?.price })).filter(p => p.v != null).map(p => ({ ...p, p: {} }));
  const on = ALL.filter(([k]) => pts[k].length && !see.off.has(k)), last = k => pts[k][pts[k].length - 1];
  const verdict = { Cheapest: `lowest of all, ${pc(r.gap)} under ${r.at}`, Undercut: `${pc(r.gap)} above ${r.at}`, Tied: `same as ${r.at}`, 'Not found': 'no store price to compare', 'No LFM price': 'type our price in the price list to compare' }[r.flag];
  box.innerHTML = `<div class="ps-head"><div><h2>${esc(it.name)}</h2><p>${it.ours == null ? 'No LFM price' : `LFM <b>${m(it.ours)}</b>${esc(basis)}`}, ${esc(verdict)}</p></div>
      <div class="seg-tg" role="group" aria-label="Discounts">${[['', 'With discounts'], ['1', 'Without discounts']].map(([x, l]) => `<button data-reg="${x}" class="${!!x === see.reg ? 'on' : ''}" aria-pressed="${!!x === see.reg}">${l}</button>`).join('')}</div></div>
    <div class="ps-leg" role="group" aria-label="Lines in the graph">${ALL.map(([k, name]) => { const p = last(k); return `<button data-k="${k}" aria-pressed="${!!p && !see.off.has(k)}"${p ? '' : ' disabled'}><i style="background:${COLOR[k]}"></i><span>${esc(name)}<b>${p ? m(p.v) : '–'}</b></span></button>`; }).join('')}</div>
    <div class="ps-plot" tabindex="0" role="group" aria-label="Price at each check for ${esc(it.name)}. Use the left and right arrow keys to read each check. The table below has the same prices."><div class="ps-tip" role="status" hidden></div></div>
    ${days.length ? `<div class="ps-wrap"><table><caption>Every check, price${esc(basis)}${sales ? '. <span class="ps-sale">sale</span> is a discounted price' : ''}</caption><thead><tr><th>Checked</th>${ALL.map(([, l]) => `<th>${esc(l)}</th>`).join('')}</tr></thead><tbody>${[...days].reverse().map(d => `<tr><td>${day(d)}</td>${ALL.map(([k]) => { const p = pts[k].find(x => x.d === d); return `<td>${p ? `${m(p.v)}${!see.reg && p.p.sale ? '<span class="ps-sale">sale</span>' : ''}${p.other ? `<small>${p.p.changed ? 'other product' : 'other branch or product'}</small>` : ''}` : ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
    <p class="mut ps-note">${see.reg ? 'A sale is left out when the store did not show its regular price. ' : ''}${on.some(([k]) => pts[k].some(p => p.other)) ? 'Dashed line: from that check on the price is for another product, bag size or branch, so the step is not a price change.' : ''}</p>`;
  const again = sel => { trend(box, it, h); $(sel, box)?.focus({ preventScroll: true }); };
  $$('[data-reg]', box).forEach(b => b.addEventListener('click', () => { see.reg = !!b.dataset.reg; again(`[data-reg="${b.dataset.reg}"]`); }));
  $$('.ps-leg button', box).forEach(b => b.addEventListener('click', () => { const k = b.dataset.k; if (!see.off.delete(k)) see.off.add(k); again(`[data-k="${k}"]`); }));
  const plot = $('.ps-plot', box);
  watch?.disconnect();
  if (!on.some(([k]) => k !== 'ours')) { plot.insertAdjacentHTML('beforeend', `<p class="mut ps-none">${days.length ? 'Choose a store above to see its line.' : 'No store price has been read for this item yet.'}</p>`); return; }
  let w = 0;
  watch = new ResizeObserver(() => { if (plot.clientWidth && plot.clientWidth !== w) { w = plot.clientWidth; draw(plot, w, days, pts, on, basis); } });
  watch.observe(plot);
}

// Round steps for the price axis, with some air above and below
export function ticks(lo, hi) {
  const span = Math.max(hi - lo, hi * .3, .2), mid = (lo + hi) / 2, raw = span * 1.25 / 4, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= raw - 1e-9 && +(x * 100).toFixed(6) % 1 === 0) || p * 10;
  const a = Math.max(0, Math.floor(Math.min(lo, mid - span / 2) / step)), b = Math.max(a + 1, Math.ceil(Math.max(hi, mid + span / 2) / step));
  return Array.from({ length: b - a + 1 }, (_, i) => +((a + i) * step).toFixed(4));
}
function draw(plot, W, days, pts, on, basis) {
  const wide = W > 520, H = wide ? 290 : 240, L = 50, R = wide ? 104 : 16, T = 14, B = 30, at = d => Date.parse(d), one = days.length === 1;
  const vs = on.flatMap(([k]) => pts[k].map(p => p.v)), ax = ticks(Math.min(...vs), Math.max(...vs)), lo = ax[0], hi = ax[ax.length - 1];
  const x = d => (one ? (L + W - R) / 2 : L + 8 + (at(d) - at(days[0])) / (at(days[days.length - 1]) - at(days[0])) * (W - R - L - 16)), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  // Day names: the newest always, the others where there is room
  let edge = Infinity; const named = [...days].reverse().filter(d => { const ok = edge - x(d) > 52; if (ok) edge = x(d); return ok; });
  // Names at the line ends, pushed apart where they would touch
  const ends = !wide ? [] : on.map(([k, name]) => { const p = pts[k][pts[k].length - 1]; return { k, name, x: x(p.d), y: y(p.v), t: y(p.v) }; }).sort((a, b) => a.y - b.y);
  ends.forEach((e, i) => { if (i) e.t = Math.max(e.t, ends[i - 1].t + 17); });
  for (let i = ends.length - 1, max = H - B; i >= 0; i--) { ends[i].t = Math.min(ends[i].t, max); max = ends[i].t - 17; }
  const line = (k, w) => pts[k].slice(1).map((p, i) => { const a = pts[k][i]; return `<path d="M${x(a.d)} ${y(a.v)}${k === 'ours' ? `H${x(p.d)}V${y(p.v)}` : `L${x(p.d)} ${y(p.v)}`}" stroke="${COLOR[k]}" stroke-width="${w}"${p.other ? ' stroke-dasharray="3 6"' : ''}/>`; }).join('');
  const svg = `<svg width="${W}" height="${H}" aria-hidden="true">${ax.map(v => `<path class="g" d="M${L} ${y(v)}H${W - R}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${m(v)}</text>`).join('')}
    ${named.map(d => `<text x="${x(d)}" y="${H - 8}" text-anchor="middle">${day(d)}</text>`).join('')}<path class="cross" d="M0 ${T}V${H - B}" visibility="hidden"/>
    <g fill="none" stroke-linecap="round" stroke-linejoin="round">${[...on].reverse().map(([k]) => line(k, k === 'ours' ? 3 : 2)).join('')}</g>
    ${[...on].reverse().map(([k]) => pts[k].filter((p, i) => k !== 'ours' || i === pts[k].length - 1).map(p => `<circle cx="${x(p.d)}" cy="${y(p.v)}" r="4.5" fill="${COLOR[k]}"/>`).join('')).join('')}
    ${ends.map(e => `<path class="lead" d="M${e.x + 7} ${e.y}L${W - R + 6} ${e.t}"/><text class="end" x="${W - R + 10}" y="${e.t + 4}">${esc(e.name)}</text>`).join('')}</svg>`;
  $('svg', plot)?.remove(); plot.insertAdjacentHTML('afterbegin', svg);
  const tip = $('.ps-tip', plot), cross = $('.cross', plot); let i = days.length;
  const show = n => {
    i = Math.max(0, Math.min(days.length - 1, n)); const d = days[i], px = x(d);
    cross.setAttribute('transform', `translate(${px} 0)`); cross.setAttribute('visibility', 'visible');
    // Each store's newest price by that day, since the stores are not always read on the same day
    const rows = on.map(([k, name]) => ({ k, name, p: pts[k].filter(p => p.d <= d).pop() })).filter(o => o.p).sort((a, b) => b.p.v - a.p.v);
    tip.innerHTML = `<b>${day(d)}</b>${rows.map(({ k, name, p }) => `<div><i style="background:${COLOR[k]}"></i><b>${m(p.v)}</b><span>${esc(name)}${p.d !== d ? `, read ${day(p.d)}` : ''}${!see.reg && p.p.sale ? ', sale' : ''}</span></div>${p.p.product && p.d === d ? `<small>${esc(p.p.product)}${p.p.store ? `, ${esc(p.p.store)}` : ''}</small>` : ''}`).join('')}<small>Price${esc(basis)}</small>`;
    tip.hidden = false; const tw = tip.offsetWidth;
    tip.style.left = `${Math.max(0, px + 14 + tw > W ? px - tw - 14 : px + 14)}px`; tip.style.top = '4px';
  };
  const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); i = days.length; };
  plot.onpointermove = plot.onpointerdown = e => { const px = e.clientX - plot.getBoundingClientRect().left; show(days.reduce((b, d, n) => (Math.abs(x(d) - px) < Math.abs(x(days[b]) - px) ? n : b), 0)); };
  plot.onpointerleave = plot.onblur = hide;
  plot.onkeydown = e => { const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (s) { e.preventDefault(); show(i + s); } else if (e.key === 'Escape') hide(); };
}
