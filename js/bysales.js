// Shelves by sales, one page per store with Cooler, Dry and Frozen apart: how many shelves each category gets from the
// store's sales, and a tile for every shelf that can be dragged, swapped, changed or taken off. The rules are in js/share.js.
import { P, findStore, state, persist, widthOf, goodsReady, goodsState, yearRows } from './data.js';
import { SCOPES, keyOf, salesOf, planOf, countOf, oneMore, oneLess, shareOut, openAfter, drinksOf } from './share.js';
import { short, DRINK_CATS } from './goods.js';
import { q } from './planhelp.js';
import { fillByPlan, keepApart, capped } from './autofill.js';
import { placedIn } from './fixtures.js';
import { saveArchive } from './storage.js';
import { editorBase } from './editors.js';
import { esc, el, $, $$, toast, dialog, drag, history, clone, setUndo } from './util.js';
import { icon } from './icons.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';

// Two shades each and the ink on them. The name is on every tile, so a colour may come back.
const HUES = [['#c5d5df', '#dfe8ee', '#2c4657'], ['#d0dbbb', '#e6ecd9', '#3f5426'], ['#eed39c', '#f8e6c4', '#6b4a0c'], ['#e6c1b8', '#f3dcd6', '#6b1f1f'], ['#d8cbe3', '#ebe3f1', '#4b3563'], ['#bfdcd6', '#dceeea', '#1f5049']];
const filled = {}; // store and part -> what a fill took off, for Undo fill until the page is closed

export function salesScreen(node, route) {
  const st = findStore(route.store), scope = Object.hasOwn(SCOPES, route.scope) ? route.scope : 'cooler';
  if (!st) return { redirect: true };
  const no = state().stores.indexOf(st), what = SCOPES[scope].toLowerCase(), memo = st.id + scope;
  let cats = [], plan = null, look = {}, had = null;
  const base = editorBase(node, st, 'the shelves by sales', () => st.salesPlan || {}, v => { if (Object.keys(v).length) st.salesPlan = v; else delete st.salesPlan; });
  node.innerHTML = topbar([['Planogram', '#/plans'], [st.name, `#/store/${st.id}`], ['Shelves by sales']], `<button class="pill" data-undo disabled title="Nothing to undo yet">${icon('undo-2')} Undo</button><button class="pill dk" data-save>${icon('save')} Save <span class="dirty dirty-dot" style="display:none"></span></button>`) + `
  <div class="card sbs"><div class="sbs-hd"><div><h2>Shelves by sales ${q('pl-two')}</h2><div class="mut">${esc(st.name)}, ${what} items only. The more this store sells of a category, the more shelves it gets.</div></div>
    <div class="sbs-ctl"><div class="seg-tg" role="group" aria-label="Part of the store">${Object.entries(SCOPES).map(([k, l]) => `<button data-scope="${k}" class="${k === scope ? 'on' : ''}" aria-pressed="${k === scope}">${l}</button>`).join('')}</div><span>Shelves to share out <b class="sbs-n" data-n></b> ${q('pl-n')}</span></div></div>
    <div class="sbs-body mut">Loading the sales…</div></div>`;
  bindNav(node, nav);
  base.hist = history(() => st.salesPlan || {}, v => { if (Object.keys(v).length) st.salesPlan = v; else delete st.salesPlan; draw(); }, () => base.markDirty());
  const drinks = () => drinksOf(st, scope);
  const change = next => { base.hist.push(); st.salesPlan = { ...st.salesPlan, [scope]: { ...(drinks().length ? { drinks: drinks() } : {}), ...next } }; base.markDirty(); draw(); };
  const setTiles = tiles => tiles && change({ pick: plan.picked.map(u => u.id), tiles });
  const nameOf = k => (cats.find(c => c.key === k) || { name: 'Empty' }).name;

  function frame() {
    $('.sbs-body', node).className = 'sbs-body';
    $('.sbs-body', node).innerHTML = `<div class="sbs-l"><table><thead><tr><th>Category</th><th class="r">Sales ${q('pl-sales')}</th><th>Share of sales ${q('pl-share')}</th><th class="c">Shelves ${q('pl-shelves')}</th></tr></thead><tbody></tbody><tfoot></tfoot></table></div>
      <div class="sbs-r"><div class="sbs-pick" role="group" aria-label="Which shelves take part"></div>${scope === 'cooler' ? `<div class="sbs-dry" role="group" aria-label="Dry drinks in the cooler"><span>Add from the dry shelves ${q('pl-dry')}</span>${DRINK_CATS.map(c => `<label class="af-cat"><input type="checkbox" data-dry="${esc(c.key)}">${esc(c.label)}</label>`).join('')}</div>` : ''}<div class="mut sbs-tip">Each box is one shelf. Drag a box onto another to swap them, drag a category from the list onto a box to replace it, drop a box outside to empty it, or click a box to pick a category.</div>
      <div class="sbs-map"></div><div class="sbs-ft"></div></div>`;
  }
  // the categories and their colours: again when dry drinks are added or taken out
  function load() {
    had = drinks().join();
    cats = capped(salesOf(yearRows(), no, scope, drinks()), scope);
    // Coolers and freezers: one colour per main category, in two shades. Dry: every category its own.
    const mains = [...new Set(cats.map(c => c.cat))].sort((a, b) => (a === 'Beverage') - (b === 'Beverage')), nth = {};
    cats.forEach((c, i) => { const group = scope === 'cooler', j = group ? mains.indexOf(c.cat) : i, h = HUES[j % HUES.length], s = group ? (nth[c.cat] = (nth[c.cat] || 0) + 1) - 1 : Math.floor(i / HUES.length); look[c.key] = [h[s % 2], h[2]]; });
  }
  function draw() {
    if (had !== drinks().join()) load();
    plan = planOf(st, scope, cats);
    const { tiles, slots, units, picked } = plan, T = cats.reduce((t, c) => t + c.sales, 0), top = cats[0] ? cats[0].sales : 1, exact = shareOut(cats.map(c => c.sales), tiles.length, cats.map(c => c.max)), used = tiles.filter(Boolean).length;
    $('[data-n]', node).textContent = tiles.length;
    $('tbody', node).innerHTML = cats.map((c, i) => { const n = countOf(tiles, c.key), d = n - exact[i]; return `<tr><td><span class="sbs-cat" data-cat="${i}" title="Drag onto a box"><i class="sw" style="background:${look[c.key][0]};box-shadow:inset 0 0 0 1px ${look[c.key][1]}55"></i>${esc(c.name)}</span></td><td class="r">$${Math.round(c.sales).toLocaleString('en')}</td><td><span class="pb"><i style="width:${c.sales / top * 100}%"></i></span>${(c.sales / T * 100).toFixed(2)}%</td>
      <td class="c"><span class="stp"><button data-less="${i}" aria-label="One shelf less for ${esc(c.name)}" ${n ? '' : 'disabled'}>${icon('minus')}</button><b>${n}</b><button data-more="${i}" aria-label="One shelf more for ${esc(c.name)}" ${n < tiles.length ? '' : 'disabled'}>${icon('plus')}</button><small title="${d ? `The sales give ${exact[i]}` : ''}">${d ? (d > 0 ? '+' : '−') + Math.abs(d) : ''}</small></span></td></tr>`; }).join('');
    $('tfoot', node).innerHTML = `<tr><td>Total</td><td class="r">$${Math.round(T).toLocaleString('en')}</td><td></td><td class="c">${used}${used < tiles.length ? ` <span class="mut">and ${tiles.length - used} empty</span>` : ''}</td></tr>`;
    $('.sbs-pick', node).innerHTML = units.map(u => `<label class="af-cat"><input type="checkbox" data-unit="${esc(u.id)}" ${picked.includes(u) ? 'checked' : ''}>${esc(u.title)} <span class="tag">${u.secs.reduce((t, s) => t + s.shelves.length, 0)}</span></label>`).join('') + (units.length ? q('pl-pick') : '') || `<span class="mut">This store has no ${what} shelves on its layout yet.</span>`;
    $$('[data-dry]', node).forEach(x => { x.checked = drinks().includes(x.dataset.dry); });
    const at = new Map(slots.map((x, i) => [x.sh, i]));
    const tile = i => { const k = tiles[i], c = look[k]; return `<button class="cel${k ? '' : ' none'}" data-t="${i}" style="${k ? `background:${c[0]};color:${c[1]}` : ''}" title="${esc(nameOf(k))}" aria-label="Shelf ${i + 1}: ${esc(nameOf(k))}. Press to change">${k ? esc(short(nameOf(k))) : 'Empty'}</button>`; };
    $('.sbs-map', node).innerHTML = picked.map(u => `<div class="bank"><b>${esc(u.title)}</b><div class="bank-s">${u.secs.map(s => `<div><div class="no">${s.name}</div>${s.shelves.map(sh => tile(at.get(sh))).join('')}</div>`).join('')}</div></div>`).join('') || '<div class="mut">Tick at least one above.</div>';
    const undo = filled[memo] && filled[memo].can();
    $('.sbs-ft', node).innerHTML = `${plan.byHand ? `<button class="pill flat" data-reset>${icon('refresh-cw')} Back to the sales</button>` : ''}<span></span>${undo ? `<button class="pill flat" data-unfill>${icon('undo-2')} Undo fill</button>` : ''}<button class="pill ac" data-fill ${used && cats.length ? '' : 'disabled'}>${icon('wand-sparkles')} Fill the shelves this way</button>${q('pl-fill')}`;
    bind();
  }
  // What is under the pointer: the number of a tile, 'map' between them, or null outside.
  const under = e => { const x = document.elementFromPoint(e.clientX, e.clientY), t = x && x.closest('[data-t]'); return t ? +t.dataset.t : x && x.closest('.bank') ? 'map' : null; };
  function dragging(from, key, onDrop, onClick) {
    let g = null, on = null, way = 0, roll = 0;
    const map = $('.sbs-map', node);
    const mark = t => { if (on) on.classList.remove('to'); on = typeof t === 'number' ? $(`[data-t="${t}"]`, node) : null; if (on) on.classList.add('to'); };
    drag(from, {
      onStart() { g = el(`<div class="cel sbs-ghost" style="background:${look[key][0]};color:${look[key][1]}">${esc(short(nameOf(key)))}</div>`); document.body.append(g); from.classList.add('from'); },
      onMove(e) {
        g.style.transform = `translate(${e.clientX - 44}px,${e.clientY - 14}px)`; mark(under(e));
        const r = map.getBoundingClientRect(), inside = e.clientX > r.left && e.clientX < r.right, edge = !inside ? 0 : Math.abs(e.clientY - r.top) < 40 ? -1 : Math.abs(e.clientY - r.bottom) < 40 ? 1 : 0;
        if (edge !== way) { way = edge; clearInterval(roll); if (way) roll = setInterval(() => { map.scrollTop += way * 12; }, 16); } // held at the edge: the other shelves come by
      },
      onEnd(e) { clearInterval(roll); const t = under(e); mark(null); g.remove(); from.classList.remove('from'); if (e.type !== 'pointercancel') onDrop(t); },
      onClick,
    });
  }
  function bind() {
    const { tiles } = plan, put = (i, k) => tiles.map((x, j) => (j === i ? k : x));
    $$('[data-more]', node).forEach(b => b.addEventListener('click', () => { const i = b.dataset.more; setTiles(oneMore(tiles, cats, cats[i].key)); again(`[data-more="${i}"]`); }));
    $$('[data-less]', node).forEach(b => b.addEventListener('click', () => { const i = b.dataset.less; setTiles(oneLess(tiles, cats[i].key)); again(`[data-less="${i}"]`); }));
    $$('[data-cat]', node).forEach(x => { const k = cats[x.dataset.cat].key; dragging(x, k, t => { if (typeof t === 'number' && tiles[t] !== k) setTiles(put(t, k)); }); });
    $$('[data-t]', node).forEach(x => {
      const i = +x.dataset.t, k = tiles[i];
      const drop = t => { if (t === null) setTiles(put(i, '')); else if (typeof t === 'number' && tiles[t] !== k) setTiles(tiles.map((q, j) => (j === t ? k : j === i ? tiles[t] : q))); };
      if (k) dragging(x, k, drop, () => choose(i)); else x.addEventListener('click', () => choose(i));
      x.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(i); } if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); if (k) { setTiles(put(i, '')); again(`[data-t="${i}"]`); } } });
    });
    $$('[data-unit]', node).forEach(x => x.addEventListener('change', () => {
      const lost = plan.byHand, id = x.dataset.unit;
      change({ pick: $$('[data-unit]:checked', node).map(q => q.dataset.unit) });
      $$('[data-unit]', node).find(q => q.dataset.unit === id).focus();
      if (lost) toast('Other shelves take part now, so they are shared out by the sales again. Undo to go back.');
    }));
    const r = $('[data-reset]', node); if (r) r.addEventListener('click', () => change({ pick: plan.picked.map(u => u.id) }));
    const u = $('[data-unfill]', node); if (u) u.addEventListener('click', () => { if (filled[memo].undo()) { persist(); toast('The shelves are as they were before'); } delete filled[memo]; draw(); });
    $('[data-fill]', node).addEventListener('click', fill);
  }
  const again = sel => { const b = $(sel, node); if (b) b.focus({ preventScroll: true }); };
  function choose(i) {
    const now = plan.tiles[i];
    dialog(`<h2>What goes on this shelf?</h2><div class="mut">${esc(plan.slots[i].u.title)}, section ${esc(plan.slots[i].s.name)}</div><div class="sbs-ch">${[...cats, { key: '', name: 'Empty' }].map(c => `<button class="cel${c.key ? '' : ' none'}${c.key === now ? ' now' : ''}" data-k="${esc(c.key)}" aria-pressed="${c.key === now}" style="${c.key ? `background:${look[c.key][0]};color:${look[c.key][1]}` : ''}">${esc(c.name)}</button>`).join('')}</div>
      <div class="foot"><span></span><button class="pill flat" data-x>Cancel</button></div>`, (d, close) => {
      $('[data-x]', d).addEventListener('click', close);
      $$('[data-k]', d).forEach(b => b.addEventListener('click', () => { close(); if (b.dataset.k !== now) setTiles(plan.tiles.map((k, j) => (j === i ? b.dataset.k : k))); again(`[data-t="${i}"]`); }));
      $('.now', d).focus();
    });
  }
  function fill() {
    const { slots, tiles, picked } = plan, off = new Set(slots.flatMap(x => x.sh.blocks.map(b => b.id))).size;
    dialog(`<h2>Fill ${slots.length} shelves by sales?</h2><div class="mut" style="margin-top:6px">${esc(picked.map(u => u.title).join(', '))}. ${off ? `The ${off === 1 ? '1 product' : `${off.toLocaleString()} products`} on them now come off first. ` : ''}Only ${what} items${drinks().length ? ' and the drinks you added' : ''} that have no place yet go on, the best sellers of all stores first. You can undo.</div>
      <div class="foot"><span></span><span class="row"><button class="pill flat" data-x>Cancel</button><button class="pill ac" data-ok>${icon('wand-sparkles')} Fill the shelves</button></span></div>`, (d, close) => {
      $('[data-x]', d).addEventListener('click', close);
      $('[data-ok]', d).addEventListener('click', async e => {
        const btn = e.currentTarget; btn.disabled = true;
        // keep a copy of the store as it is now, for when Undo is gone
        if (off) try { await saveArchive(`archive:fill:${st.id}:${Date.now()}`, { kind: 'fill', store: st.id, name: st.name }, clone(st)); }
        catch (err) { btn.disabled = false; toast('Could not save a copy of the store, so nothing was changed. Check your internet and try again. ' + err.message, 'ac'); return; }
        const was = slots.map(x => [x.sh, x.sh.blocks]);
        slots.forEach(x => { x.sh.blocks = []; });
        const r = fillByPlan(slots.map((x, i) => ({ s: x.s.src, sh: x.sh, key: tiles[i], lies: x.u.lies, unit: x.u.id + (/^[A-D]/.exec(x.s.name) || '') })), scope, placedIn(st, widthOf), undefined, drinks());
        picked.forEach(u => keepApart(u.secs, id => keyOf(P[id].cat, P[id].sub, scope)));
        const put = JSON.stringify(slots.map(x => x.sh.blocks)), live = () => new Set(planOf(st, scope, cats).units.flatMap(u => u.secs.flatMap(s => s.shelves)));
        const can = () => { const now = live(); return was.every(([sh]) => now.has(sh)) && JSON.stringify(was.map(([sh]) => sh.blocks)) === put; }; // changed since: too late to undo
        filled[memo] = { can, undo: () => can() && (was.forEach(([sh, b]) => { sh.blocks = b; }), true) };
        base.save(true); close(); draw();
        const done = `Placed ${r.placed.toLocaleString()} products on ${slots.length - r.bare} shelves.`, to = openAfter(picked, route.from);
        const go = path => { nav(`#/store/${st.id}/${path}`); toast(`${done} Undo fill is on Shelves by sales.`); };
        if (to) go(to); else which(done, picked, go);
      });
    });
  }
  // Several were filled and this page was opened from none of them: ask which one to open.
  function which(done, units, go) {
    dialog(`<h2>Which one do you want to open?</h2><div class="mut" style="margin-top:6px">${done}</div><div class="af-cats" style="margin-top:14px">${units.map((u, i) => `<button class="pill flat" data-go="${i}">${esc(u.title)}</button>`).join('')}</div>
      <div class="foot"><span></span><button class="pill flat" data-x>Stay here</button></div>`, (d, close) => {
      $('[data-x]', d).addEventListener('click', close);
      $$('[data-go]', d).forEach(b => b.addEventListener('click', () => { close(); go(openAfter([units[b.dataset.go]])); }));
    });
  }
  $$('[data-scope]', node).forEach(b => b.addEventListener('click', () => nav(`#/store/${st.id}/sales/${b.dataset.scope}`, { kind: 'stay' })));
  $('[data-undo]', node).addEventListener('click', () => { base.hist.undo(); setUndo($('[data-undo]', node), base.hist.size); });
  $('[data-save]', node).addEventListener('click', () => base.save());
  base.key = e => {
    if (!(e.metaKey || e.ctrlKey) || $('.ov')) return;
    if (e.key.toLowerCase() === 'z') { e.preventDefault(); $('[data-undo]', node).click(); }
    if (e.key.toLowerCase() === 's') { e.preventDefault(); base.save(); }
  };
  addEventListener('keydown', base.key);
  goodsReady.then(() => {
    if (!node.isConnected) return;
    load();
    if (!cats.length) { $('.sbs-body', node).textContent = goodsState === 'error' ? 'The sales could not be loaded. Check your internet and reload the page.' : `There are no ${what} sales for this store in the products list yet.`; return; }
    frame(); draw();
    $$('[data-dry]', node).forEach(x => x.addEventListener('change', () => {
      const p = st.salesPlan && st.salesPlan[scope] || {}, name = DRINK_CATS.find(c => c.key === x.dataset.dry).label, byHand = plan.byHand;
      change({ ...p, drinks: DRINK_CATS.map(c => c.key).filter(k => (k === x.dataset.dry ? x.checked : drinks().includes(k))) });
      if (x.checked && !cats.some(c => c.key === x.dataset.dry)) toast(`${st.name} has no sales of ${name}, so it can't get a share of the shelves`, 'ac');
      else if (x.checked && byHand) toast(`${name} is in the list with 0 shelves. Press plus, or drag it onto a box`);
    }));
  });
  return base;
}
