import { icon } from './icons.js';
// Aisle (one side), multideck and cooler editors.
import { findStore, persist, shelfFill, secsFill, fillColor, widthOf, P, PIDS, goodsReady, goodsState } from './data.js';
import { choices, scopeOf, goodsFor, fits, DRINK_CATS, SCOPE_NAME } from './goods.js';
import { showNotCarried } from './items.js';
import { coverOf, overRows, cutRows, wideOf } from './flow.js';
import { esc, $, $$, toast, history, clone, dialog, drag, flowZoom, wheelZoom, setUndo } from './util.js';
import { can } from './access.js';
import { deniedScreen } from './look.js';
import { topbar, bindNav, askSave } from './ui.js';
import { saved } from './storage.js';
import { shelfEditor, tray } from './shelves.js';
import { betterPanel } from './better.js';
import { RUN, LIP } from './placed.js';
import { autoFillDialog, autoFillHelp } from './autofill.js';
import { sendPlanDialog } from './plansend.js';
import { nav } from './app.js';
import { q } from './planhelp.js';
import { findEnd, setShelves, COLD } from './ends.js';
import { findFixture, placedIn, aisleItem, setAbove } from './fixtures.js';
import { spotsOf } from './finder.js';
import { findIsland, sideIcon, sideNames, STEPS } from './islands.js';
import { iceCode, LOOKS, OPEN_TOP, openTop, lookOf, dryDepth, isBend, runOf, parseLen, fmtLen } from './plan.js';
import { hOf, totalH, moveShelf, setHeight, addShelf, dropShelf, copyHeights, eyeOf } from './heights.js';
import { state } from './data.js';
import { endcapMini } from './ui.js';

const EYE = [1, 2]; // 2nd and 3rd shelf from the top. GUESS until real shelf heights arrive.

// Shared: dirty tracking, save, undo, keyboard and the guard used when leaving.
export function editorBase(node, target, label, getObj, setObj) {
  const snapshot = clone(getObj());
  let dirty = false;
  const base = {
    hist: null,
    markDirty() { dirty = true; const d = $('.dirty', node); if (d) d.style.display = ''; const u = $('[data-undo]', node); if (u) setUndo(u, base.hist.size); },
    save(quiet, said = `Saved ${label} ✓`) { persist(); dirty = false; Object.assign(snapshot, clone(getObj())); const d = $('.dirty', node); if (d) d.style.display = 'none'; if (!quiet) saved().then(ok => { if (ok) toast(said); }); }, // when it did not work, js/app.js says so
    guard(proceed) {
      if (!dirty) return true;
      askSave(label, () => base.save(true), () => { setObj(clone(snapshot)); dirty = false; }, proceed);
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
export function endScreen(node, route, ctx) {
  const st = findStore(route.store), end = st && findEnd(st, route.end);
  if (!end) return { redirect: true };
  if (!end.rec || !end.rec.promo) return aisleScreen(node, route, ctx);
  if (!can('endcap')) return deniedScreen('Endcaps, and this spot holds the promo endcap')(node, route);
  const ec = state().endcap, own = end.rec.sides.A[0].shelves.reduce((t, sh) => t + sh.blocks.length, 0);
  node.innerHTML = topbar([['Planogram', '#/plans'], [st.name, `#/store/${st.id}`], [end.title]], promoTabs(true)) + `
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
  $$(`[data-nav="#/store/${st.id}"],[data-back]`, node).forEach(x => x.addEventListener('click', e => { e.preventDefault(); e.stopImmediatePropagation(); nav(`#/store/${st.id}`, toEnd(st, end.key)); }, true));
  return {};
}

const marks = { kinds: false, no: false }; // the switches over the shelves: stay as they were too
let hideProds = false; // the arrow on the products: stays as it was while going from shelf to shelf
const DROP = 230; // px the products move down (css: .ed-card)
export function aisleScreen(node, route, ctx = {}) { // ctx.find: a product to point out, picked in the search on the store map
  const st = findStore(route.store);
  if (!st) return { redirect: true };
  const isMd = route.name === 'multideck';
  const isCool = route.name === 'cooler';   // coolers use the same editor: one "section" per glass door
  const end = route.name === 'end' ? findEnd(st, route.end) : null; // one endcap: a single section
  const isle = route.name === 'island' ? findIsland(st, route.id) : null; // the cheese island or the bakery: steps on all four sides
  if (route.name === 'island' && !isle) return { redirect: true };
  const one = !!end || !!isle, cold = !!end && end.cold, iceEnd = !!end && end.ice; // cold: an open cooler. iceEnd: the freezer across the end of a frozen island
  const plain = one && !isle && !cold && !iceEnd; // an endcap with shelves, regular or promo
  const fx = isMd || isCool ? findFixture(st, route.name, route.no) : null; // one cooler or fridge of the store
  if ((isMd || isCool) && !fx) return { redirect: true };
  if (!isMd && !isCool && !one && !st.aisles[route.aisle - 1]) return { redirect: true };
  const a = isMd || isCool || one ? null : st.aisles[route.aisle - 1];
  const item = a ? aisleItem(st, a.num) : null;
  const inRun = item ? runOf(st.plan, item) : [], bends = inRun.length > 1 ? inRun.flatMap(o => Array(o.n).fill(isBend(o))) : []; // which sections go around a corner
  // A frozen island and the cheese island hold cold items with dry shelves on top. The cheese island shows one of the two at a time.
  // A frozen island shows both: `dry` is the part being filled, picked with the buttons or by clicking a shelf.
  const ice = !!item && lookOf(item) === 'freezer', split = ice ? a.sides.A[0].shelves.length > 1 : !!isle && isle.look === 'cheese';
  const both = ice && split;
  let dry = split && route.part === 'dry';
  const look = fx ? fx.look : iceEnd ? 'freezer' : item ? lookOf(item) : 'shelves', run = look !== 'shelves', frost = look === 'freezer', open = frost && (iceEnd ? end.open : openTop(item)), iceName = open ? OPEN_TOP : LOOKS.aisle.freezer; // open: no lids
  const step = isle && STEPS[isle.look];
  const own = cold || !!isle || !!a && !ice; // every section has its own shelf heights
  // The sections of an aisle side or a fridge are one long shelf: products may cross from one into the next.
  // Doors and endcaps keep to themselves.
  const flow = !isCool && (!one || iceEnd), joined = run || flow && !own;
  const holder = isle ? isle.make() : one ? end.make() : isCool ? st.cooler : isMd ? st.multideck : a;
  const side = isle ? route.side : isMd || isCool || one ? 'A' : route.side, face = isle ? sideNames(isle.it)[side] : '';
  const title = isle ? isle.title : one ? end.title : fx ? fx.title : (a.name || `Aisle ${a.num}`);
  const label = isle ? `${title} · ${face}${dry ? ' · dry' : ''}` : one ? end.title : fx ? fx.title : `${title} · Side ${side}`;
  const U = isCool ? 'Door' : isle ? face : iceEnd ? 'End unit' : one ? 'Endcap' : ice ? 'Unit' : 'Section';
  const unit = i => ice ? iceCode(st.plan, item, side, i + 1) : `${U} ${i + 1}`; // a frozen island's units have the codes of the map
  const dryUnit = i => `${a.num}${side}-${String(i + 1).padStart(2, '0')}`; // the dry shelves over it: the code of an aisle section
  // A name typed over "Section 1", for the person planning. Kept on the section itself, so not on the copies partOf makes.
  const named = i => (fx ? fx.secs() : holder.sides[side])[i], called = i => unit(i) + (named(i).name ? ` · ${named(i).name}` : '');
  const nameBox = i => { const ph = bends[i] ? `${i + 1} · Corner` : unit(i); return `<input class="secname" data-name="${i}" data-ph="${ph}" placeholder="${ph}" maxlength="40" autocomplete="off" spellcheck="false" aria-label="Name of ${unit(i)}">`; };
  const drawNames = () => $$('.secname', node).forEach(x => { const i = +x.dataset.name, v = named(i).name || ''; x.value = v; x.size = Math.max(1, (v || x.placeholder).length); x.title = `${called(i)}. Click to ${v ? 'change the' : 'type a'} name`; });
  const whatAll = () => split ? `${dry ? 'the dry shelves' : isle ? 'the cooler' : 'the freezers'} on ${isle ? 'the ' + face.toLowerCase() : 'Side ' + side}` : isle ? `the ${face.toLowerCase()}` : iceEnd ? 'this end unit' : one ? 'this endcap' : fx ? (fx.no ? fx.title : 'the ' + fx.title.toLowerCase()) : `Side ${side}`;
  const VKEY = isCool ? 'planogram.coolerView' : 'planogram.aisleView', ZONES = ['Chilled', 'Dairy', 'Frozen', 'Produce'];
  let htOn = false; // Shelf heights is on: then every shelf shows
  const isDry = (sh, i, l) => (ice ? i < l.length - 1 : !!sh.dry);
  const partOf = (l, d = dry) => l.map(s => { const shelves = s.shelves.filter((sh, i, q) => isDry(sh, i, q) === d); return { ...s, ...(ice && d && shelves[0].w ? { w: shelves[0].w } : {}), shelves }; }); // the dry shelves over a freezer can be longer or shorter than it
  const secs = fx ? fx.secs : () => split && !both && !htOn ? partOf(holder.sides[side]) : holder.sides[side];
  const toFill = () => both ? partOf(holder.sides[side]) : secs();
  // GUESS: the shelves are this much less deep than the fixture (its back, and a cooler's doors and machinery).
  const shelfDepth = i => isle ? step.dep : iceEnd ? holder.sides.A[0].w / 2 - 5 : cold ? Math.max(20, end.dep - COLD.back) : fx ? Math.min(61, (fx.it ? fx.it.dep : 91) - 20) : one ? 56 : item ? (both && i < above() ? dryDepth(item) : item.dep) / (item.sides === 1 ? 1 : 2) - 5 : 56;
  const eyes = s => isle && dry && !htOn ? [] : eyeOf(s, cold ? COLD.deck : isle ? step.base : undefined);
  const eye = run && secs().length && secs()[0].shelves.length < 4 ? [] : EYE; // a counter or freezer has no eye-level shelf
  const nShelves = () => { const n = secs().map(s => s.shelves.length), lo = Math.min(...n), hi = Math.max(...n); return own && lo < hi ? `${lo}–${hi}` : n[0]; };
  // Dry, Cooler or Frozen, picked by hand. It sits on the layout's fixture, or on the planogram in a store without a layout.
  const it0 = item || fx && fx.it, pickable = !one && !split && (!!a || isMd || !!it0), picked = () => it0 && it0.goods || a && a.goods || isMd && holder.goods || '';
  if (!secs().length) return { redirect: true }; // this layout has no such shelves (a one-sided aisle, or no cooler)
  // Nothing goes past the end of a shelf: what doesn't fit comes off and is back in the product list.
  // A shelf that is squeezed on purpose stays as it is, and so does an endcap.
  const groups = l => flow ? [l] : l.map(s => [s]);
  const cut = () => { const r = (one ? [] : groups(secs())).map(l => cutRows(l, widthOf)); return { facings: r.reduce((t, x) => t + x.facings, 0), gone: new Set(r.flatMap(x => x.gone)).size }; };
  const cutNote = r => { if (r.facings) toast(`${r.facings} facing${r.facings > 1 ? 's' : ''} didn't fit and came off${r.gone ? `. ${r.gone} product${r.gone > 1 ? 's are' : ' is'} back in the list below` : ''}`); };
  const cutFirst = holder.squeeze ? { facings: 0 } : cut();
  const getAll = isCool ? () => st.cooler.doors : () => holder.sides;
  const setAll = isCool ? v => { st.cooler.doors = v; } : v => { holder.sides = v; if (ice) item.shelves = holder.sides[side][0].shelves.length; };
  const above = () => holder.sides[side][0].shelves.length - 1; // shelves over the freezer
  const at = (s, part) => `#/store/${st.id}/${isle ? `island/${isle.id}` : `aisle/${a.num}`}/${s}${part ? '/' + part : ''}`;
  const goPart = part => nav(at(side, part), { force: true, kind: 'stay' }); // what was changed is saved on the way
  const allAisles = () => st.aisles.flatMap(al => Object.values(al.sides).flat());
  const base = editorBase(node, holder, label, getAll, setAll);
  const clrWhat = () => (dry ? 'the dry shelves' : isle ? 'the cooler' : 'the freezers');
  const partTabs = split ? `<div class="seg-tg part-tg" role="group" aria-label="Which shelves"><button data-part="" class="${dry ? '' : 'on'}" aria-pressed="${!dry}">${icon('snowflake')} ${ice ? 'Freezer <span data-kindpct="0"></span>' : 'Cheese'}</button><button data-part="dry" class="${dry ? 'on' : ''}" aria-pressed="${dry}">${ice ? icon('shopping-bag') + ' Dry <span data-kindpct="1"></span>' : 'Dry on top'}</button></div>` : '';
  const sideTabs = isle || cold || iceEnd ? '' : one ? promoTabs(false) : isMd || isCool || !a.sides.B.length ? '' : `<div class="seg-tg" role="group" aria-label="Side of the aisle">${['A', 'B'].map(s => `<button data-side="${s}" class="${s === side ? 'on' : ''}" aria-pressed="${s === side}">${icon(s === 'A' ? 'panel-left' : 'panel-right')} Side ${s}</button>`).join('')}</div>`;
  const switches = `<span class="marks"><button class="sw-row" role="switch" data-mark="kinds" title="Name the category under the products, on the edge of every shelf"><i class="sw-tg"></i>Categories</button><button class="sw-row" role="switch" data-mark="no" title="Highlight the products on these shelves that this store doesn't carry" hidden><i class="sw-tg"></i>Not carried here <b></b></button>${q('pl-marks')}</span>`;
  node.innerHTML = topbar([['Planogram', '#/plans'], [st.name, `#/store/${st.id}`], [title]],
    `${partTabs}${sideTabs}<button class="pill" data-better aria-pressed="false" aria-label="Suggestions" title="What a planogram designer would change here, by sales">${icon('lightbulb')}<span> Suggestions</span></button><button class="pill" data-undo disabled title="Nothing to undo yet" aria-label="Undo">${icon('undo-2')}<span> Undo</span></button><button class="pill" data-send title="See the PDF the store will get, then email it" aria-label="Preview and send">${icon('send')}<span> Preview &amp; send</span></button><button class="pill dk" data-save>${icon('save')} Save <span class="dirty dirty-dot" style="display:none"></span></button>`) + `
  <div class="card ed-card">
    <div class="ed-head"><div class="l"><span class="big" title="${esc(title)}">${esc(title)}</span>${pickable ? `<div class="seg-tg" role="group" aria-label="Items for this shelf">${goodsFor(a ? 'aisle' : fx.kind).map(([g, l]) => `<button data-goods="${g}" title="Show only ${SCOPE_NAME[g]}">${l}</button>`).join('')}</div>` : ''}${cold ? `<span class="mut">${fmtLen(Math.round(secs()[0].w / 2.54) * 2.54)} wide, about <span class="tall"></span> tall · <span class="nsh">${nShelves()}</span> shelves</span>` : isle ? `<span class="mut">${face} · ${fmtLen(Math.round(secs()[0].w / 2.54) * 2.54)} wide · <span class="nsh">${dry ? '' : nShelves()}</span> ${dry ? 'dry shelf on top' : isle.look === 'cheese' ? 'cooler levels' : 'wooden steps'}</span>` : iceEnd ? `<span class="mut">${iceName}, ${fmtLen(Math.round(secs()[0].w / 2.54) * 2.54)} wide, turned sideways</span>` : one ? `<label class="end-sh mut">4 ft wide · <select data-shelves aria-label="Number of shelves">${[3, 4, 5, 6, 7, 8].map(n => `<option value="${n}"${n === secs()[0].shelves.length ? ' selected' : ''}>${n} shelves</option>`).join('')}</select></label>` : `<span class="mut">${fx ? LOOKS[fx.kind][look] || (isCool ? 'Glass doors' : 'Grab & go fridge') : ice ? `${iceName}${both ? ', dry on top' : ''} · Side ${side}` : `Side ${side}`} · ${secs().length} ${isCool ? 'door' : ice ? 'unit' : 'section'}${secs().length > 1 ? 's' : ''}${ice ? '' : ` · <span class="nsh">${nShelves()}</span> shelves`}</span>${ice ? `<label class="end-sh mut"><select data-above aria-label="Shelves above the freezer">${[...new Set([0, 1, 2, 3, above()])].map(n => `<option value="${n}"${n === above() ? ' selected' : ''}>${n || 'No'} shel${n === 1 ? 'f' : 'ves'} above</option>`).join('')}</select></label>` : ''}`}${own ? `<button class="pill flat" data-heights aria-pressed="false" title="Move shelves up and down in each section">${icon('move-vertical')} Shelf heights</button>` : ''}</div><div class="secfills" style="display:flex;gap:16px;font-size:14px"></div><div class="r"><button class="pill quiet" data-more title="Clear${plain ? '' : ', copy to a store'}">${icon('ellipsis')} More</button><div class="card ed-more" popover>${plain ? '' : `<button class="pill quiet" data-copyto title="Copy this planogram to another store, made to fit its shelves">${icon('copy')} Copy to a store</button>`}<button class="pill danger quiet" data-clrside title="Take every product off ${whatAll()}">${icon('eraser')} ${split ? `<span data-clrwhat>Clear ${clrWhat()}</span>` : 'Clear ' + ( isle ? 'this side' : isMd || isCool || one ? 'all' : `Side ${side}`)}</button></div><button class="pill soft" data-autofill title="Fill the empty space with products not ${fx ? 'in the cooler' : isle || iceEnd || ice ? 'on a shelf in this store' : one ? 'on this endcap' : 'on this aisle'} yet">${icon('wand-sparkles')} Auto-fill</button><button class="af-q" data-afhelp title="How does Auto-fill decide?" aria-label="How does Auto-fill decide?">${icon('circle-help')}</button></div></div>
    ${isle ? `<div class="aisle-nav"><div class="seg-tg side-tg" role="group" aria-label="Side of the island">${Object.entries(sideNames(isle.it)).map(([s, l]) => `<button data-side="${s}" class="${s === side ? 'on' : ''}" aria-pressed="${s === side}">${sideIcon(isle.it, s)} ${l} <b data-sidepct="${s}"></b></button>`).join('')}</div><span class="mut aisle-nav-note">4 sides, each with its own items</span>${switches}</div>` : ''}
    ${one ? (isle ? '' : `<div class="aisle-nav">${switches}</div>`) : `<div class="aisle-nav"><div class="seg-tg" role="group" aria-label="View"><button data-view="whole">${run && !a ? 'Whole fixture' : isCool ? 'Whole wall' : 'Whole aisle'}</button><button data-view="close">Close up</button></div><div class="aisle-mm" title="Click or drag to move along${run ? '' : ` the ${isCool ? 'wall' : 'aisle'}`}">${secs().map((s, i) => `<span class="mm-sec" data-mm="${i}">${ice ? unit(i) : i + 1}</span>`).join('')}<i class="mm-vp"></i></div><span class="mut aisle-nav-note"></span>${switches}</div>`}
    <div class="kindkey" hidden></div>
    <div class="secs${joined ? ` run look-${look}${open ? ' open-top' : ''}${both ? ' both' : ''}` : isCool ? ' cool' : ''}${flow ? ' flow' : ''}${one ? ' one' : ''}${own ? ' own' : ''}${cold ? ' look-cold' : ''}${isle ? ` look-steps look-${isle.look}${step.well && !dry ? ' well' : ''}` : ''}">${secs().map((s, i) => `<div class="sec"><div class="h">${isCool ? `<b>${nameBox(i)} <span class="secpct" data-pct="${i}"></span></b><span class="secr">${fx.no ? '' : `<select class="zonesel" data-zone="${i}" title="Temperature zone">${ZONES.map(zn => `<option${zn === s.zone ? ' selected' : ''}>${zn}</option>`).join('')}</select>`}<button class="secclr" data-clrsec="${i}" title="Take every product off Door ${i + 1}" aria-label="Clear Door ${i + 1}">${icon('eraser')}</button></span>` : one ? '' : `<b>${nameBox(i)}${flow ? ` <span class="secpct" data-pct="${i}"></span>` : ''}</b><span class="secr">${own ? `<span class="ht-acts"><button class="secclr" data-htadd="${i}" title="Add a shelf to Section ${i + 1}">${icon('plus')} Shelf</button><button class="secclr" data-htcopy="${i}" title="Give every section on this side the shelf heights of Section ${i + 1}">${icon('copy')} Copy to all</button></span>` : ''}<button class="secclr" data-clrsec="${i}" title="Take every product off ${unit(i)}">${icon('eraser')} Clear</button><span class="mut">${Math.round(s.w)} cm</span></span>`}</div><div class="box">${both && !i ? `<div class="kinds">${[['dry', 'shopping-bag', 'Dry'], ['', 'snowflake', 'Freezer']].map(([k, ic, l]) => `<button data-part="${k}" title="Fill ${k ? 'the dry shelves' : 'the freezer'}">${icon(ic)}<b>${l}</b><span data-kindpct="${+!!k}"></span></button>`).join('')}</div>` : ''}<div class="bay-slot" data-sec="${i}" style="height:100%"></div></div></div>`).join('')}</div>
    <div class="zoom-ctl aisle-zoom"><button data-z="-1" aria-label="Zoom out" title="Zoom out (Ctrl + scroll)">${icon('minus')}</button><button data-zfit title="Fit the shelves to the screen height">Fit</button><button data-z="1" aria-label="Zoom in" title="Zoom in (Ctrl + scroll)">${icon('plus')}</button></div>
  </div>
  <div class="card tray"></div><button class="tray-arrow" data-prods>${icon('chevron-down')}</button>`;
  bindNav(node, nav);
  const moreBtn = $('[data-more]', node), more = $('.ed-more', node);
  moreBtn.popoverTargetElement = more;
  more.addEventListener('beforetoggle', () => { const r = moreBtn.getBoundingClientRect(); more.style.top = r.bottom + 6 + 'px'; more.style.right = innerWidth - r.right + 'px'; });
  more.addEventListener('click', () => more.hidePopover());
  let trayCtl = null, better = null;
  base.hist = history(getAll, v => { setAll(v); drawNames(); ed.render(); sizeSecs(); if (trayCtl) trayCtl.refresh(); }, () => { base.markDirty(); if (trayCtl) trayCtl.refresh(); });
  const storeNo = state().stores.indexOf(st);
  const edCfg = {
    better: { scope: i => (both ? (i < above() ? 'dry' : 'frozen') : scope()), placed: () => placedIds() },
    store: storeNo, root: node, getSecs: secs, eye: own ? eyes : eye, hist: base.hist, squeeze: () => !!holder.squeeze, own, flow, find: ctx.find,
    depth: shelfDepth, wrong: (i, p) => (!both ? '' : i < above() ? (fits(p, 'frozen') ? 'That is a dry shelf. Freezer items go in the freezer' : '') : fits(p, 'dry') ? 'That is the freezer. Dry items go on the shelves above it' : ''), lies: i => look === 'counter' || frost && i === secs()[0].shelves.length - 1,
    shelfLabel: (si, i) => `Drop on ${one ? U : both && i < above() ? dryUnit(si) : called(si)} · ${frost && i === secs()[0].shelves.length - 1 ? 'Freezer' : `Shelf ${i + 1}`}${(own ? eyes(secs()[si]) : eye).includes(i) ? ' · eye level' : ''}`,
    kinds: () => marks.kinds,
    onMark: ({ kinds, no }) => {
      const key = $('.kindkey', node), b = $('[data-mark=no]', node);
      key.innerHTML = [...kinds].map(([k, ink]) => `<span><i style="background:${ink}"></i>${esc(k)}</span>`).join('');
      b.hidden = goodsState !== 'ready'; $('b', b).textContent = no;
    },
    onSize: () => { base.markDirty(); ed.render(); sizeSecs(); },
    onChange: () => {
      const fcol = f => f >= 85 ? '#3f6b30' : f >= 40 ? '#8a5a00' : 'var(--mut)';
      // aisles list each section's fill at the top; coolers and connected runs show it above each door or section
      $('.secfills', node).innerHTML = flow || isCool ? '' : secs().map((s, i) => { const f = secsFill([s]); return `<span>${one ? 'Full' : `Section ${i + 1}`} <b class="fillnum" style="color:${fcol(f)}">${f}%</b></span>`; }).join('');
      const pct = flow ? coverOf(secs(), widthOf) : secs().map(s => secsFill([s]));
      $$('[data-pct]', node).forEach(x => { const f = pct[+x.dataset.pct]; x.textContent = f + '%'; x.style.color = fcol(f); });
      if (both) { // over every unit: one number for the dry shelves and one for the freezer
        const [d, c] = [true, false].map(k => coverOf(partOf(holder.sides[side], k), widthOf));
        $$('[data-pct]', node).forEach(x => { const i = +x.dataset.pct; x.style.color = ''; x.innerHTML = [['Freezer', c[i]], [`<b class="dryno">${dryUnit(i)}</b> Dry`, d[i]]].map(([l, f]) => `<span>${l} <b style="color:${fcol(f)}">${f}%</b></span>`).join(''); });
      }
      const over = flow ? overRows(secs(), widthOf) : secs().reduce((t, sec) => t + sec.shelves.filter(sh => shelfFill(sh, wideOf(sec, sh)) > 100).length, 0);
      if (over || holder.squeeze) $('.secfills', node).insertAdjacentHTML('afterbegin', `<label class="sqz" title="Draw a too-full shelf a little smaller so it fits. Screen only: sizes don't change."><input type="checkbox" data-squeeze${holder.squeeze ? ' checked' : ''}> Squeeze to fit</label>`);
      if (isle) $$('[data-sidepct]', node).forEach(x => { const l = holder.sides[x.dataset.sidepct]; x.textContent = secsFill(split ? partOf(l) : l) + '%'; });
      if (own) drawHeights();
      if (plain) $('[data-shelves]', node).value = secs()[0].shelves.length;
      if (ice) { item.shelves = above() + 1; $('[data-above]', node).value = above(); }
      if (both) [true, false].forEach(d => { const f = secsFill(partOf(holder.sides[side], d)) + '%'; $$(`[data-kindpct="${+d}"]`, node).forEach(x => { x.textContent = f; }); });
      if (both && ed.selected) pickPart(+ed.selected.split(':')[1] < above());
      if (trayCtl) trayCtl.refresh();
      if (better) better.refresh();
    },
  };
  const ed = shelfEditor(edCfg);
  better = betterPanel(node, { ed, cfg: edCfg, title: label, eye: s => (own ? eyes(s) : eye), where: (si, i) => `${called(si)}, ${frost && i === secs()[0].shelves.length - 1 ? 'freezer' : `shelf ${i + 1}`}` });
  // bulk clear: one section or the whole side, after a confirm. Undo brings it all back.
  const clearSecs = (list, what) => {
    const n = list.reduce((t, s) => t + s.shelves.reduce((u, sh) => u + sh.blocks.length, 0), 0);
    if (!n) { toast(`${what} is already empty`); return; }
    dialog(`<h3 style="margin:0 0 8px">Clear ${esc(what)}?</h3><div class="mut">This takes ${n} product${n > 1 ? 's' : ''} off the shelves. You can undo.</div>
      <div class="foot"><span></span><span class="row"><button class="pill flat" data-x>Cancel</button><button class="pill danger" data-ok>${icon('eraser')} Clear</button></span></div>`, (d, close) => {
      $('[data-x]', d).addEventListener('click', close);
      $('[data-ok]', d).addEventListener('click', () => {
        base.hist.push(); list.forEach(s => s.shelves.forEach(sh => { sh.blocks = []; }));
        ed.clearSel(); ed.render(); close(); toast(`${what} cleared. Undo brings it back.`);
      });
    });
  };
  node.addEventListener('click', e => {
    const b = e.target.closest('[data-clrsec],[data-clrside]'); if (!b) return;
    if (b.dataset.clrside != null) clearSecs(toFill(), whatAll());
    else clearSecs([toFill()[+b.dataset.clrsec]], (both && dry ? `${dryUnit(+b.dataset.clrsec)}, dry shelves` : called(+b.dataset.clrsec) + (both ? ', freezer' : '')));
  });
  // A frozen island: what the products below, Auto-fill and Clear are for, the freezer or the dry shelves over it.
  function pickPart(d) {
    if (d === dry) return;
    dry = d; drawPart(); trayCtl.reset();
  }
  function drawPart() {
    $$('[data-part]', node).forEach(b => { const on = (b.dataset.part === 'dry') === dry; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    $('[data-clrwhat]', node).textContent = `Clear ${clrWhat()}`; $('[data-clrside]', node).title = `Take every product off ${whatAll()}`;
  }
  if (both) drawPart();
  drawNames();
  $$('.secname', node).forEach(x => {
    x.addEventListener('focus', () => x.select());
    x.addEventListener('keydown', e => { if (e.key === 'Escape') x.value = named(+x.dataset.name).name || ''; if (e.key === 'Enter' || e.key === 'Escape') x.blur(); });
    x.addEventListener('change', () => {
      const s = named(+x.dataset.name), v = x.value.trim();
      if (v !== (s.name || '')) { base.hist.push(); if (v) s.name = v; else delete s.name; base.markDirty(); }
      drawNames(); drawMM();
    });
  });
  node.addEventListener('change', e => {
    const zs = e.target.closest('[data-zone]'); if (!zs) return;
    base.hist.push(); secs()[+zs.dataset.zone].zone = zs.value; base.markDirty(); trayCtl.reset();
  });
  $('.secfills', node).addEventListener('change', e => {
    if (!e.target.matches('[data-squeeze]')) return;
    if (e.target.checked) holder.squeeze = true; else { base.hist.push(); delete holder.squeeze; cutNote(cut()); }
    base.markDirty(); ed.render();
  });
  // Size each section so products show at true proportions and fill the shelf height, like a real shelf.
  // Sections wider than the screen scroll sideways.
  const secsEl = $('.secs', node);
  node.style.setProperty('--down', +hideProds);
  let whole = joined || !one && localStorage.getItem(VKEY) === 'whole';
  let tall = 2; // the zoom at which a connected run fills the height
  let zooming = false; // the mini-map waits until the zoom ends
  let z = 1; // zoom: 1 = shelves fit the screen height (like Fit on the endcap)
  const lip = () => (marks.kinds ? 14 : LIP); // room for the name of a category on the shelf edge
  const drawMarks = () => {
    $$('[data-mark]', node).forEach(b => b.setAttribute('aria-checked', marks[b.dataset.mark]));
    secsEl.classList.toggle('show-no', marks.no); secsEl.classList.toggle('show-kinds', marks.kinds); $('.kindkey', node).hidden = !marks.kinds;
    node.style.setProperty('--lip-h', lip() + 'px');
  };
  drawMarks();
  $$('[data-mark]', node).forEach(b => b.addEventListener('click', () => { marks[b.dataset.mark] = !marks[b.dataset.mark]; drawMarks(); ed.render(); sizeSecs(); }));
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
  // No room for the word Door or Section: only its number, so a typed name can be read.
  function drawSlim(k) {
    const slim = Math.min(...secs().map(s => s.w)) * k < 128;
    if (slim === secsEl.classList.contains('slim')) return;
    secsEl.classList.toggle('slim', slim); $$('.secname', node).forEach((x, i) => { x.placeholder = slim && !ice ? i + 1 : x.dataset.ph; }); drawNames();
  }
  function sizeOwn() {
    if (cold || isle) return sizeCold();
    secsEl.classList.toggle('whole', whole);
    secsEl.classList.toggle('zoomed', !whole && z !== 1);
    const list = secs(), hdH = $('.sec .h', node).offsetHeight + 8, extra = s => 26 + lip() * s.shelves.length + hdH; // box, kick plate and shelf edges
    const high = Math.min(...list.map(s => (secsEl.clientHeight - 8 - extra(s)) / totalH(s)));
    const wide = (secsEl.clientWidth - 32) / list.reduce((t, s) => t + s.w, 0);
    const k = Math.max(.3, whole ? Math.min(wide, high) : high * z);
    drawSlim(k);
    secsEl.style.setProperty('--k', k);
    $$('.sec', node).forEach((el, i) => { el.style.flex = `0 0 ${list[i].w * k}px`; el.style.height = Math.max(...list.map(s => extra(s) + totalH(s) * k)) + 'px'; });
    drawMM();
  }
  // A cooler endcap or an island at real proportions: the canopy above the shelves and the base below them count too.
  function sizeCold() {
    secsEl.classList.toggle('zoomed', z !== 1);
    const s = secs()[0], el = $('.sec', node), edges = lip() * s.shelves.length, top = isle ? 6 : 20, base = isle ? (dry ? 8 : step.base) : COLD.deck; // cm: the canopy, or some air above the top step
    const tall = totalH(s) + top + base, k = Math.max(.3, Math.min((secsEl.clientHeight - 24 - edges) / tall, (secsEl.clientWidth - 90) / s.w)) * z;
    secsEl.style.setProperty('--k', k); secsEl.style.setProperty('--base', base);
    el.style.flex = `0 0 ${s.w * k}px`; el.style.height = tall * k + edges + 'px';
  }
  // Shelf heights mode: a typed height on every shelf and a grip to drag it up or down.
  const inch = h => fmtLen(h, 'ft', true);
  function drawHeights() {
    if (!split) $('.nsh', node).textContent = nShelves();
    if (cold) $('.tall', node).textContent = fmtLen(Math.round((COLD.h - COLD.spaces.reduce((t, h) => t + h, 0) + totalH(secs()[0])) / 2.54) * 2.54); // the case around the shelves stays the same
    secsEl.classList.toggle('hts', htOn);
    if (!htOn) return;
    secs().forEach((sec, si) => {
      const bay = $(`.bay[data-sec="${si}"]`, node), from = cold ? 'the drawing of a larger model' : 'a photo', last = sec.shelves.length - 1;
      $$('.shf', bay).forEach((shf, i) => {
        const sh = sec.shelves[i], no = `Section ${si + 1}, shelf ${i + 1}`;
        shf.insertAdjacentHTML('beforeend', `<span class="ht${sh.est ? ' est' : ''}"${sh.est ? ` title="${sh.est === 'photo' ? `Read off ${from}.` : 'Not measured yet.'} Type the real height to confirm it."` : ''}><input placeholder="? in" value="${sh.est === 'none' ? '' : (sh.est ? '~' : '') + inch(hOf(sh))}" aria-label="${no}: height">${i < last && !sh.blocks.length ? `<button data-htdrop aria-label="Take out ${no}" title="Take this shelf out">${icon('x')}</button>` : ''}</span>${i < last ? '<i class="ht-grip" title="Drag to move this shelf"></i>' : ''}`);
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
            [i, i + 1].forEach(q => { const el = $$('.shf', bay)[q]; el.style.height = `calc(var(--k) * ${hOf(sec.shelves[q])} * 1px + var(--lip-h))`; $('.ht input', el).value = inch(hOf(sec.shelves[q])); });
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
  // 28: px of air between the glass lids and the dry shelves over them (css: --air).
  // A connected run: every section at its real width with no gaps. Zoom 1 shows the whole fixture.
  function sizeRun() {
    const els = $$('.sec', node), sum = RUN[look].reduce((t, x) => t + x, both ? 28 : 0), scaled = look === 'case', n = secs()[0].shelves.length;
    const shH = secs()[0].shelves.reduce((t, sh) => t + (sh.h || 34), 0) / n, hdH = $('.sec .h', node).offsetHeight + 8; // read before anything changes: reading in between makes the browser lay out twice
    const len = secs().reduce((t, s) => t + s.w, 0), over = Math.max(0, secs().reduce((t, s) => t + wideOf(s, s.shelves[0]), 0) - len); // over: dry shelves longer than the freezer under them
    const wide = (secsEl.clientWidth - (both ? 128 : 32)) / (len + over); // px per cm that fits the width
    const high = (secsEl.clientHeight - 14 - hdH - lip() * n - (scaled ? 0 : sum)) / (n * shH + (scaled ? sum : 0)); // and the height
    tall = Math.max(1.2, high / Math.max(.15, Math.min(wide, high)));
    const k = Math.max(.15, Math.min(wide, high)) * z, row = k * shH + lip(), extra = scaled ? sum * k : sum;
    whole = z === 1;
    secsEl.classList.toggle('zoomed', !whole);
    secsEl.style.setProperty('--k', k);
    secsEl.style.setProperty('--over', over / 2 * k + 'px');
    secsEl.style.setProperty('--row', (frost ? k * hOf(secs()[0].shelves[n - 1]) + lip() : row) + 'px');
    drawSlim(k);
    secs().forEach((s, i) => { els[i].style.flex = `0 0 ${s.w * k}px`; els[i].style.height = row * n + extra + hdH + 'px'; });
    drawMM();
  }
  // Mini-map: one block per section, sized like the sections, with a box for the part on screen.
  function drawMM() {
    const mm = $('.aisle-mm', node); if (!mm || zooming) return;
    const wide = $$('.sec', node).map(el => el.offsetWidth);
    wide.forEach((px, i) => { const b = $(`[data-mm="${i}"]`, mm); if (b) { b.style.flex = `${px} 1 0`; const f = secsFill([secs()[i]]); b.title = `${called(i)} · ${f}% full`; } });
    drawVP();
  }
  function drawVP() { // only the box: this runs on every step of a scroll
    const mm = $('.aisle-mm', node); if (!mm) return;
    const vp = $('.mm-vp', mm), total = secsEl.scrollWidth || 1;
    const w = Math.min(1, secsEl.clientWidth / total), l = secsEl.scrollLeft / total;
    vp.style.left = (l * 100) + '%'; vp.style.width = (w * 100) + '%';
    mm.classList.toggle('all', w > .995);
    $$('[data-view]', node).forEach(b => b.classList.toggle('on', (b.dataset.view === 'whole') === whole));
    const note = $('.aisle-nav-note', node);
    const say = w > .995 ? `All ${secs().length} ${isCool ? 'doors' : ice ? 'units' : 'sections'} on screen · click one to zoom in` : joined ? 'Click or drag here to move along' : `Click or drag on the map to move along the ${isCool ? 'wall' : 'aisle'}`;
    if (note && note.textContent !== say) note.textContent = say; // writing it again would lay out the page at every step
  }
  function setView(v) {
    whole = v === 'whole';
    if (whole) { z = 1; drawZ(); } else if (joined && z === 1) { z = hideProds || both ? tall : 2; drawZ(); }
    if (!joined) try { localStorage.setItem(VKEY, whole ? 'whole' : 'close'); } catch (e) {}
    ed.clearBar(); sizeSecs(); requestAnimationFrame(() => { sizeSecs(); drawMM(); });
  }
  function scrollToFrac(f, smooth) {
    const target = f * secsEl.scrollWidth - secsEl.clientWidth / 2;
    secsEl.scrollTo({ left: Math.max(0, target), behavior: smooth ? 'smooth' : 'auto' });
  }
  // ---------- zoom (Ctrl + scroll or -/Fit/+), same as the endcap screen ----------
  function drawZ() { secsEl.classList.toggle('zoomed', z > 1); const b = $('[data-zfit]', node); if (b) b.textContent = z === 1 ? 'Fit' : Math.round(z * 100) + '%'; }
  const zoomTo = nz => Math.max(.4, Math.min(10, nz));
  // Where the shelves are on screen, from the corner of the view, without the labels above them.
  const place = () => { const v = secsEl.getBoundingClientRect(), l = $$('.sec .box', node).map(x => x.getBoundingClientRect()); return { v, x: l[0].left - v.left, y: l[0].top - v.top, w: l[l.length - 1].right - l[0].left, h: l[0].height }; };
  function applyZoom(nz, cx, cy) {
    ed.clearBar();
    const o = place();
    if (whole) {
      whole = false;
      if (!joined) { // the close-up view has its own scale: carry on from the size on screen
        try { localStorage.setItem(VKEY, 'close'); } catch (e) {}
        z = 1; sizeSecs(); nz *= o.w / (place().w || 1);
      }
    }
    const px = cx == null ? secsEl.clientWidth / 2 : cx - o.v.left, py = cy == null ? secsEl.clientHeight / 2 : cy - o.v.top;
    z = zoomTo(nz);
    if (joined && !held) hold();
    zooming = true; sizeSecs(); zooming = false;
    if (held) { const s = +secsEl.style.getPropertyValue('--k') / held.k; secsEl.style.setProperty('--grow', s); secsEl.style.setProperty('--shade', 1 / s); }
    const n = place();
    secsEl.scrollLeft += n.x + (px - o.x) / (o.w || 1) * n.w - px;
    secsEl.scrollTop += n.y + (py - o.y) / (o.h || 1) * n.h - py;
    if (held) { // nothing to draw for what is more than a section off the screen (one, because a product can cross into the next)
      const off = $$('.sec .box', node).map(x => x.getBoundingClientRect());
      held.secs.forEach((x, i) => { x.style.visibility = off[i].right < n.v.left - off[i].width || off[i].left > n.v.right + off[i].width ? 'hidden' : ''; });
    }
    drawVP(); drawZ();
    clearTimeout(mmT); mmT = setTimeout(() => { release(); drawMM(); }, 120);
  }
  // A long cooler holds 100+ drawn packs, and giving each a new size on every step takes too long. While the zoom goes on
  // the shelves get their real size, and the products on them keep their layout and are scaled (drawn sharp all the same).
  let held = null;
  function hold() {
    const rows = $$('.shf .row', secsEl), size = rows.map(x => x.parentNode.getBoundingClientRect());
    held = { rows, secs: $$('.sec', node), k: +secsEl.style.getPropertyValue('--k') };
    rows.forEach((x, i) => { x.style.cssText = `display:flex;width:${size[i].width}px;height:${size[i].height - lip()}px;position:absolute;z-index:1;left:0;bottom:${lip()}px;transform-origin:0 100%;transform:scale(var(--grow))`; });
  }
  function release() { if (held) { held.rows.forEach(x => { x.style.cssText = ''; }); held.secs.forEach(x => { x.style.visibility = ''; }); } held = null; secsEl.style.removeProperty('--shade'); }
  let mmT = 0;
  const zoomer = flowZoom((f, cx, cy, last) => {
    const nz = z * f;
    applyZoom(nz, cx, cy);
    if (zoomTo(nz) !== nz) return 0;
    if (last && z !== 1 && Math.abs(z - 1) < .03) return -Math.log(z); // next to Fit: on to Fit
  });
  const zoomBy = (f, cx, cy) => zoomer.by(f, cx, cy);
  const toFit = () => { zoomer.stop(); if (whole && !joined) applyZoom(1); else zoomBy(1 / z); };
  base.zoomKey = k => { if (k === '0') toFit(); else zoomBy(k === '-' || k === '_' ? 1 / 1.4 : 1.4); };
  const onWheel = e => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault(); // stop the browser zooming the whole page
    const r = secsEl.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    zoomBy(wheelZoom(e), inside ? e.clientX : null, inside ? e.clientY : null);
  };
  addEventListener('wheel', onWheel, { passive: false });
  $$('[data-z]', node).forEach(b => b.addEventListener('click', () => zoomBy(+b.dataset.z > 0 ? 1.4 : 1 / 1.4)));
  const zf = $('[data-zfit]', node); if (zf) zf.addEventListener('click', toFit);
  // hold and drag an empty spot (or use the middle mouse button) to move around when zoomed in
  secsEl.addEventListener('pointerdown', e => {
    if ((e.button !== 0 && e.button !== 1) || e.target.closest('.blk,.it,button,input,.selbar,.ht')) return;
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
  secsEl.addEventListener('scroll', () => { ed.clearBar(); drawVP(); }, { passive: true });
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
    if (!whole) return; const sec = e.target.closest('.sec'); if (!sec || e.target.closest('.blk,input')) return;
    const i = $$('.sec', node).indexOf(sec); setView('close');
    requestAnimationFrame(() => requestAnimationFrame(() => { const el = $$('.sec', node)[i]; secsEl.scrollTo({ left: el.offsetLeft - secsEl.offsetLeft - 8, behavior: 'smooth' }); }));
  });
  const leave0 = base.leave;
  base.leave = () => { zoomer.stop(); clearTimeout(mmT); removeEventListener('resize', sizeSecs); removeEventListener('wheel', onWheel); leave0(); };
  ed.render(true);
  setTimeout(() => { if (node.isConnected) cutNote(cutFirst); }, 500);
  const full = cold && !holder.squeeze ? secs()[0].shelves.filter(sh => shelfFill(sh, secs()[0].w) > 100).length : 0;
  if (full) setTimeout(() => { if (node.isConnected) toast(`${full} shel${full > 1 ? 'ves have' : 'f has'} more than fits. Nothing was taken off. Tick Squeeze to fit to see it all.`, 'ac'); }, 500);
  // A product that already has a place anywhere in this store is hidden from the tray, and comes back once removed.
  const placedIds = () => placedIn(st, widthOf);
  // what this fixture offers: chilled products in a cooler or fridge, frozen ones in a freezer, dry ones on every other shelf
  const scope = () => isle ? (dry ? 'dry' : step.takes) : iceEnd ? 'frozen' : dry ? 'dry' : scopeOf({ kind: cold ? 'coldcap' : one ? 'end' : isMd ? 'multideck' : isCool ? 'cooler' : 'aisle', name: fx ? fx.title : a ? a.name : '',
    look: item ? item.look || lookOf(item) === 'freezer' && 'freezer' || '' : '', zones: isCool ? secs().map(s => s.zone) : [], goods: picked() });
  const drawGoods = () => $$('[data-goods]', node).forEach(b => { const on = b.dataset.goods === scope(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  drawGoods();
  $$('[data-goods]', node).forEach(b => b.addEventListener('click', () => {
    const g = b.dataset.goods, draft = it0 && st.planDraft && st.planDraft.items.find(o => o.id === it0.id && o.kind === it0.kind);
    if (g === scope()) return;
    (it0 || holder).goods = g; if (draft) draft.goods = g;
    base.save(true); drawGoods(); trayCtl.reset();
    const other = new Set((a ? Object.values(a.sides).flat() : secs()).flatMap(s => s.shelves.flatMap(sh => sh.blocks.map(x => x.id))).filter(id => P[id] && !fits(P[id], g))).size;
    toast(`Only ${SCOPE_NAME[g]} show now${other ? `. ${other} other product${other > 1 ? 's' : ''} on these shelves stay${other > 1 ? '' : 's'} until you take ${other > 1 ? 'them' : 'it'} off` : ''}`);
  }));
  // GUESS: what goes on an island first. A category that is all placed gives way to the next, so every side has something to fill.
  const firstLeft = names => { const on = placedIds(), l = choices(PIDS.map(id => P[id]), scope()); return names.map(n => l.find(c => c.label === n)).filter(c => c && PIDS.some(id => c.has(P[id]) && P[id].avg > 0 && !on.has(id))).slice(0, 1).map(c => c.key); };
  const fillCats = () => ((isle || dry || cold) && trayCtl.cat !== 'all' ? [trayCtl.cat] : isle ? firstLeft(dry ? ['Snacks Plain & Salty', 'Snacks Sweet'] : isle.look === 'cheese' ? ['Cheese', 'Dip, Spread & Sauce', 'Deli', 'Butter', 'Prepared Meal'] : ['Baked Goods', 'Snacks Sweet', 'Breakfast']) : dry ? ['Condiment', 'Pasta, Noodles & Grains'] : cold ? [...firstLeft(['Chilled drinks', 'Juice', 'Yogurt & Yogurt Drinks', 'Milk & Cream']), ...DRINK_CATS.map(c => c.key)] : scope() !== 'dry' ? (trayCtl.cat !== 'all' ? [trayCtl.cat] : choices(PIDS.map(id => P[id]), scope()).map(c => c.key)) : one ? [] : undefined);
  // Point out the marked product: it flashes, and the shelves move to it when they are close up.
  let flashT = 0;
  const flash = () => { clearTimeout(flashT); node.classList.add('flashing'); flashT = setTimeout(() => node.classList.remove('flashing'), 4200); }; // it stays marked, but doesn't flash again at every change
  const show = () => { const b = $('.blk.found', secsEl); if (!b) return false; const r = b.getBoundingClientRect(), v = secsEl.getBoundingClientRect(); secsEl.scrollLeft += r.left + r.width / 2 - v.left - v.width / 2; return true; };
  function point(id) {
    ed.find(id); node.classList.remove('flashing');
    if (!id) return;
    if (show()) { requestAnimationFrame(flash); return; }
    const at = spotsOf(st, widthOf).find(x => x.id === id);
    toast(at ? `Not on these shelves. It is in ${at.where}` : 'Not on these shelves');
  }
  trayCtl = tray($('.tray', node), id => ed.dragProduct(id, null), { scope, store: storeNo, reasons: sc => { showNotCarried(storeNo, PIDS.map(id => P[id]).filter(p => fits(p, sc)).map(p => p.cat)); nav('#/items'); }, placed: placedIds, find: point });
  if (goodsState === 'loading') goodsReady.then(() => { if (node.isConnected) ed.mark(); });
  keys(base, ed);
  if (ctx.find) {
    flash();
    requestAnimationFrame(() => requestAnimationFrame(show)); setTimeout(show, 620); // again after the last sizeSecs
  }
  // The arrow: the products slide off the screen and the shelves grow along with them. Up again the same way.
  // The browser takes a picture of the shelves before and after, and the smaller shelves move as that one picture
  // (view transitions). Moving the sections one by one showed thin lines between them.
  const arrow = $('[data-prods]', node);
  const showProds = () => {
    node.classList.toggle('noprods', hideProds);
    arrow.setAttribute('aria-expanded', !hideProds); arrow.title = hideProds ? 'Bring the products back' : 'Take the products down'; arrow.setAttribute('aria-label', arrow.title);
    $('.tray', node).inert = hideProds;
  };
  const spot = () => ({ z, top: secsEl.scrollTop, along: secsEl.scrollLeft / (secsEl.scrollWidth - secsEl.clientWidth || 1) }); // along: 0 = the start of the aisle, 1 = its end
  const put = (big, to) => { // the shelves in their big or small place, at the same spot along the aisle
    node.style.setProperty('--down', +big); sizeSecs();
    if (joined && !whole) { z = to.z || (big || both ? tall : 2); drawZ(); sizeSecs(); }
    secsEl.scrollLeft = to.along * (secsEl.scrollWidth - secsEl.clientWidth); secsEl.scrollTop = to.top || 0;
  };
  let small = null, sliding = false, again = false; // small: the zoom and spot to go back to
  const boxes = () => { const v = secsEl.getBoundingClientRect(); return $$('.sec .box', node).map(x => { const r = x.getBoundingClientRect(); return { x: r.left - v.left, y: r.top - v.top, w: r.width, h: r.height }; }); };
  const flip = () => {
    hideProds = !hideProds; showProds();
    const now = spot();
    if (hideProds) { small = now; put(true, { along: now.along }); }
    else { small = { z: small && small.z !== 1 ? small.z : 0, top: small && small.top, along: now.along }; put(false, small); }
  };
  const slideProds = () => {
    if (sliding) { again = !again; return; } // clicked while it moves: it turns around once it is there
    ed.clearBar();
    if (ed.selected) { ed.clearSel(); ed.render(); }
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion:reduce)').matches) return flip();
    sliding = true; node.classList.add('sliding');
    let from, to;
    const runs = [];
    const tray = $('.tray', node), v = document.startViewTransition(() => { from = boxes(); flip(); to = boxes(); tray.style.visibility = 'visible'; }); // seen while it goes down
    v.ready.then(() => {
      const down = hideProds, [s, b] = down ? [from, to] : [to, from], mid = secsEl.clientWidth / 2, off = r => Math.abs(r.x + r.w / 2 - mid);
      const i = b.reduce((m, r, j) => off(r) < off(b[m]) ? j : m, 0), sx = b[i].w / s[i].w, sy = b[i].h / s[i].h;
      const big = sx < 1 ? 'none' : `translate(${b[i].x - sx * s[i].x}px,${b[i].y - sy * s[i].y}px) scale(${sx},${sy})`; // zoomed in further than the big shelves: only fades
      const MOVE = 440, FADE = 120, wait = down ? 0 : FADE;
      const run = (part, frames, duration, delay) => runs.push(document.documentElement.animate(frames, { duration, delay, easing: duration === MOVE ? 'cubic-bezier(.6,0,.4,1)' : 'linear', fill: 'both', pseudoElement: `::view-transition-${part}` }));
      const move = (part, a, z) => run(part, down ? [{ transform: a }, { transform: z }] : [{ transform: z }, { transform: a }], MOVE, wait);
      const fade = (part, delay) => run(part, [{ opacity: 0 }, { opacity: 1 }], FADE, delay);
      move(down ? 'old(shelves)' : 'new(shelves)', 'none', big);
      fade('new(shelves)', down ? MOVE : 0);
      if (!down) run('old(shelves)', [{ opacity: 1 }, { opacity: 0 }], 1, FADE); // covered by now, but not for long: the small shelves get smaller
      run('group(shelves)', Array(2).fill({ clipPath: `inset(0 0 ${down ? 0 : -DROP}px)` }), MOVE, wait); // no wider than the shelves
      move('image-pair(tray)', 'none', `translateY(${DROP + 30}px)`);
      fade('new(root)', down ? 0 : MOVE);
      document.getAnimations().forEach(m => { if (/group\((arrow|zoom)/.test(m.effect.pseudoElement)) m.effect.updateTiming({ delay: wait }); });
    }).catch(() => {}); // skipped, as in a hidden window: the change is made all the same
    v.finished.then(() => { runs.forEach(m => m.cancel()); tray.style.visibility = ''; sliding = false; node.classList.remove('sliding'); if (again) { again = false; slideProds(); } });
  };
  arrow.addEventListener('click', slideProds);
  showProds();
  $('[data-afhelp]', node).addEventListener('click', autoFillHelp);
  $('[data-autofill]', node).addEventListener('click', () => autoFillDialog({ scope: scope(), store: storeNo, defCats: fillCats(), ...(isle || iceEnd || ice ? { holder: { sides: { A: toFill() } }, side: 'A', flow: isle ? undefined : true, label: whatAll(), also: placedIn(st, widthOf, holder.sides[side]), hist: base.hist, onDone: () => { better.restart(); ed.render(); if (trayCtl) trayCtl.refresh(); sizeSecs(); } } : one ? { holder, side, label: 'this endcap', also: placedIn(st, widthOf, secs()), hist: base.hist, onDone: () => { better.restart(); ed.render(); if (trayCtl) trayCtl.refresh(); sizeSecs(); } } : fx ? { flow, holder: { sides: { A: secs() } }, also: placedIn(st, widthOf, secs()), side: 'A', label: whatAll(), hist: base.hist, onDone: () => { better.restart(); ed.render(); if (trayCtl) trayCtl.refresh(); sizeSecs(); } } : { flow, holder, side, aisles: st.aisles, also: placedIn(st, widthOf, allAisles()), hist: base.hist, onDone: () => { better.restart(); ed.render(); if (trayCtl) trayCtl.refresh(); sizeSecs(); } }) }));
  const ct = $('[data-copyto]', node);
  if (ct) ct.addEventListener('click', () => nav(`#/store/${st.id}/copy/${scope()}/${fx ? fx.path : isle ? `island/${isle.id}/${side}` : one ? `end/${end.key}` : `aisle/${a.num}/${side}`}`));
  if (ctx.paste) { base.hist.push(); ctx.paste(); setTimeout(() => { if (node.isConnected) { better.restart(); ed.render(); sizeSecs(); toast('Copied. Check it, then press Save. Undo puts back what was here.'); } }); } // js/copyplan.js: on the shelves, not saved yet
  $('[data-undo]', node).addEventListener('click', () => base.hist.undo());
  $('[data-save]', node).addEventListener('click', () => base.save());
  $('[data-send]', node).addEventListener('click', () => { const l = secs(); sendPlanDialog({ st, title: label, secs: clone(l), secsEl, flow, scope: scope(), names: l.map((s, i) => called(i)), save: () => base.save(true) }); });
  if (plain) {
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
    if (!setAbove(holder, +ab.value)) { ab.value = above(); toast('Take the products off the top shelf first, on both sides', 'ac'); return; }
    const next = holder.sides; holder.sides = was; base.hist.push(); holder.sides = next; // so Undo brings the old shelves back
    if (split === !above()) { base.markDirty(); goPart(''); return; } // the first shelf came, or the last one went
    ed.render(); sizeSecs();
  });
  $$('[data-part]', node).forEach(b => b.addEventListener('click', () => {
    if ((b.dataset.part === 'dry') === dry) return;
    if (both) { ed.clearSel(); ed.render(); pickPart(!dry); } else goPart(b.dataset.part);
  }));
  if (both) secsEl.addEventListener('click', e => { const shf = e.target.closest('.shf'); if (shf && !e.target.closest('.blk')) pickPart(+shf.dataset.loc.split(':')[1] < above()); });
  $$('[data-side]', node).forEach(b => b.addEventListener('click', () => { if (b.dataset.side !== side) nav(at(b.dataset.side, dry ? 'dry' : '')); }));
  const backToMap = e => {
    e && e.preventDefault();
    if (isle) { nav(`#/store/${st.id}`, { kind: 'zoom-out', focusFn: m => { const t = m.querySelector(`.ecspot[data-island="${isle.id}"]`); return t && t.getBoundingClientRect(); } }); return; }
    if (one) { nav(`#/store/${st.id}`, toEnd(st, end.key)); return; }
    nav(`#/store/${st.id}`, { kind: 'zoom-out', focusFn: m => { const t = fx ? m.querySelector(`.zone[data-go="${fx.kind}"]${fx.no ? `[data-no="${fx.no}"]` : ''} rect`) : m.querySelector(`[data-aisle="${a.num}"] .hit[data-side="${side}"]${dry ? '[data-part]' : ''}`); return t && t.getBoundingClientRect(); } });
  };
  $$(`[data-nav="#/store/${st.id}"],[data-back]`, node).forEach(x => x.addEventListener('click', e => { e.stopImmediatePropagation(); backToMap(e); }, true));
  return base;
}
