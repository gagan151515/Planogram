import { icon } from './icons.js';
// Aisle (one side), multideck and cooler editors.
import { findStore, persist, shelfFill, secsFill, fillColor, P, CATS } from './data.js';
import { esc, $, $$, toast, history, clone, dialog } from './util.js';
import { topbar, bindNav } from './ui.js';
import { shelfEditor, tray } from './shelves.js';
import { nav } from './app.js';

const EYE = [1, 2]; // 2nd and 3rd shelf from the top. GUESS until real shelf heights arrive.

// Shared: dirty tracking, save, undo, keyboard and the guard used when leaving.
function editorBase(node, target, label, getObj, setObj) {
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
  if (!isMd && !st.aisles[route.aisle - 1]) return { redirect: true };
  const a = isMd ? null : st.aisles[route.aisle - 1];
  const holder = isMd ? st.multideck : a;
  const side = isMd ? 'A' : route.side;
  const title = isMd ? 'Multideck' : (a.name || `Aisle ${a.num}`);
  const label = isMd ? 'Multideck' : `${title} · Side ${side}`;
  const secs = () => holder.sides[side];
  const flowDir = () => (holder.flow && holder.flow[side]) || 'ltr';
  const base = editorBase(node, holder, label, () => holder.sides, v => { holder.sides = v; });
  const sideTabs = isMd ? '' : ['A', 'B'].map(s => `<button class="pill${s === side ? ' ac' : ' dim'}" data-side="${s}">${icon(s === 'A' ? 'panel-left' : 'panel-right')} Side ${s}</button>`).join('');
  node.innerHTML = topbar([['All stores', '#/'], [st.name, `#/store/${st.id}`], [title]],
    `${sideTabs}<button class="pill" data-undo disabled>${icon('undo-2')} Undo</button><button class="pill dk" data-save>${icon('save')} Save <span class="dirty dirty-dot" style="display:none"></span></button>`) + `
  <div class="card ed-card">
    <div class="ed-head"><div class="l"><button class="pill flat" data-map>${icon('map')} Map</button><span class="big">${esc(title)}</span><span class="mut">${isMd ? 'Grab & go fridge' : `Side ${side}`} · ${secs().length} sections · ${secs()[0].shelves.length} shelves</span>${isMd ? '' : `<button class="pill sm flowbtn" data-flow title="Which way shoppers walk past this side. Click to flip.">${icon(flowDir() === 'rtl' ? 'arrow-left' : 'arrow-right')} Shopper flow</button>`}</div><div class="secfills" style="display:flex;gap:16px;font-size:14px"></div></div>
    ${isMd ? '' : `<div class="aisle-nav"><div class="seg-tg" role="group" aria-label="View"><button data-view="whole">Whole aisle</button><button data-view="close">Close up</button></div><div class="aisle-mm" title="Click or drag to move along the aisle">${secs().map((s, i) => `<span class="mm-sec" data-mm="${i}">${i + 1}</span>`).join('')}<i class="mm-vp"></i></div><span class="mut aisle-nav-note"></span></div>`}
    <div class="secs">${secs().map((s, i) => `<div class="sec">${isMd ? '' : `<div class="catband" data-band="${i}"></div>`}<div class="h"><b>Section ${i + 1}</b><span class="mut">${Math.round(s.w)} cm</span></div><div class="box"><div class="bay-slot" data-sec="${i}" style="height:100%"></div></div></div>`).join('')}</div>
    <div class="mut" style="font-size:12px;margin-top:10px">Drag products from the tray onto a shelf. Click a product to change its facings, stack it, or delete it. Drag it to move it.</div>
  </div>
  <div class="card tray"></div>`;
  bindNav(node, nav);
  base.hist = history(() => holder.sides, v => { holder.sides = v; ed.render(); }, () => base.markDirty());
  const ed = shelfEditor({
    root: node, getSecs: secs, eye: EYE, hist: base.hist,
    shelfLabel: (si, i) => `Drop on Section ${si + 1} · Shelf ${i + 1}${EYE.includes(i) ? ' · eye level' : ''}`,
    onChange: () => {
      if (!isMd) secs().forEach((s, i) => { const b = $(`[data-band="${i}"]`, node); if (!b) return; const cs = secCats(s); const mb = $(`[data-mm="${i}"]`, node); if (mb) mb.style.background = cs.length ? CAT_COL[cs[0][0]] || '' : ''; b.classList.toggle('empty', !cs.length); const arrow = flowDir() === 'rtl' ? '‹‹' : '››'; b.innerHTML = cs.length ? cs.map(([c, f], j) => `<span class="seg" style="flex:${f};background:${CAT_COL[c] || '#8a7f72'}" title="${esc(CAT_NAME[c] || c)} · about ${Math.round(f * 100)}% of this section"><span>${esc(CAT_NAME[c] || c)}</span>${j === (flowDir() === 'rtl' ? 0 : cs.length - 1) ? `<i>${arrow}</i>` : ''}</span>`).join('') : '<span class="seg"><span>Empty</span></span>'; });
      $('.secfills', node).innerHTML = secs().map((s, i) => { const f = secsFill([s]); return `<span>Section ${i + 1} <b class="fillnum" style="color:${f >= 85 ? 'var(--green)' : f >= 40 ? 'var(--amber)' : 'var(--mut)'}">${f}%</b></span>`; }).join('');
    },
  });
  // Size each section so products show at true proportions and fill the shelf height, like a real shelf.
  // Sections wider than the screen scroll sideways.
  const secsEl = $('.secs', node);
  let whole = !isMd && localStorage.getItem('planogram.aisleView') === 'whole';
  const sizeSecs = () => {
    const box = $('.sec .box', node);
    if (!box) return;
    if (whole) { $$('.sec', node).forEach(el => { el.style.flex = '1 1 0'; }); drawMM(); return; }
    secs().forEach((s, i) => {
      const n = s.shelves.length;
      const rowPx = (box.clientHeight - 20 - 4 * (n - 1)) / n;
      const shH = s.shelves.reduce((t, sh) => t + (sh.h || 34), 0) / n;
      const px = Math.round(s.w * rowPx / shH + 20);
      const min = (secsEl.clientWidth - 16 * (secs().length - 1)) / secs().length;
      $$('.sec', node)[i].style.flex = `0 0 ${Math.max(px, min)}px`;
    });
    drawMM();
  };
  // Mini-map: one block per section, sized like the sections, with a box for the part on screen.
  function drawMM() {
    const mm = $('.aisle-mm', node); if (!mm) return;
    const els = $$('.sec', node), total = secsEl.scrollWidth || 1;
    els.forEach((el, i) => { const b = $(`[data-mm="${i}"]`, mm); if (b) { b.style.flex = `${el.offsetWidth} 1 0`; const f = secsFill([secs()[i]]); b.title = `Section ${i + 1} · ${f}% full`; } });
    const vp = $('.mm-vp', mm);
    const w = Math.min(1, secsEl.clientWidth / total), l = secsEl.scrollLeft / total;
    vp.style.left = (l * 100) + '%'; vp.style.width = (w * 100) + '%';
    mm.classList.toggle('all', w > .995);
    $$('[data-view]', node).forEach(b => b.classList.toggle('on', (b.dataset.view === 'whole') === whole));
    const note = $('.aisle-nav-note', node);
    if (note) note.textContent = w > .995 ? `All ${secs().length} sections on screen · click one to zoom in` : 'Click or drag on the map to move along the aisle';
  }
  function setView(v) {
    whole = v === 'whole';
    try { localStorage.setItem('planogram.aisleView', whole ? 'whole' : 'close'); } catch (e) {}
    ed.clearBar(); sizeSecs(); requestAnimationFrame(() => { sizeSecs(); drawMM(); });
  }
  function scrollToFrac(f, smooth) {
    const target = f * secsEl.scrollWidth - secsEl.clientWidth / 2;
    secsEl.scrollTo({ left: Math.max(0, target), behavior: smooth ? 'smooth' : 'auto' });
  }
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
  base.leave = () => { removeEventListener('resize', sizeSecs); leave0(); };
  ed.render(true);
  tray($('.tray', node), id => ed.dragProduct(id, null));
  keys(base, ed);
  $('[data-undo]', node).addEventListener('click', () => base.hist.undo());
  $('[data-save]', node).addEventListener('click', () => base.save());
  const fb = $('[data-flow]', node);
  if (fb) fb.addEventListener('click', () => { holder.flow = Object.assign({}, holder.flow, { [side]: flowDir() === 'rtl' ? 'ltr' : 'rtl' }); base.markDirty(); fb.innerHTML = `${icon(flowDir() === 'rtl' ? 'arrow-left' : 'arrow-right')} Shopper flow`; ed.render(); });
  $$('[data-side]', node).forEach(b => b.addEventListener('click', () => { if (b.dataset.side !== side) nav(`#/store/${st.id}/aisle/${a.num}/${b.dataset.side}`, { force: true }); }));
  const backToMap = e => {
    e && e.preventDefault();
    nav(`#/store/${st.id}`, { kind: 'zoom-out', focusFn: m => { const t = isMd ? m.querySelector('[data-go="multideck"] rect') : m.querySelector(`[data-aisle="${a.num}"] .hit[data-side="${side}"]`); return t && t.getBoundingClientRect(); } });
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
