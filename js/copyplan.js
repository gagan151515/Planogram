// Copy to a store: a planogram of one store on the shelves of another. Shows both, the numbers and what stays off, before anything
// changes. The copy goes on the other shelves unsaved: that screen has Undo, and only its Save button keeps it. The rules are in js/fitplan.js.
import { findStore, state, widthOf, P, goodsReady, goodsState, yearOf, salesMonths } from './data.js';
import { partsOf, scalePlan, itemsOn, spaceOf, catOf } from './fitplan.js';
import { SCOPE_NAME, carried } from './goods.js';
import { drawShelves } from './placed.js';
import { fixturesOf, placedIn } from './fixtures.js';
import { spotsOf } from './finder.js';
import { fmtLen } from './plan.js';
import { saveArchive } from './storage.js';
import { esc, $, $$, toast, clone } from './util.js';
import { icon } from './icons.js';
import { canStore, EDIT } from './access.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';
import { help, bindHelp } from './better.js';
import { monthName } from './sales.js';

const count = (n, one) => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : 's'}`, money = v => '$' + Math.round(v).toLocaleString('en');
// Sales $ of 12 months in a store. One that never sold it: the average of the stores that did.
export function soldIn(plu, store) {
  const y = yearOf(plu), all = y ? y[5].filter(v => v > 0) : [];
  return !all.length ? 0 : y[5][store] > 0 ? y[5][store] : all.reduce((t, v) => t + v, 0) / all.length;
}
// How the shelves of a part look, for drawShelves.
function lookAt(st, part, secs) {
  const f = fixturesOf(st).find(x => x.path === part.id), cold = part.id.startsWith('end/') && !part.lies;
  return f ? { secs, look: f.look, flow: f.kind !== 'cooler' } : part.lies ? { secs, look: 'freezer', flow: true } : cold ? { secs, cold, own: true, one: true } : { secs, look: '', flow: true, own: true };
}

export function copyScreen(node, route) {
  const st = findStore(route.store), scope = Object.hasOwn(SCOPE_NAME, route.scope) ? route.scope : '', from = st && scope && partsOf(st, scope).find(x => x.id === route.from);
  if (!from) return { redirect: true };
  const others = state().stores.filter(s => s !== st && canStore(s.id, EDIT)), parts = Object.fromEntries(others.map(s => [s.id, partsOf(s, scope)]));
  const shelves = p => p.secs.reduce((t, s) => t + s.shelves.length, 0), kind = id => id.split('/')[0], size = p => `${count(p.secs.length, 'section')}, ${count(shelves(p), 'shelf').replace('shelfs', 'shelves')}`;
  // the same kind of shelves in the other store, the largest first
  const guess = s => parts[s.id].slice().sort((a, b) => (kind(b.id) === kind(from.id)) - (kind(a.id) === kind(from.id)) || (b.title === from.title) - (a.title === from.title) || b.on - a.on || spaceOf(b.secs) - spaceOf(a.secs))[0];
  let to = others.find(s => parts[s.id].length), part = to && guess(to), mineOnly = false, r = null, tab = 'off';
  node.innerHTML = topbar([['Planogram', '#/plans'], [st.name, `#/store/${st.id}`], [from.title, `#/store/${st.id}/${from.id}`], ['Copy to a store']]) + `<div class="card cpy"><div class="mut">Loading the sales…</div></div>`;
  bindNav(node, nav);
  const card = $('.cpy', node), had = itemsOn(from.secs);
  if (!had.length || !to) { card.innerHTML = `<div class="mut">${had.length ? `No other store has shelves for ${SCOPE_NAME[scope]} yet.` : 'There are no products on these shelves to copy yet.'}</div>`; return {}; }

  function draw(focus) { // focus: what was pressed, to stay on it
    const no = state().stores.indexOf(to), sold = id => soldIn(P[id].plu, no), here = part.secs.map(s => s.src);
    const away = placedIn(to, widthOf, here), own = new Set(part.secs.flatMap(s => s.shelves.flatMap(sh => sh.blocks.map(b => b.id))));
    const spots = spotsOf(to, widthOf), where = id => (spots.find(x => x.id === id && !own.has(id)) || { where: 'another shelf' }).where;
    const notHere = id => goodsState === 'ready' && !carried(P[id], no), alien = had.filter(x => notHere(x.id));
    r = scalePlan(from.secs, part.secs, { sold, lies: part.lies, why: id => (away.has(id) ? 'else' : mineOnly && notHere(id) ? 'not' : '') });
    const off = new Map(r.off.map(x => [x.id, x.why])), kept = had.filter(x => !off.has(x.id)), less = kept.filter(x => r.facings[x.id] < x.f);
    const width = l => l.reduce((t, [w, f]) => t + w * f, 0), A = width(had.map(x => [x.w, x.f])), B = width(kept.map(x => [x.w, r.facings[x.id]])) || 1;
    const all = had.reduce((t, x) => t + sold(x.id), 0), cap = [spaceOf(from.secs), spaceOf(part.secs)], pct = v => (v * 100).toFixed(v < .1 ? 1 : 0) + '%', ft = v => `${Math.round(v / 30.48)} ft`;
    const cats = [...new Set(had.map(x => catOf(x.id)))].map(c => { const a = had.filter(x => catOf(x.id) === c), b = kept.filter(x => catOf(x.id) === c); return { c, a, b, wa: width(a.map(x => [x.w, x.f])) / A, wb: width(b.map(x => [x.w, r.facings[x.id]])) / B, fa: a.reduce((t, x) => t + x.f, 0), fb: b.reduce((t, x) => t + r.facings[x.id], 0) }; }).sort((p, q) => q.wa - p.wa);
    const tile = (l, a, b, more = '') => `<div class="cpy-n"><span>${l}</span><b>${a} <i>${icon('arrow-right')}</i> ${b}</b><small>${more}</small></div>`, facings = l => l.reduce((t, x) => t + x, 0);
    const sells = id => { const y = yearOf(P[id].plu); return `${money(sold(id))} in 12 months${y && y[5][no] > 0 ? '' : ', average of the other stores'}`; };
    const WHY = { slow: id => `Low sales: ${sells(id)}`, tall: () => 'Too big for these shelves', else: id => `Already in this store: ${where(id)}`, not: () => 'This store does not carry it' };
    const row = (x, say) => `<div class="cpy-i"><img src="${P[x.id].src || ''}" alt=""><span><b>${esc(P[x.id].name)}</b><small>${esc(say)}</small></span></div>`;
    const lists = { off: had.filter(x => off.has(x.id)).map(x => row(x, WHY[off.get(x.id)](x.id))), less: less.map(x => row(x, `${x.f} facings, now ${r.facings[x.id]}. ${sells(x.id)}`)), alien: kept.filter(x => notHere(x.id)).map(x => row(x, `${to.name} does not carry it yet`)) };
    const bigger = cap[1] >= cap[0], dupes = r.off.filter(x => x.why === 'else').length, now = own.size;
    const secsNow = part.secs.map((s, d) => ({ w: s.w, shelves: s.shelves.map((sh, i) => ({ h: sh.h, w: sh.w, blocks: r.blocks[d][i] })) }));
    const months = salesMonths(), full = m => `${monthName(m)} ${m.slice(0, 4)}`, rest = had.filter(x => sold(x.id) && !(yearOf(P[x.id].plu)?.[5][no] > 0)).length, none = had.filter(x => !sold(x.id)).length;
    const dataUsed = !months.length ? 'the sales did not load, so products are not ranked by sales. Reload the page to try again.' : `sales in dollars at ${esc(to.name)}, ${full(months[0])} to ${full(months.at(-1))}, for ${had.length - rest - none} of the ${count(had.length, 'product')}.${rest ? ` For the ${count(rest, 'product')} it did not sell: the average of the stores that did.` : ''}${none ? ` ${count(none, 'product')} ${none === 1 ? 'has' : 'have'} no sales in any store.` : ''}`;
    const open = $('.bt-how', card) && !$('.bt-how', card).hidden;
    card.innerHTML = `<div class="cpy-hd"><div><h2>Copy ${esc(from.title)}</h2><div class="mut">Nothing changes until you press Save.</div></div>
        <div class="cpy-to"><div class="seg-tg" role="group" aria-label="Store to copy to">${others.map(s => `<button data-to="${s.id}" class="${s === to ? 'on' : ''}" aria-pressed="${s === to}" ${parts[s.id].length ? '' : `disabled title="No shelves for ${SCOPE_NAME[scope]} yet"`}>${esc(s.name.replace(/^LFM /, ''))}</button>`).join('')}</div>
        <select class="field" data-part aria-label="Shelves to copy to">${parts[to.id].map(p => `<option value="${esc(p.id)}" ${p === part ? 'selected' : ''}>${esc(p.title)} (${size(p)})</option>`).join('')}</select></div></div>
      <div class="cpy-b"><div class="cpy-l">
        <section><h3>Now in ${esc(st.name)} <span class="mut">${esc(from.title)}, ${size(from)}${off.size ? '. <i class="cpy-key"></i> stays off in the copy' : ''}</span></h3><div class="cpy-v" data-v="a">${drawShelves(lookAt(st, from, from.secs))}</div></section>
        <section><h3>How it will look in ${esc(to.name)} <span class="mut">${esc(part.title)}, ${size(part)}</span></h3><div class="cpy-v" data-v="b">${drawShelves(lookAt(to, part, secsNow))}</div></section></div>
      <div class="cpy-r"><div class="cpy-ns">${tile('Shelf length', ft(cap[0]), ft(cap[1]), bigger ? 'More room than now' : `${pct(cap[1] / cap[0])} of the room`)}${tile('Products', had.length, kept.length, off.size ? `${off.size} stay off${dupes ? `, ${dupes} already in the store` : ''}` : 'All of them')}${tile('Facings', facings(had.map(x => x.f)), facings(kept.map(x => r.facings[x.id])), less.length ? `${count(less.length, 'product')} with fewer` : 'None fewer')}
          <div class="cpy-n"><span>Sales kept</span><b>${all ? pct(had.filter(x => !off.has(x.id) || off.get(x.id) === 'else').reduce((t, x) => t + sold(x.id), 0) / all) : '–'}</b><small>of the sales of these products in ${esc(to.name)}</small></div></div>
        <div class="cpy-how"><div class="cpy-q"><p><b>Data used:</b> ${dataUsed}</p>${help}</div>
          <div class="bt-how" ${open ? '' : 'hidden'}><b>How the copy is worked out</b><ol><li>Each category keeps its share of the space. If milk has 60% of the big cooler, it gets about 60% of the small one.</li><li>If a category is short of room, slower sellers go down to 1 facing. The best-selling third keeps 2.</li><li>If that is not enough, the slowest sellers stay off. You see which ones and why in the list below.</li></ol><p>Everything keeps its order and its height on the shelves as far as it fits.</p></div></div>
        ${alien.length ? `<label class="af-mine"><input type="checkbox" data-mine ${mineOnly ? 'checked' : ''}> Leave out the ${count(alien.length, 'product')} ${esc(to.name)} does not carry</label>` : ''}
        <div class="cpy-t"><table><thead><tr><th>Category</th><th class="r">Space</th><th class="r">Products</th><th class="r">Facings</th></tr></thead><tbody>${cats.map(x => `<tr><td>${esc(x.c)}</td><td class="r">${pct(x.wa)} <i>→</i> ${pct(x.wb)}</td><td class="r">${x.a.length} <i>→</i> ${x.b.length}</td><td class="r">${x.fa} <i>→</i> ${x.fb}</td></tr>`).join('')}</tbody></table>
        <div class="seg-tg" role="group" aria-label="What changes">${[['off', 'Stay off'], ['less', 'Fewer facings'], ['alien', 'Not carried']].map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}" aria-pressed="${k === tab}">${l} ${lists[k].length}</button>`).join('')}</div>
        <div class="cpy-is">${lists[tab].join('') || '<div class="mut">None</div>'}</div></div>
        <div class="cpy-ft">${now ? `<label class="cpy-warn"><input type="checkbox" data-sure> Replace the ${count(now, 'product')} now on ${esc(part.title)} in ${esc(to.name)}</label>` : ''}<button class="pill ac" data-ok ${now || !kept.length ? 'disabled' : ''}>${icon('copy')} Copy to ${esc(to.name)}</button></div></div></div>`;
    // both at the same scale, so the smaller one looks smaller
    const reals = $$('.lay-real', card).map(x => [x, x.firstChild, x.firstChild.offsetWidth, x.firstChild.offsetHeight]), k = Math.min(1, ($('.cpy-v', card).clientWidth - 4) / Math.max(...reals.map(x => x[2])));
    reals.forEach(([x, d, w, h]) => { d.style.transform = `scale(${k})`; x.style.width = w * k + 'px'; x.style.height = h * k + 'px'; });
    const at = (v, secs, cls, is) => $$(`[data-v=${v}] .blk`, card).forEach(b => { const [si, i, n] = b.dataset.key.split(':'); b.classList.toggle(cls, is(secs[si].shelves[i].blocks[n].id)); });
    at('a', from.secs, 'cpy-off', id => off.has(id)); at('b', secsNow, 'newp', notHere);
    $$('[data-to]', card).forEach(b => b.addEventListener('click', () => { to = findStore(b.dataset.to); part = guess(to); draw(`[data-to="${to.id}"]`); }));
    $('[data-part]', card).addEventListener('change', e => { part = parts[to.id].find(p => p.id === e.target.value); draw('[data-part]'); });
    $$('[data-tab]', card).forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; draw(`[data-tab="${tab}"]`); }));
    bindHelp(card); if (open) $('[data-how]', card).setAttribute('aria-expanded', true);
    if (focus) $(focus, card).focus({ preventScroll: true });
    const m = $('[data-mine]', card), sure = $('[data-sure]', card), ok = $('[data-ok]', card);
    if (m) m.addEventListener('change', () => { mineOnly = m.checked; draw('[data-mine]'); });
    if (sure) sure.addEventListener('change', () => { ok.disabled = !sure.checked || !kept.length; });
    ok.addEventListener('click', async () => {
      const { blocks } = r, target = part, goal = to;
      ok.disabled = true;
      // keep a copy of the other store as it is now, for when Undo is gone
      if (now) try { await saveArchive(`archive:copy:${goal.id}:${Date.now()}`, { kind: 'copy', store: goal.id, name: goal.name }, clone(goal)); }
      catch (err) { ok.disabled = false; toast('Could not save a copy of the store, so nothing was changed. Check your internet and try again. ' + err.message, 'ac'); return; }
      nav(`#/store/${goal.id}/${target.id}${scope === 'dry' && /^(aisle|island)/.test(target.id) ? '/dry' : ''}`, { paste: () => target.secs.forEach((s, d) => s.shelves.forEach((sh, i) => { sh.blocks = blocks[d][i]; })) });
    });
  }
  goodsReady.then(() => node.isConnected && draw());
  return {};
}
