import { icon } from './icons.js';
// Aisle (one side), multideck and cooler editors.
import { findStore, persist, shelfFill, secsFill, fillColor, widthOf, P, CATS } from './data.js';
import { coverOf, overRows, cutRows, idsOn } from './flow.js';
import { esc, $, $$, toast, history, clone, dialog, drag } from './util.js';
import { topbar, bindNav } from './ui.js';
import { shelfEditor, tray } from './shelves.js';
import { autoFillDialog } from './autofill.js';
import { nav } from './app.js';
import { findEnd, setShelves } from './ends.js';
import { findFixture, aisleItem, setAbove } from './fixtures.js';
import { LOOKS, lookOf, realFixtures, ownHeights, parseLen, fmtLen } from './plan.js';
import { hOf, totalH, moveShelf, setHeight, addShelf, dropShelf, copyHeights, eyeOf } from './heights.js';
import { state } from './data.js';
import { endcapMini } from './ui.js';

// Fixtures drawn as one connected run, like the real ones. Heights in px of the parts around the shelves (same as in css/app.css):
// top edge, base, and the sliding lids above the freezer.
const RUN = { shelves: [6, 20, 0], glass: [14, 14, 0], fridge: [22, 30, 0], counter: [24, 38, 0], freezer: [0, 46, 44] }, LIP = 10;
const EYE = [1, 2]; // 2nd and 3rd shelf from the top. GUESS until real shelf heights arrive.

// Shared: dirty tracking, save, undo, keyboard and the guard used when leaving.
export function editorBase(node, target, label, getObj, setObj) {
  const snapshot = clone(getObj());
  let dirty = false;
  const base = {
    hist: null,
    markDirty() { dirty = true; const d = $('.dirty', node); if (d) d.style.display = ''; const u = $('[data-undo]', node); if (u) u.disabled = !base.hist.size; },
    save(quiet) { persist(); dirty = false; Object.assign(snapshot, clone(getObj())); const d = $('.dirty', node); if (d) d.style.display = 'none'; if (!quiet) toast(`Saved ${label} ✓`); },
    guard(proceed) {
      if (!dirty) return true;
      dialog(`<h2>Save changes to ${esc(label)}?</h2><div class="mut" style="margin-top:6px">You have changes that are not saved yet.</div>
        <div class="foot"><span></span><span class="row"><button class="pill flat" data-x="discard">Discard</button><button class="pill flat" data-x="cancel">Keep editing</button><button class="pill ac" data-x="save">${icon('save')} Save</button></span></div>`, (d, close) => {
        $$('[data-x]', d).forEach(b => b.addEventListener('click', () => {
          close();
          if (b.dataset.x === 'save') { base.save(true); proceed(); }
          if (b.dataset.x === 'discard') { setObj(clone(snapshot)); dirty = false; proceed(); }
        }));
      });
      return false;
    },
    leave() { if (dirty) base.save(true); removeEventListener('keydown', base.key); document.querySelectorAll('.selbar').forEach(x => x.remove()); },
    dirty: () => dirty,
  };
  return base;
}

function keys(base, ed) {
  base.key = e => {
    if (e.target.closest && e.target.closest('input,textarea,[contenteditable=true]')) return;
    if (base.zoomKey && (e.metaKey || e.ctrlKey) && ['+', '=', '-', '_', '0'].includes(e.key)) { e.preventDefault(); base.zoomKey(e.key); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && ed.deleteSelected()) e.preventDefault();
    if ((e.key === '+' || e.key === '=') && ed.facings(1)) e.preventDefault();
    if ((e.key === '-' || e.key === '_') && ed.facings(-1)) e.preventDefault();
    if (e.key === 'ArrowUp' && ed.stack(1)) e.preventDefault();
    if (e.key === 'ArrowDown' && ed.stack(-1)) e.preventDefault();
    if (e.key === 'Escape') { ed.clearSel(); ed.render(); }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); base.hist.undo(); }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); base.save(); }
  };
  addEventListener('keydown', base.key);
}

// One endcap of a store. Regular: its own planogram, in the same editor as an aisle. Promo: the shared design.
const promoTabs = promo => `<div class="seg-tg" role="group" aria-label="Kind of endcap"><button data-kind="regular" class="${promo ? '' : 'on'}">Regular</button><button data-kind="promo" class="${promo ? 'on' : ''}">${icon('tag')} Promo</button></div>`;
function bindPromo(node, st, end, save) {
  $$('[data-kind]', node).forEach(b => b.addEventListener('click', () => {
    const promo = b.dataset.kind === 'promo', rec = end.make();
    if (promo === !!rec.promo) return;
    if (promo) rec.promo = true; else delete rec.promo;
    save();
    toast(promo ? `${end.title} is a promo endcap ✓` : `${end.title} is a regular endcap ✓`);
    nav(`#/store/${st.id}/end/${end.key}`, { force: true, kind: 'stay' });
  }));
}
const toEnd = (st, key) => ({ kind: 'zoom-out', focusFn: m => { const t = m.querySelector(`.ecspot[data-end="${key}"]`); return t && t.getBoundingClientRect(); } });
export function endScreen(node, route) {
  const st = findStore(route.store), end = st && findEnd(st, route.end);
  if (!end) return { redirect: true };
  if (!end.rec || !end.rec.promo) return aisleScreen(node, route);
  const ec = state().endcap, own = end.rec.sides.A[0].shelves.reduce((t, sh) => t + sh.blocks.length, 0);
  node.innerHTML = topbar([['All stores', '#/'], [st.name, `#/store/${st.id}`], [end.title]], promoTabs(true)) + `
  <div class="card promo-card">
    <div class="promo-prev"><div><div class="sign">${esc(ec.sign)}</div>${endcapMini(ec, 230, 400)}</div><div><div class="sign">${esc(ec.sign2 || '')}</div>${endcapMini({ ...ec, shelves: ec.shelves2 || [] }, 230, 400)}</div></div>
    <div class="promo-txt"><div class="mut">${esc(end.title)}</div><h2>Promo endcap</h2>
      <p>This spot holds the shared promo design, <b>${esc(ec.title)}</b>. It is planned once and sent to all ${state().stores.length} stores.</p>
      <button class="pill ac" data-open>${icon('pencil')} Open the promo endcap</button>
      <p class="mut">To plan this spot yourself, press <b>Regular</b> at the top.${own ? ` The ${own} product${own > 1 ? 's' : ''} you had here ${own > 1 ? 'are' : 'is'} kept and will come back.` : ''}</p></div>
  </div>`;
  bindNav(node, nav);
  bindPromo(node, st, end, persist);
  $('[data-open]', node).addEventListener('click', () => nav('#/endcap'));
  $$(`[data-nav="#/store/${st.id}"]`, node).forEach(x => x.addEventListener('click', e => { e.preventDefault(); e.stopImmediatePropagation(); nav(`#/store/${st.id}`, toEnd(st, end.key)); }, true));
  return {};
}

// Category band over each section: the category that takes the most shelf width there.
const CAT_COL = { pasta: '#C9A227', canned: '#B5523B', sauces: '#A8432F', oils: '#6F8F3A', breakfast: '#D08A2E', snacks: '#C46A2B', sweets: '#7A4B3A', drinks: '#3F7C93' };
const CAT_NAME = Object.fromEntries(CATS.map(c => [c[0], c[2]]));
function secCats(sec) {
  const w = {};
  let all = 0;
  sec.shelves.forEach(sh => sh.blocks.forEach(b => { const p = P[b.id]; if (p) { const x = p.w * (b.f || 1); w[p.cat] = (w[p.cat] || 0) + x; all += x; } }));
  const list = Object.entries(w).sort((a, b) => b[1] - a[1]).map(([c, x]) => [c, x / all]);
  const big = list.filter(([, f], i) => i === 0 || f >= .15).slice(0, 3);
  const tot = big.reduce((t, [, f]) => t + f, 0);
  return big.map(([c, f]) => [c, f / tot]);
}

export function aisleScreen(node, route) {
  const st = findStore(route.store);
  if (!st) return { redirect: true };
  const isMd = route.name === 'multideck';
  const isCool = route.name === 'cooler';   // coolers use the same editor: one "section" per glass door
  const end = route.name === 'end' ? findEnd(st, route.end) : null; // one endcap: a single section
  const one = !!end;
  const fx = isMd || isCool ? findFixture(st, route.name, route.no) : null; // one cooler or fridge of the store
  if ((isMd || isCool) && !fx) return { redirect: true };
  if (!isMd && !isCool && !one && !st.aisles[route.aisle - 1]) return { redirect: true };
  const a = isMd || isCool || one ? null : st.aisles[route.aisle - 1];
  const item = a ? aisleItem(st, a.num) : null;
  const look = fx ? fx.look : item && realFixtures(st) ? lookOf(item) : 'shelves', run = look !== 'shelves', ice = look === 'freezer';
  const own = !!a && !run && ownHeights(st); // every section has its own shelf heights
  // The sections of an aisle side or a fridge are one long shelf: products may cross from one into the next.
  // Doors and endcaps keep to themselves.
  const flow = !isCool && !one, joined = run || flow && !own;
  const bare = isMd && !run; // the plain multideck screen has no overview or zoom
  const holder = one ? end.make() : isCool ? st.cooler : isMd ? st.multideck : a;
  const side = isMd || isCool || one ? 'A' : route.side;
  const title = one ? end.title : fx ? fx.title : (a.name || `Aisle ${a.num}`);
  const label = one ? end.title : fx ? fx.title : `${title} · Side ${side}`;
  const U = isCool ? 'Door' : one ? 'Endcap' : 'Section';
  const whatAll = one ? 'this endcap' : fx ? (fx.no ? fx.title : 'the ' + fx.title.toLowerCase()) : `Side ${side}`;
  const VKEY = isCool ? 'planogram.coolerView' : 'planogram.aisleView', ZONES = ['Chilled', 'Dairy', 'Frozen', 'Produce'];
  const secs = fx ? fx.secs : () => holder.sides[side];
  const eye = run && secs().length && secs()[0].shelves.length < 4 ? [] : EYE; // a counter or freezer has no eye-level shelf
  const nShelves = () => { const n = secs().map(s => s.shelves.length), lo = Math.min(...n), hi = Math.max(...n); return own && lo < hi ? `${lo}–${hi}` : n[0]; };
  const zoneOf = () => secs().every(s => s.zone === secs()[0].zone) ? secs()[0].zone : ''; // '' = the doors differ
  if (!secs().length) return { redirect: true }; // this layout has no such shelves (a one-sided aisle, or no cooler)
  // Nothing goes past the end of a shelf: what doesn't fit comes off and is back in the product list.
  // A shelf that is squeezed on purpose stays as it is, and so does an endcap.
  const groups = l => flow ? [l] : l.map(s => [s]);
  const cut = () => { const r = (one ? [] : groups(secs())).map(l => cutRows(l, widthOf)); return { facings: r.reduce((t, x) => t + x.facings, 0), gone: new Set(r.flatMap(x => x.gone)).size }; };
  const cutNote = r => { if (r.facings) toast(`${r.facings} facing${r.facings > 1 ? 's' : ''} didn't fit and came off${r.gone ? `. ${r.gone} product${r.gone > 1 ? 's are' : ' is'} back in the list below` : ''}`); };
  const cutFirst = holder.squeeze ? { facings: 0 } : cut();
  const getAll = isCool ? () => st.cooler.doors : () => holder.sides;
  const setAll = isCool ? v => { st.cooler.doors = v; } : v => { holder.sides = v; if (ice) item.shelves = secs()[0].shelves.length; };
  const base = editorBase(node, holder, label, getAll, setAll);
  const bands = !!a && !isMd && !isCool && !one && !ice;
  const flowDir = () => (holder.flow && holder.flow[side]) || 'ltr';
  const sideTabs = one ? promoTabs(false) : isMd || isCool || !a.sides.B.length ? '' : ['A', 'B'].map(s => `<button class="pill${s === side ? ' ac' : ' dim'}" data-side="${s}">${icon(s === 'A' ? 'panel-left' : 'panel-right')} Side ${s}</button>`).join('');
  node.innerHTML = topbar([['All stores', '#/'], [st.name, `#/store/${st.id}`], [title]],
    `${sideTabs}<button class="pill" data-undo disabled>${icon('undo-2')} Undo</button><button class="pill dk" data-save>${icon('save')} Save <span class="dirty dirty-dot" style="display:none"></span></button>`) + `
  <div class="card ed-card">
    <div class="ed-head"><div class="l"><button class="pill flat" data-map>${icon('map')} Map</button><span class="big">${esc(title)}</span>${one ? `<label class="end-sh mut">4 ft wide · <select data-shelves aria-label="Number of shelves">${[3, 4, 5, 6, 7, 8].map(n => `<option value="${n}"${n === secs()[0].shelves.length ? ' selected' : ''}>${n} shelves</option>`).join('')}</select></label>` : `<span class="mut">${fx ? LOOKS[fx.kind][look] || (isCool ? 'Glass doors' : 'Grab & go fridge') : ice ? `${LOOKS.aisle.freezer} · Side ${side}` : `Side ${side}`} · ${secs().length} ${isCool ? 'door' : 'section'}${secs().length > 1 ? 's' : ''}${ice ? '' : ` · <span class="nsh">${nShelves()}</span> shelves`}</span>${ice ? `<label class="end-sh mut"><select data-above aria-label="Shelves above the freezer">${[...new Set([0, 1, 2, 3, secs()[0].shelves.length - 1])].map(n => `<option value="${n}"${n === secs()[0].shelves.length - 1 ? ' selected' : ''}>${n || 'No'} shel${n === 1 ? 'f' : 'ves'} above</option>`).join('')}</select></label>` : ''}${isCool && fx.no ? `<label class="end-sh mut"><select data-zoneall aria-label="Temperature">${zoneOf() ? '' : '<option selected disabled>Mixed</option>'}${ZONES.map(zn => `<option${zn === zoneOf() ? ' selected' : ''}>${zn}</option>`).join('')}</select></label>` : ''}`}${isMd ? '' : `<button class="pill ac" data-autofill title="Fill the empty space with products not ${isCool ? 'in the cooler' : one ? 'on this endcap' : 'on this aisle'} yet">${icon('wand-sparkles')} Auto-fill</button>`}${bands ? `<button class="pill flat flowbtn" data-shopflow title="Which way shoppers walk past this side. Click to flip.">${icon(flowDir() === 'rtl' ? 'arrow-left' : 'arrow-right')} Shopper flow</button>` : ''}${own ? `<button class="pill flat" data-heights aria-pressed="false" title="Move shelves up and down in each section">${icon('move-vertical')} Shelf heights</button>` : ''}</div><div class="secfills" style="display:flex;gap:16px;font-size:14px"></div><button class="pill flat" data-clrside title="Take every product off ${whatAll}">${icon('eraser')} Clear ${isMd || isCool || one ? 'all' : `Side ${side}`}</button></div>
    ${bare || one ? '' : `<div class="aisle-nav"><div class="seg-tg" role="group" aria-label="View"><button data-view="whole">${run && !a ? 'Whole fixture' : isCool ? 'Whole wall' : 'Whole aisle'}</button><button data-view="close">Close up</button></div><div class="aisle-mm" title="Click or drag to move along${run ? '' : ` the ${isCool ? 'wall' : 'aisle'}`}">${secs().map((s, i) => `<span class="mm-sec" data-mm="${i}">${i + 1}</span>`).join('')}<i class="mm-vp"></i></div><span class="mut aisle-nav-note"></span></div>`}
    <div class="secs${joined ? ` run look-${look}` : isCool ? ' cool' : ''}${flow ? ' flow' : ''}${one ? ' one' : ''}${own ? ' own' : ''}">${secs().map((s, i) => `<div class="sec">${bands ? `<div class="catband" data-band="${i}"></div>` : ''}<div class="h">${isCool ? `<b><span class="dw">Door </span>${i + 1} <span class="secpct" data-pct="${i}"></span></b><span class="secr">${fx.no ? '' : `<select class="zonesel" data-zone="${i}" title="Temperature zone">${ZONES.map(zn => `<option${zn === s.zone ? ' selected' : ''}>${zn}</option>`).join('')}</select>`}<button class="secclr" data-clrsec="${i}" title="Take every product off Door ${i + 1}" aria-label="Clear Door ${i + 1}">${icon('eraser')}</button></span>` : one ? '' : `<b>Section ${i + 1}${flow ? ` <span class="secpct" data-pct="${i}"></span>` : ''}</b><span class="secr">${own ? `<span class="ht-acts"><button class="secclr" data-htadd="${i}" title="Add a shelf to Section ${i + 1}">${icon('plus')} Shelf</button><button class="secclr" data-htcopy="${i}" title="Give every section on this side the shelf heights of Section ${i + 1}">${icon('copy')} Copy to all</button></span>` : ''}<button class="secclr" data-clrsec="${i}" title="Take every product off Section ${i + 1}">${icon('eraser')} Clear</button><span class="mut">${Math.round(s.w)} cm</span></span>`}</div><div class="box"><div class="bay-slot" data-sec="${i}" style="height:100%"></div></div></div>`).join('')}</div>
    ${bare ? '' : `<div class="zoom-ctl aisle-zoom"><button data-z="-1" aria-label="Zoom out" title="Zoom out (Ctrl + scroll)">${icon('minus')}</button><button data-zfit title="Fit the shelves to the screen height">Fit</button><button data-z="1" aria-label="Zoom in" title="Zoom in (Ctrl + scroll)">${icon('plus')}</button></div>`}
  </div>
  <div class="card tray"></div>`;
  bindNav(node, nav);
  let trayCtl = null;
  base.hist = history(getAll, v => { setAll(v); ed.render(); sizeSecs(); if (trayCtl) trayCtl.refresh(); }, () => { base.markDirty(); if (trayCtl) trayCtl.refresh(); });
  const ed = shelfEditor({
    root: node, getSecs: secs, eye: own ? eyeOf : eye, hist: base.hist, squeeze: () => !!holder.squeeze, own, flow,
    shelfLabel: (si, i) => `Drop on ${one ? U : `${U} ${si + 1}`} · ${ice && i === secs()[0].shelves.length - 1 ? 'Freezer' : `Shelf ${i + 1}`}${(own ? eyeOf(secs()[si]) : eye).includes(i) ? ' · eye level' : ''}`,
    onChange: () => {
      if (bands) secs().forEach((s, i) => { const b = $(`[data-band="${i}"]`, node); if (!b) return; const cs = secCats(s); const mb = $(`[data-mm="${i}"]`, node); if (mb) mb.style.background = cs.length ? CAT_COL[cs[0][0]] || '' : ''; b.classList.toggle('empty', !cs.length); const arrow = flowDir() === 'rtl' ? '‹‹' : '››'; b.innerHTML = cs.length ? cs.map(([c, f], j) => `<span class="seg" style="flex:${f};background:${CAT_COL[c] || '#8a7f72'}" title="${esc(CAT_NAME[c] || c)} · about ${Math.round(f * 100)}% of this section"><span>${esc(CAT_NAME[c] || c)}</span>${j === (flowDir() === 'rtl' ? 0 : cs.length - 1) ? `<i>${arrow}</i>` : ''}</span>`).join('') : '<span class="seg"><span>Empty</span></span>'; });
      const fcol = f => f >= 85 ? 'var(--green)' : f >= 40 ? 'var(--amber)' : 'var(--mut)';
      // aisles list each section's fill at the top; coolers and connected runs show it above each door or section
      $('.secfills', node).innerHTML = flow || isCool ? '' : secs().map((s, i) => { const f = secsFill([s]); return `<span>${one ? 'Full' : `Section ${i + 1}`} <b class="fillnum" style="color:${fcol(f)}">${f}%</b></span>`; }).join('');
      const pct = flow ? coverOf(secs(), widthOf) : secs().map(s => secsFill([s]));
      $$('[data-pct]', node).forEach(x => { const f = pct[+x.dataset.pct]; x.textContent = f + '%'; x.style.color = fcol(f); });
      const over = flow ? overRows(secs(), widthOf) : secs().reduce((t, sec) => t + sec.shelves.filter(sh => shelfFill(sh, sec.w) > 100).length, 0);
      if (over || holder.squeeze) $('.secfills', node).insertAdjacentHTML('afterbegin', `<label class="sqz" title="Draw a too-full shelf a little smaller so it fits. Screen only: sizes don't change."><input type="checkbox" data-squeeze${holder.squeeze ? ' checked' : ''}> Squeeze to fit</label>`);
      if (own) drawHeights();
      if (one) $('[data-shelves]', node).value = secs()[0].shelves.length;
      if (ice) { item.shelves = secs()[0].shelves.length; $('[data-above]', node).value = item.shelves - 1; }
      if (trayCtl) trayCtl.refresh();
    },
  });
  // bulk clear: one section or the whole side, after a confirm. Undo brings it all back.
  const clearSecs = (list, what) => {
    const n = list.reduce((t, s) => t + s.shelves.reduce((u, sh) => u + sh.blocks.length, 0), 0);
    if (!n) { toast(`${what} is already empty`); return; }
    dialog(`<h3 style="margin:0 0 8px">Clear ${esc(what)}?</h3><div class="mut">This takes ${n} product${n > 1 ? 's' : ''} off the shelves. You can undo.</div>
      <div class="foot"><span></span><span class="row"><button class="pill flat" data-x>Cancel</button><button class="pill ac" data-ok>${icon('eraser')} Clear</button></span></div>`, (d, close) => {
      $('[data-x]', d).addEventListener('click', close);
      $('[data-ok]', d).addEventListener('click', () => {
        base.hist.push(); list.forEach(s => s.shelves.forEach(sh => { sh.blocks = []; }));
        ed.clearSel(); ed.render(); close(); toast(`${what} cleared. Undo brings it back.`);
      });
    });
  };
  node.addEventListener('click', e => {
    const b = e.target.closest('[data-clrsec],[data-clrside]'); if (!b) return;
    if (b.dataset.clrside != null) clearSecs(secs(), whatAll);
    else clearSecs([secs()[+b.dataset.clrsec]], `${U} ${+b.dataset.clrsec + 1}`);
  });
  node.addEventListener('change', e => {
    const all = e.target.closest('[data-zoneall]');
    if (all) { base.hist.push(); secs().forEach(s => { s.zone = all.value; }); base.markDirty(); return; }
    const zs = e.target.closest('[data-zone]'); if (!zs) return;
    base.hist.push(); secs()[+zs.dataset.zone].zone = zs.value; base.markDirty();
  });
  $('.secfills', node).addEventListener('change', e => {
    if (!e.target.matches('[data-squeeze]')) return;
    if (e.target.checked) holder.squeeze = true; else { base.hist.push(); delete holder.squeeze; cutNote(cut()); }
    base.markDirty(); ed.render();
  });
  // Size each section so products show at true proportions and fill the shelf height, like a real shelf.
  // Sections wider than the screen scroll sideways.
  const secsEl = $('.secs', node);
  let whole = joined || !bare && !one && localStorage.getItem(VKEY) === 'whole';
  let z = 1; // zoom: 1 = shelves fit the screen height (like Fit on the endcap)
  const sizeSecs = () => {
    const box = $('.sec .box', node);
    if (!box) return;
    if (joined) return sizeRun();
    if (own) return sizeOwn();
    secsEl.classList.toggle('whole', whole);
    if (whole) { // every door on screen, at real proportions. 12 px = the door frame, 4 = between doors, 7 = a shelf edge with its gap
      const list = secs(), els = $$('.sec', node), n = list[0].shelves.length, headH = $('.sec .h', node).offsetHeight + 8, shH = list[0].shelves.reduce((t, sh) => t + (sh.h || 34), 0);
      const wide = (secsEl.clientWidth - 4 * (list.length - 1) - 12 * list.length) / list.reduce((t, s) => t + s.w, 0), high = (secsEl.clientHeight - 6 - headH - 12 - 7 * n) / shH, k = Math.min(wide, high);
      els.forEach((el, i) => { el.style.flex = `0 0 ${list[i].w * k + 12}px`; el.style.height = shH * k + 12 + 7 * n + headH + 'px'; });
      secsEl.classList.remove('zoomed'); drawMM(); return;
    }
    const hd = $('.sec .h', node), hdH = hd ? hd.offsetHeight + 8 : 30;
    const fitBoxH = secsEl.clientHeight - 6 - hdH;          // box height when it fits the screen
    const boxH = fitBoxH * z;
    secsEl.classList.toggle('zoomed', z !== 1);
    secs().forEach((s, i) => {
      const n = s.shelves.length;
      const rowPx = (boxH - 20 - 4 * (n - 1)) / n;
      const shH = s.shelves.reduce((t, sh) => t + (sh.h || 34), 0) / n;
      const px = Math.round(s.w * rowPx / shH + 20);
      const min = z >= 1 && !one ? (secsEl.clientWidth - 16 * (secs().length - 1)) / secs().length : 0;
      const el = $$('.sec', node)[i];
      el.style.flex = `0 0 ${Math.max(px, min)}px`;
      el.style.height = z === 1 ? '' : (boxH + hdH) + 'px';
    });
    drawMM();
  };
  // Own shelf heights: one scale for the whole side, so a shelf that is higher in the store is higher here too.
  function sizeOwn() {
    secsEl.classList.toggle('whole', whole);
    secsEl.classList.toggle('zoomed', !whole && z !== 1);
    const list = secs(), hdH = $('.sec .h', node).offsetHeight + 8, extra = s => 26 + 10 * s.shelves.length + hdH; // box, kick plate and shelf edges
    const high = Math.min(...list.map(s => (secsEl.clientHeight - 8 - extra(s)) / totalH(s)));
    const wide = (secsEl.clientWidth - 32) / list.reduce((t, s) => t + s.w, 0);
    const k = Math.max(.3, whole ? Math.min(wide, high) : high * z);
    secsEl.style.setProperty('--k', k);
    $$('.sec', node).forEach((el, i) => { el.style.flex = `0 0 ${list[i].w * k}px`; el.style.height = Math.max(...list.map(s => extra(s) + totalH(s) * k)) + 'px'; });
    drawMM();
  }
  // Shelf heights mode: a typed height on every shelf and a grip to drag it up or down.
  let htOn = false;
  const inch = h => fmtLen(h, 'ft', true);
  function drawHeights() {
    $('.nsh', node).textContent = nShelves();
    secsEl.classList.toggle('hts', htOn);
    if (!htOn) return;
    secs().forEach((sec, si) => {
      const bay = $(`.bay[data-sec="${si}"]`, node), last = sec.shelves.length - 1;
      $$('.shf', bay).forEach((shf, i) => {
        const sh = sec.shelves[i], no = `Section ${si + 1}, shelf ${i + 1}`;
        shf.insertAdjacentHTML('beforeend', `<span class="ht${sh.est ? ' est' : ''}"${sh.est ? ` title="${sh.est === 'photo' ? 'Read off a photo.' : 'Not measured yet.'} Type the real height to confirm it."` : ''}><input placeholder="? in" value="${sh.est === 'none' ? '' : (sh.est ? '~' : '') + inch(hOf(sh))}" aria-label="${no}: height">${i < last && !sh.blocks.length ? `<button data-htdrop aria-label="Take out ${no}" title="Take this shelf out">${icon('x')}</button>` : ''}</span>${i < last ? '<i class="ht-grip" title="Drag to move this shelf"></i>' : ''}`);
        const inp = $('.ht input', shf);
        inp.addEventListener('focus', () => inp.select());
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); });
        inp.addEventListener('change', () => {
          const h = parseLen(inp.value.replace('~', ''), 'ft', true);
          if (!h) { toast('Type a height like 13 in', 'ac'); drawAll(); return; }
          edit(() => { const min = setHeight(sec, i, h); if (min) toast(`The products on this shelf need ${inch(Math.ceil(min / 2.54) * 2.54)}`, 'ac'); return !min; });
        });
        const x = $('[data-htdrop]', shf); if (x) x.addEventListener('click', () => edit(() => dropShelf(sec, i)));
        const g = $('.ht-grip', shf);
        if (g) drag(g, {
          threshold: 1,
          onStart() { g._from = clone(sec.shelves); g.classList.add('on'); },
          onMove(e, dx, dy) {
            sec.shelves = clone(g._from); moveShelf(sec, i, dy / +secsEl.style.getPropertyValue('--k'));
            [i, i + 1].forEach(q => { const el = $$('.shf', bay)[q]; el.style.height = `calc(var(--k) * ${hOf(sec.shelves[q])} * 1px + 10px)`; $('.ht input', el).value = inch(hOf(sec.shelves[q])); });
          },
          onEnd() { const next = sec.shelves; sec.shelves = g._from; edit(() => { sec.shelves = next; return true; }); },
        });
      });
    });
  }
  const drawAll = () => { ed.render(); sizeSecs(); };
  // One change to the shelves, with Undo. fn returns false when nothing changed.
  function edit(fn) {
    const was = clone(holder.sides);
    if (fn() !== false && !holder.squeeze) cutNote(cut());
    if (JSON.stringify(was) !== JSON.stringify(holder.sides)) { const next = clone(holder.sides); holder.sides = was; base.hist.push(); holder.sides = next; }
    drawAll();
  }
  if (own) {
    $('[data-heights]', node).addEventListener('click', e => {
      htOn = !htOn; const b = e.currentTarget; b.classList.toggle('ac', htOn); b.classList.toggle('flat', !htOn); b.setAttribute('aria-pressed', htOn);
      ed.clearSel(); ed.clearBar(); if (htOn && whole) setView('close'); drawAll();
    });
    secsEl.addEventListener('click', e => {
      const add = e.target.closest('[data-htadd]'), copy = e.target.closest('[data-htcopy]');
      if (add) edit(() => addShelf(secs()[+add.dataset.htadd]) || (toast('No space is tall enough for another shelf', 'ac'), false));
      if (copy) edit(() => { const n = copyHeights(secs()[+copy.dataset.htcopy], secs()); toast(n ? `${n} section${n > 1 ? 's' : ''} left as is: the products would not fit` : 'Copied to every section on this side. Undo brings them back.', n ? 'ac' : ''); });
    });
  }
  // A connected run: every section at its real width with no gaps. Zoom 1 shows the whole fixture.
  function sizeRun() {
    whole = z === 1;
    secsEl.classList.toggle('zoomed', !whole);
    const els = $$('.sec', node), [top, base0, lids] = RUN[look], extra = top + base0 + lids, n = secs()[0].shelves.length;
    const shH = secs()[0].shelves.reduce((t, sh) => t + (sh.h || 34), 0) / n, hdH = $('.sec .h', node).offsetHeight + 8;
    const wide = (secsEl.clientWidth - 32) / secs().reduce((t, s) => t + s.w, 0);            // px per cm that fits the width
    const high = ((secsEl.clientHeight - 14 - hdH - extra) / n - LIP) / shH;                 // and the height
    const k = Math.max(.15, Math.min(wide, high)) * z, row = k * shH + LIP;
    secsEl.style.setProperty('--row', row + 'px');
    secsEl.classList.toggle('slim', secs()[0].w * k < 88); // no room for the word Door
    secs().forEach((s, i) => { els[i].style.flex = `0 0 ${s.w * k}px`; els[i].style.height = row * n + extra + hdH + 'px'; });
    drawMM();
  }
  // Mini-map: one block per section, sized like the sections, with a box for the part on screen.
  function drawMM() {
    const mm = $('.aisle-mm', node); if (!mm) return;
    const els = $$('.sec', node), total = secsEl.scrollWidth || 1;
    els.forEach((el, i) => { const b = $(`[data-mm="${i}"]`, mm); if (b) { b.style.flex = `${el.offsetWidth} 1 0`; const f = secsFill([secs()[i]]); b.title = `${U} ${i + 1} · ${f}% full`; } });
    const vp = $('.mm-vp', mm);
    const w = Math.min(1, secsEl.clientWidth / total), l = secsEl.scrollLeft / total;
    vp.style.left = (l * 100) + '%'; vp.style.width = (w * 100) + '%';
    mm.classList.toggle('all', w > .995);
    $$('[data-view]', node).forEach(b => b.classList.toggle('on', (b.dataset.view === 'whole') === whole));
    const note = $('.aisle-nav-note', node);
    if (note) note.textContent = w > .995 ? `All ${secs().length} ${isCool ? 'doors' : 'sections'} on screen · click one to zoom in` : joined ? 'Click or drag here to move along' : `Click or drag on the map to move along the ${isCool ? 'wall' : 'aisle'}`;
  }
  function setView(v) {
    whole = v === 'whole';
    if (whole) { z = 1; drawZ(); } else if (joined && z === 1) { z = 2; drawZ(); }
    if (!joined) try { localStorage.setItem(VKEY, whole ? 'whole' : 'close'); } catch (e) {}
    ed.clearBar(); sizeSecs(); requestAnimationFrame(() => { sizeSecs(); drawMM(); });
  }
  function scrollToFrac(f, smooth) {
    const target = f * secsEl.scrollWidth - secsEl.clientWidth / 2;
    secsEl.scrollTo({ left: Math.max(0, target), behavior: smooth ? 'smooth' : 'auto' });
  }
  // ---------- zoom (Ctrl + scroll or -/Fit/+), same as the endcap screen ----------
  function drawZ() { const b = $('[data-zfit]', node); if (b) b.textContent = z === 1 ? 'Fit' : Math.round(z * 100) + '%'; }
  function applyZoom(nz, cx, cy) {
    if (bare) return;
    nz = Math.max(.4, Math.min(4, nz));
    if (Math.abs(nz - 1) < .03) nz = 1;
    ed.clearBar();
    const r = secsEl.getBoundingClientRect();
    if (cx == null) { cx = r.left + secsEl.clientWidth / 2; cy = r.top + secsEl.clientHeight / 2; }
    if (whole) {   // zooming from the whole-aisle view starts from the close-up view
      whole = false;
      if (!joined) try { localStorage.setItem(VKEY, 'close'); } catch (e) {}
    }
    const fx = (secsEl.scrollLeft + cx - r.left) / (secsEl.scrollWidth || 1);
    const fy = (secsEl.scrollTop + cy - r.top) / (secsEl.scrollHeight || 1);
    z = nz; sizeSecs();
    secsEl.scrollLeft = fx * secsEl.scrollWidth - (cx - r.left);
    secsEl.scrollTop = fy * secsEl.scrollHeight - (cy - r.top);
    drawZ(); drawMM();
  }
  const zoomBy = (f, cx, cy) => applyZoom(z * f, cx, cy);
  base.zoomKey = bare ? null : k => { if (k === '0') applyZoom(1); else zoomBy(k === '-' || k === '_' ? .8 : 1.25); };
  const onWheel = e => {
    if (bare || (!e.ctrlKey && !e.metaKey)) return;
    e.preventDefault(); // stop the browser zooming the whole page
    const r = secsEl.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    zoomBy(Math.exp(-e.deltaY * (e.deltaMode === 1 ? .05 : .0025)), inside ? e.clientX : null, inside ? e.clientY : null);
  };
  addEventListener('wheel', onWheel, { passive: false });
  $$('[data-z]', node).forEach(b => b.addEventListener('click', () => zoomBy(+b.dataset.z > 0 ? 1.25 : .8)));
  const zf = $('[data-zfit]', node); if (zf) zf.addEventListener('click', () => applyZoom(1));
  // hold and drag an empty spot (or use the middle mouse button) to move around when zoomed in
  secsEl.addEventListener('pointerdown', e => {
    if (bare || (e.button !== 0 && e.button !== 1) || e.target.closest('.blk,.it,button,.selbar,.ht')) return;
    if (e.button === 0 && e.target.closest('.shf') && z <= 1) return;
    if (e.button === 1) e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY, l0 = secsEl.scrollLeft, t0 = secsEl.scrollTop;
    let moved = false;
    const mv = ev => { if (!moved && Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) <= 4) return; moved = true; secsEl.classList.add('panning'); secsEl.scrollLeft = l0 - (ev.clientX - x0); secsEl.scrollTop = t0 - (ev.clientY - y0); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); secsEl.classList.remove('panning'); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
  sizeSecs();
  requestAnimationFrame(() => requestAnimationFrame(sizeSecs));
  setTimeout(sizeSecs, 600);
  addEventListener('resize', sizeSecs);
  secsEl.addEventListener('scroll', () => { ed.clearBar(); drawMM(); }, { passive: true });
  $$('[data-view]', node).forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
  const mmEl = $('.aisle-mm', node);
  if (mmEl) {
    const fracAt = e => { const r = mmEl.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); };
    mmEl.addEventListener('pointerdown', e => {
      e.preventDefault();
      const secI = e.target.closest('[data-mm]') ? +e.target.closest('[data-mm]').dataset.mm : null;
      if (whole && secI != null) {   // in whole-aisle view, clicking a section zooms in on it
        setView('close');
        requestAnimationFrame(() => requestAnimationFrame(() => { const el = $$('.sec', node)[secI]; secsEl.scrollTo({ left: el.offsetLeft - secsEl.offsetLeft - 8, behavior: 'smooth' }); }));
        return;
      }
      scrollToFrac(fracAt(e), true);
      mmEl.setPointerCapture(e.pointerId);
      const mv = ev => scrollToFrac(fracAt(ev), false);
      const up = () => { mmEl.removeEventListener('pointermove', mv); mmEl.removeEventListener('pointerup', up); };
      mmEl.addEventListener('pointermove', mv); mmEl.addEventListener('pointerup', up);
    });
  }
  // In whole-aisle view, a double-click on a section zooms in on it.
  secsEl.addEventListener('dblclick', e => {
    if (!whole) return; const sec = e.target.closest('.sec'); if (!sec || e.target.closest('.blk')) return;
    const i = $$('.sec', node).indexOf(sec); setView('close');
    requestAnimationFrame(() => requestAnimationFrame(() => { const el = $$('.sec', node)[i]; secsEl.scrollTo({ left: el.offsetLeft - secsEl.offsetLeft - 8, behavior: 'smooth' }); }));
  });
  const leave0 = base.leave;
  base.leave = () => { removeEventListener('resize', sizeSecs); removeEventListener('wheel', onWheel); leave0(); };
  ed.render(true);
  setTimeout(() => { if (node.isConnected) cutNote(cutFirst); }, 500);
  // Products already on this aisle (either side) are hidden from the tray, and come back once removed.
  // Products already on ANY aisle of this store (either side) are hidden from the tray, and come back once removed.
  // An endcap hides only what is on it: its products usually have a home on an aisle too.
  const placedIds = () => new Set(one ? secs().flatMap(s => s.shelves.flatMap(sh => sh.blocks.map(b => b.id))) : (isCool ? st.cooler.doors.map(d => [d]) : st.aisles.flatMap(al => Object.values(al.sides))).flatMap(l => idsOn(l, widthOf)));
  trayCtl = tray($('.tray', node), id => ed.dragProduct(id, null), isMd ? {} : { placed: placedIds });
  keys(base, ed);
  const afb = $('[data-autofill]', node); if (afb) afb.addEventListener('click', () => autoFillDialog(one ? { holder, side, label: 'this endcap', where: 'on this endcap', defCats: [], hist: base.hist, onDone: () => { ed.render(); if (trayCtl) trayCtl.refresh(); sizeSecs(); } } : isCool ? { flow, holder: { sides: { A: secs() } }, aisles: [{ sides: { A: st.cooler.doors.filter(d => !secs().includes(d)) } }], side: 'A', label: whatAll, where: 'in the cooler', defCats: ['drinks'], hist: base.hist, onDone: () => { ed.render(); if (trayCtl) trayCtl.refresh(); sizeSecs(); } } : { flow, holder, side, aisles: st.aisles, hist: base.hist, onDone: () => { ed.render(); if (trayCtl) trayCtl.refresh(); sizeSecs(); } }));
  const sfb = $('[data-shopflow]', node);
  if (sfb) sfb.addEventListener('click', () => { holder.flow = Object.assign({}, holder.flow, { [side]: flowDir() === 'rtl' ? 'ltr' : 'rtl' }); base.markDirty(); sfb.innerHTML = `${icon(flowDir() === 'rtl' ? 'arrow-left' : 'arrow-right')} Shopper flow`; ed.render(); });
  $('[data-undo]', node).addEventListener('click', () => base.hist.undo());
  $('[data-save]', node).addEventListener('click', () => base.save());
  if (one) {
    bindPromo(node, st, end, () => base.save(true));
    $('[data-shelves]', node).addEventListener('change', e => {
      const n = +e.target.value, was = clone(holder.sides);
      if (!setShelves(holder, n)) { e.target.value = secs()[0].shelves.length; toast('Take the products off the bottom shelves first', 'ac'); return; }
      const next = holder.sides; holder.sides = was; base.hist.push(); holder.sides = next; // so Undo brings the old shelves back
      ed.render(); sizeSecs();
    });
  }
  const ab = $('[data-above]', node);
  if (ab) ab.addEventListener('change', () => {
    const was = clone(holder.sides);
    if (!setAbove(holder, +ab.value)) { ab.value = secs()[0].shelves.length - 1; toast('Take the products off the top shelf first, on both sides', 'ac'); return; }
    const next = holder.sides; holder.sides = was; base.hist.push(); holder.sides = next; // so Undo brings the old shelves back
    ed.render(); sizeSecs();
  });
  $$('[data-side]', node).forEach(b => b.addEventListener('click', () => { if (b.dataset.side !== side) nav(`#/store/${st.id}/aisle/${a.num}/${b.dataset.side}`, { force: true }); }));
  const backToMap = e => {
    e && e.preventDefault();
    if (one) { nav(`#/store/${st.id}`, toEnd(st, end.key)); return; }
    nav(`#/store/${st.id}`, { kind: 'zoom-out', focusFn: m => { const t = fx ? m.querySelector(`.zone[data-go="${fx.kind}"]${fx.no ? `[data-no="${fx.no}"]` : ''} rect`) : m.querySelector(`[data-aisle="${a.num}"] .hit[data-side="${side}"]`); return t && t.getBoundingClientRect(); } });
  };
  $('[data-map]', node).addEventListener('click', backToMap);
  $$(`[data-nav="#/store/${st.id}"]`, node).forEach(x => x.addEventListener('click', e => { e.stopImmediatePropagation(); backToMap(e); }, true));
  return base;
}

export function coolerScreen(node, route) {
  const st = findStore(route.store);
  if (!st) return { redirect: true };
  const doors = st.cooler.doors;
  const PAGE = 5;
  let page = 0, sel = 0;
  const base = editorBase(node, st.cooler, 'Cooler wall', () => st.cooler.doors, v => { st.cooler.doors = v; });
  node.innerHTML = topbar([['All stores', '#/'], [st.name, `#/store/${st.id}`], ['Cooler wall']],
    `<button class="pill" data-prev aria-label="Previous doors">${icon('arrow-left')}</button><button class="pill" data-next></button><button class="pill" data-undo disabled>${icon('undo-2')} Undo</button><button class="pill dk" data-save>${icon('save')} Save <span class="dirty dirty-dot" style="display:none"></span></button>`) + `
  <div class="card cool-card">
    <div class="ed-head"><div class="l"><button class="pill flat" data-map>${icon('map')} Map</button><span class="big">Cooler wall</span><span class="mut">Glass doors · 5 shelves each</span></div></div>
    <div class="doors"></div>
  </div>
  <div class="card cool-side"></div>
  <div class="card tray"></div>`;
  bindNav(node, nav);
  const secs = () => st.cooler.doors;
  base.hist = history(() => st.cooler.doors, v => { st.cooler.doors = v; ed.render(); }, () => base.markDirty());
  const drawDoors = () => {
    const from = page * PAGE, to = Math.min(doors.length, from + PAGE);
    $('.doors', node).innerHTML = Array.from({ length: PAGE }, (_, k) => {
      const i = from + k;
      if (i >= doors.length) return `<div style="flex:1"></div>`;
      return `<div class="door${i === sel ? ' sel' : ''}" data-door="${i}"><div class="bay-slot" data-sec="${i}" style="flex:1;min-height:0;display:flex;flex-direction:column"></div><div class="handle"></div><div class="lbl">Door ${i + 1}</div></div>`;
    }).join('');
    $('[data-next]', node).innerHTML = `${icon('door-open')} Doors ${from + 1}–${to} of ${doors.length} ${icon('arrow-right')}`;
    $('[data-prev]', node).disabled = page === 0;
    $('[data-next]', node).disabled = to >= doors.length;
    $$('.door', node).forEach(d => d.addEventListener('click', e => { if (e.target.closest('.blk')) return; sel = +d.dataset.door; $$('.door', node).forEach(x => x.classList.toggle('sel', x === d)); side(); }));
    $$('.bay-slot .bay', node).forEach(b => b.style.flex = '1');
  };
  const side = () => {
    const d = st.cooler.doors[sel];
    const prods = d.shelves.reduce((t, sh) => t + sh.blocks.length, 0);
    const f = secsFill([d]);
    const recent = [...new Set(st.cooler.doors.flatMap(x => x.shelves.flatMap(sh => sh.blocks.map(b => b.id))))].slice(0, 9);
    $('.cool-side', node).innerHTML = `<div class="mut" style="font-size:13px">Selected door</div><div style="font-size:24px;font-weight:600;margin:2px 0 16px">Door ${sel + 1}</div>
      <div class="kv"><span class="mut">Shelves</span><b>${d.shelves.length}</b></div>
      <div class="kv"><span class="mut">Products</span><b>${prods}</b></div>
      <div class="kv"><span class="mut">Fill</span><b style="color:${fillColor(f)}">${f}%</b></div>
      <div class="kv"><span class="mut">Temperature zone</span><select data-zone>${['Chilled', 'Dairy', 'Frozen', 'Produce'].map(z => `<option${z === d.zone ? ' selected' : ''}>${z}</option>`).join('')}</select></div>
      <div class="kv"><span class="mut">Door width</span><b>${Math.round(d.w)} cm</b></div>
      ${recent.length ? `<div class="mut" style="font-size:13px;margin:22px 0 10px">Used in this cooler</div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">${recent.map(id => `<div style="background:var(--paper);border-radius:12px;padding:6px" title="${esc(P[id].name)}"><img src="${P[id].src}" alt="" style="width:100%;height:60px;object-fit:contain"></div>`).join('')}</div>` : `<div class="mut" style="font-size:13px;margin-top:22px">This cooler is empty in the old planner export. Drag drinks or dairy from the tray onto a door.</div>`}`;
    $('[data-zone]', node).addEventListener('change', e => { base.hist.push(); d.zone = e.target.value; base.markDirty(); });
  };
  const ed = shelfEditor({
    root: node, getSecs: secs, eye: EYE, hist: base.hist,
    shelfLabel: (si, i) => `Drop on Door ${si + 1} · Shelf ${i + 1}`,
    onChange: () => { $$('.bay-slot .bay', node).forEach(b => b.style.flex = '1'); side(); },
  });
  const show = stagger => { drawDoors(); ed.render(stagger); };
  show(true);
  tray($('.tray', node), id => ed.dragProduct(id, null));
  keys(base, ed);
  $('[data-prev]', node).addEventListener('click', () => { page = Math.max(0, page - 1); sel = page * PAGE; show(true); });
  $('[data-next]', node).addEventListener('click', () => { page++; sel = page * PAGE; show(true); });
  $('[data-undo]', node).addEventListener('click', () => base.hist.undo());
  $('[data-save]', node).addEventListener('click', () => base.save());
  const backToMap = e => { e && e.preventDefault(); nav(`#/store/${st.id}`, { kind: 'zoom-out', focusFn: m => { const t = m.querySelector('[data-go="cooler"] rect'); return t && t.getBoundingClientRect(); } }); };
  $('[data-map]', node).addEventListener('click', backToMap);
  $$(`[data-nav="#/store/${st.id}"]`, node).forEach(x => x.addEventListener('click', e => { e.stopImmediatePropagation(); backToMap(e); }, true));
  return base;
}
