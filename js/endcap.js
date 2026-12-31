import { icon } from './icons.js';
// The endcaps (two side by side, set up at the same time), designed here and sent to every store.
import { remote, saveArchive, listArchive, getArchive, hideArchive } from './storage.js';
import { isSent } from './history.js';
import { sendEndcapDialog } from './send.js';
import { ecViewHTML, isSign, signHTML, SIGN_W, SIGN_H } from './ecview.js';
import { state, persist, P, itemW, itemH, syncProducts } from './data.js';
import { loadLibrary, saveSize } from './products.js';
import { esc, $, $$, toast, history, clone, dialog, drag, makeGhost, el, localDay, flowZoom, wheelZoom, setUndo, sendOff, showBar } from './util.js';
import { topbar, bindNav } from './ui.js';
import { parseCSV } from './sheet.js';
import { rowsFromPaste, fetchFeed, feedInfo, themesOf, themeId, itemFromRow, feedRow, diffFeed, estimateDims } from './formsheet.js';
import { photoOf, photoAspect, ensurePhotos } from './photos.js';
import { googleSignedIn, preloadGoogle } from './google.js';
import { nav } from './app.js';

const fmtDate = d => { if (!d) return ''; const t = new Date(d + 'T12:00'); return isNaN(t) ? d : t.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); };
const ago = iso => { const t = Date.parse(iso); if (!t) return 'some time ago'; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString(); };
const DEFAULT_SIGNS = ['Fresh picks this week', 'More fresh picks'];
let feedCache = null; // { at, rows } from the Google script, shared between visits to this screen

export function endcapScreen(node) {
  const S = state();
  S.settings = S.settings || {};
  syncProducts(); // an endcap opened from History may hold old sizes
  let ec = S.endcap;
  let sel = null;          // selected item key
  let dropKey = null;
  let pending = null;      // differences between the form and this endcap (null = not checked yet)
  const api = () => S.settings.api;
  const byKey = () => Object.fromEntries(ec.items.map(i => [i.key, i]));
  // Endcap 1 rows live in ec.shelves, endcap 2 in ec.shelves2. Both share width, shelf count and eye level.
  const caps = () => [ec.shelves, ec.shelves2];
  const allRows = () => caps().flat();
  const onBoard = () => new Set(allRows().flat());
  const productCount = () => [...onBoard()].filter(k => !isSign(byKey()[k])).length; // sign holders aren't products
  // Every endcap has one sign holder. Until it is on a shelf it waits in "Not on the endcap".
  function ensureSigns() {
    let added = false;
    [0, 1].forEach(c => {
      const key = 'sign' + (c + 1);
      if (!ec.items.find(i => i.key === key)) { ec.items.push({ key, kind: 'sign', name: `Sign holder · endcap ${c + 1}`, text: ec.title || '', sub: '', w: SIGN_W, h: SIGN_H, f: 1 }); added = true; }
    });
    return added;
  }
  const without = key => { ec.shelves = ec.shelves.map(r => r.filter(k => k !== key)); ec.shelves2 = ec.shelves2.map(r => r.filter(k => k !== key)); };
  const sent = {};         // History entry -> how it was sent, so Undo after sending can't turn it back into a draft
  let zoom = null;         // px width of one endcap; null = fit to screen
  const hist = history(() => ({ endcap: S.endcap, sizes: S.settings.sizes }), v => { if (sent[v.endcap.archId]) v.endcap.sentMeta = sent[v.endcap.archId]; S.endcap = v.endcap; S.settings.sizes = v.sizes; ec = v.endcap; syncProducts(); draw(); }, () => { const u = $('[data-undo]', node); if (u) setUndo(u, hist.size); });
  let unsaved = false;      // changed since the last Save (shown on the Save button)
  const drawSave = () => {
    const b = $('[data-keep]', node); if (!b) return;
    const saved = !unsaved && !!ec.archId;
    b.classList.toggle('saved', saved);
    $('[data-keep-t]', b).textContent = saved ? 'Saved ✓' : 'Save';
    $('.unsaved-dot', b).hidden = !unsaved;
  };
  const commit = () => { persist(); unsaved = true; drawSave(); };
  const srcOf = it => (P[it.id] && P[it.id].src) || photoOf(it);

  node.innerHTML = topbar([['Planogram', '#/'], ['Endcap']],
    `<button class="pill" data-history title="Past endcaps and planograms">${icon('history')} History</button><button class="pill" data-sheet aria-haspopup="menu" title="The Weekly Specials Form: check for changes or import a promo">${icon('sheet')} Sheet<span class="badge sheet-n" hidden></span>${icon('chevron-down')}</button><span class="tsep" aria-hidden="true"></span><button class="pill" data-undo disabled title="Nothing to undo yet">${icon('undo-2')} Undo</button><button class="pill" data-keep title="Save this endcap in History (Ctrl+S). Saving again updates the same one.">${icon('save')} <span data-keep-t>Save</span><span class="unsaved-dot" hidden></span></button><button class="pill dk" data-send>${icon('rocket')} Send</button>`) + `
  <div class="card ec-main">
    <div class="ec-head"><b class="ec-title" style="outline:none" spellcheck="false" title="Click to rename">${esc(ec.title)}</b><span class="tag ec-meta"></span><button class="pill sm" data-drafts title="Endcaps you saved but have not sent">${icon('pencil')} Drafts</button><button class="pill sm" data-clear title="Take everything off and start with an empty endcap">${icon('trash-2')} Clear</button><span class="ec-src mut"></span><span class="ec-fit"></span></div>
    <div class="ec-row">
      <div class="ec-stage"><div class="ec-world">${[0, 1].map(c => `<div class="ec-unit" data-cap="${c}"><div class="ec-sign" data-cap="${c}" spellcheck="false" title="Click to type the sign">${esc(c ? ec.sign2 : ec.sign)}</div><div class="ec-body" data-cap="${c}"></div><div class="ec-lbl mut">Endcap ${c + 1}</div></div>`).join('<div class="ec-gap"></div>')}</div></div>
      <div class="ec-missing card" hidden></div>
    </div>
    <div class="zoom-ctl"><button data-z="-1" aria-label="Zoom out" title="Zoom out (Ctrl + scroll)">${icon('minus')}</button><button data-zfit title="Fit both endcaps on screen">Fit</button><button data-z="1" aria-label="Zoom in" title="Zoom in (Ctrl + scroll)">${icon('plus')}</button></div>
  </div>
  <div class="tb-handle" aria-hidden="true"></div>
  <div class="toolbar hide"><button class="on">${icon('mouse-pointer-2')} Select</button><button data-shelves>${icon('rows-3')} Shelves</button><button data-spread2 title="Spread items evenly so no shelf hangs over">${icon('move-horizontal')} Spread evenly</button></div>`;
  bindNav(node, nav);

  const stage = $('.ec-stage', node);
  const body = stage; // all shelves of both endcaps

  // Items are drawn at true proportions against the endcap width (cqw), so they touch side by side.
  // it.s = how many high the item is stacked.
  function itemHTML(it, k = 1) {
    if (isSign(it)) return `<div class="it sign${it.key === sel ? ' sel' : ''}${it.key === dropKey ? ' drop-in' : ''}" data-key="${esc(it.key)}" title="Sign holder: double-click to type on it, drag to move it" style="width:${itemW(it) / ec.w * 100 * k}%">${signHTML(it, ec.w, k)}<button class="itx" data-x title="Take off the shelf" aria-label="Take the sign holder off the shelf">${icon('x')}</button></div>`;
    const src = srcOf(it);
    const st = it.s || 1;
    const w = itemW(it) * it.f / ec.w * 100 * k;
    const hCq = itemH(it) / ec.w * 100 * k;
    const unit = src ? `<img src="${src}" alt="">` : `<span class="ph" style="height:${hCq}cqw">${esc((it.name || '').slice(0, 28))}</span>`;
    const col = `<span class="col" style="width:${100 / it.f}%">${unit.repeat(st)}</span>`;
    return `<div class="it${it.key === sel ? ' sel' : ''}${it.key === dropKey ? ' drop-in' : ''}" data-key="${esc(it.key)}" title="${esc(it.name)}${it.size ? ' · ' + esc(it.size) : ''} · ${it.f} facing${it.f > 1 ? 's' : ''}${st > 1 ? ` · stacked ${st} high` : ''}" style="width:${w}%">${col.repeat(it.f)}<i class="hd l" data-h="l"></i><i class="hd r" data-h="r"></i><button class="itx" data-x title="Remove from the endcap" aria-label="Remove ${esc(it.name)}">${icon('x')}</button></div>`;
  }
  const ecShelfH = () => 213 / ec.shelves.length - 4; // cm, GUESS: 7 ft endcap split evenly
  const canStack = (it, n) => n >= 1 && itemH(it) * n <= ecShelfH() + .01;
  function setS(it, n) { if (n === (it.s || 1) || !canStack(it, n)) return; hist.push(); if (n > 1) it.s = n; else delete it.s; commit(); draw(); }

  function draw(stagger) {
    const K = byKey();
    caps().forEach((rows, c) => { $(`.ec-body[data-cap="${c}"]`, node).innerHTML = rows.map((row, ri) => {
      const used = row.reduce((t, k) => t + (K[k] ? itemW(K[k]) * K[k].f : 0), 0);
      const over = used > ec.w + .01;
      const k = over && ec.squeeze ? ec.w / used : 1; // squeeze: draw a too-full shelf smaller so it fits (view only)
      return `<div class="ec-shelf${ec.eye.includes(ri) ? ' eye' : ''}${over ? ' over' : ''}${k < 1 ? ' squeezed' : ''}" data-cap="${c}" data-row="${ri}" style="height:${ecShelfH() / ec.w * 100}cqw">${ec.eye.includes(ri) && ri === ec.eye[0] ? '<span class="eyelbl">eye level</span>' : ''}${row.map(x => K[x] ? itemHTML(K[x], k) : '').join('')}<span class="gauge" style="position:absolute;right:2px;top:2px;font-size:11px;font-variant-numeric:tabular-nums;color:${over ? 'var(--red)' : 'var(--mut)'}" title="${over ? (k < 1 ? 'Too full: squeezed to fit on screen only' : 'Too full: items hang past the end') : 'Shelf filled'}">${Math.round(used / ec.w * 100)}%${k < 1 ? ' squeezed' : ''}</span></div>`;
    }).join(''); });
    if (stagger) $$('.it', body).forEach((n, i) => { n.classList.add('drop-in'); n.style.animationDelay = Math.min(i * 10, 240) + 'ms'; });
    dropKey = null;
    const full = allRows().filter(r => r.reduce((t, x) => t + (K[x] ? itemW(K[x]) * K[x].f : 0), 0) > ec.w + .01).length;
    $('.ec-fit', node).innerHTML = full || ec.squeeze ? `<button class="pill" data-spread title="Move items between shelves, in the same order, so each shelf is filled about the same and none hangs over">${icon('rows-3')} Spread evenly</button><label class="sqz" title="Draw a too-full shelf a little smaller so it fits. Screen only: sizes don't change."><input type="checkbox" data-squeeze${ec.squeeze ? ' checked' : ''}> Squeeze to fit</label>` : '';
    const n = productCount();
    $('.ec-meta', node).textContent = `${Math.round(ec.w / 30.48)} ft · ${ec.shelves.length} shelves · 2 endcaps · ${n} items`;
    $('.ec-src', node).textContent = ec.feed ? `From the form: ${ec.feed.theme}${ec.feed.start ? ` · promo ${fmtDate(ec.feed.start)} – ${fmtDate(ec.feed.end)}` : ''}` : (ec.source && ec.source.label) || '';
    $('.ec-title', node).textContent = ec.title;
    $$('.ec-sign', node).forEach(s => { if (s.contentEditable !== 'true') s.textContent = s.dataset.cap === '1' ? ec.sign2 : ec.sign; });
    bindItems();
    drawSel();
    drawMissing();
    drawBadge();
    ensurePhotos(ec.items, api(), photosIn);
  }

  // A photo arrived: use its shape to correct the estimated size once, then redraw.
  let redrawT = null;
  function photosIn() {
    let changed = false;
    ec.items.forEach(it => {
      if (it.est === 1 && it.plu && photoAspect.has(it.plu)) {
        Object.assign(it, estimateDims(it.size, photoAspect.get(it.plu)), { est: 2 });
        const hMax = ecShelfH() - 1;
        if (it.h > hMax) { it.w = +(it.w * hMax / it.h).toFixed(1); it.h = +hMax.toFixed(1); }
        changed = true;
      }
    });
    if (changed) commit();
    clearTimeout(redrawT); redrawT = setTimeout(() => draw(), 60);
  }

  // Small bar above the selected item: facings, stacking and size. Delete is the × on the item.
  function drawSel() {
    $$('.selbar').forEach(x => x.remove());
    const it = sel && byKey()[sel];
    const n = sel && $(`.it[data-key="${CSS.escape(sel)}"]`, node);
    if (!it || !n) return;
    if (isSign(it)) {
      const bar = el(`<div class="selbar card"><span class="nm">Sign holder</span><button class="szb" data-edit>${icon('pencil')} Type on the sign</button></div>`);
      showBar(bar, n, 10);
      $('[data-edit]', bar).addEventListener('click', () => signDialog(it));
      return;
    }
    const st = it.s || 1, up = canStack(it, st + 1);
    const bar = el(`<div class="selbar card"><span class="nm" title="${esc(it.name)}">${esc(it.name)}</span>
      <span class="grp"><button data-f="-1" aria-label="One less facing" ${it.f < 2 ? 'disabled' : ''}>${icon('minus')}</button><b>${it.f} facing${it.f > 1 ? 's' : ''}</b><button data-f="1" aria-label="One more facing">${icon('plus')}</button></span>
      <span class="grp" title="${up || st > 1 ? 'Stack this item on top of itself' : 'Too tall to stack on this shelf'}"><button data-s="-1" aria-label="Stack one lower" ${st < 2 ? 'disabled' : ''}>${icon('minus')}</button><b title="Stacked ${st} high">${st > 1 ? st : 'Stack'}</b><button data-s="1" aria-label="Stack one higher" ${up ? '' : 'disabled'}>${icon('plus')}</button></span>
      <button class="szb" data-size title="Width × height on the shelf${it.est ? ' (estimated, click to correct)' : ''}">${Math.round(itemW(it))} × ${Math.round(itemH(it))} cm${it.est ? ' ~' : ''}</button></div>`);
    showBar(bar, n, 10);
    $$('[data-f]', bar).forEach(b => b.addEventListener('click', () => setF(it, it.f + +b.dataset.f)));
    $$('[data-s]', bar).forEach(b => b.addEventListener('click', () => setS(it, st + +b.dataset.s)));
    $('[data-size]', bar).addEventListener('click', () => sizeDialog(it));
  }

  function signDialog(it) {
    dialog(`<h2>Sign holder</h2><div class="mut" style="margin-top:4px">What this endcap's sign says.</div>
      <label style="display:block;margin-top:16px"><div class="mut" style="font-size:13px">Big text</div><input class="field" data-sgt maxlength="40" value="${esc(it.text || '')}"></label>
      <label style="display:block;margin-top:12px"><div class="mut" style="font-size:13px">Small line (optional)</div><input class="field" data-sgs maxlength="40" value="${esc(it.sub || '')}" placeholder="e.g. Fresh start deals"></label>
      <div class="foot"><span></span><span class="row"><button class="pill flat" data-x>Cancel</button><button class="pill ac" data-ok>Save</button></span></div>`, (d, close) => {
      $('[data-x]', d).addEventListener('click', close);
      $('[data-sgt]', d).focus();
      const save = () => { hist.push(); it.text = $('[data-sgt]', d).value.trim(); it.sub = $('[data-sgs]', d).value.trim(); commit(); close(); draw(); };
      $('[data-ok]', d).addEventListener('click', save);
      $$('input', d).forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') save(); }));
    });
  }

  function sizeDialog(it) {
    dialog(`<h2>Size on the shelf</h2><div class="mut" style="margin-top:4px">${esc(it.name)}${it.size ? ' · ' + esc(it.size) : ''}${it.est ? `<br>${it.est === 3 ? 'Estimated in the product library.' : 'Estimated from the pack size and photo.'} Type the real size if you know it.` : ''}<br>The new size is used on both endcaps and every planogram.</div>
      <div style="display:flex;gap:14px;margin-top:18px"><label style="flex:1"><div class="mut" style="font-size:13px">Width (cm)</div><input class="field" type="number" min="1" max="120" step=".5" value="${Math.round(itemW(it) * 2) / 2}" data-w></label><label style="flex:1"><div class="mut" style="font-size:13px">Height (cm)</div><input class="field" type="number" min="1" max="60" step=".5" value="${Math.round(itemH(it) * 2) / 2}" data-h></label></div>
      <div class="foot"><span></span><span class="row"><button class="pill flat" data-x>Cancel</button><button class="pill ac" data-ok>Save</button></span></div>`, (d, close) => {
      $('[data-x]', d).addEventListener('click', close);
      $('[data-ok]', d).addEventListener('click', () => {
        const w = +$('[data-w]', d).value, h = +$('[data-h]', d).value;
        if (!(w > 0 && h > 0)) return;
        hist.push(); saveSize(it, w, h); syncProducts(); // every item and planogram with this product
        commit(); close(); draw();
      });
    });
  }

  function setF(it, f) { if (isSign(it) || f < 1 || f === it.f) return; hist.push(); it.f = f; commit(); draw(); }
  function removeSel() {
    if (!sel) return;
    hist.push();
    without(sel);
    commit(); toast((ec.feed && ec.feed.rows[sel]) || isSign(byKey()[sel]) ? 'Removed. It waits in “Not on the endcap” on the right.' : 'Removed from the endcap. Undo brings it back.'); sel = null; draw();
  }

  // Where a dragged product would land.
  function dropTarget(e, skip) {
    $$('.ec-shelf.drop', body).forEach(s => s.classList.remove('drop'));
    $$('.ins', body).forEach(x => x.remove());
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const sh = under && under.closest('.ec-shelf');
    if (!sh) return null;
    const ri = +sh.dataset.row, c = +sh.dataset.cap;
    const its = $$('.it', sh).filter(x => x !== skip);
    let idx = its.length, x = null;
    for (let k = 0; k < its.length; k++) { const r = its[k].getBoundingClientRect(); if (e.clientX < r.left + r.width / 2) { idx = k; x = r.left; break; } }
    const sr = sh.getBoundingClientRect();
    if (x == null) x = its.length ? its[its.length - 1].getBoundingClientRect().right + 2 : sr.left + 2;
    sh.classList.add('drop');
    sh.appendChild(el(`<i class="ins" style="left:${x - sr.left}px"></i>`));
    return { c, ri, idx };
  }
  const clearDrop = () => { $$('.ins', body).forEach(x => x.remove()); $$('.ec-shelf.drop', body).forEach(s => s.classList.remove('drop')); };
  const tipFor = t => `Endcap ${t.c + 1} · Shelf ${t.ri + 1}${ec.eye.includes(t.ri) ? ' · eye level' : ''}`;

  function bindItems() {
    $$('.it', body).forEach(n => {
      const key = n.dataset.key;
      const x = $('.itx', n);
      if (x) {
        x.addEventListener('pointerdown', e => e.stopPropagation());
        x.addEventListener('click', e => { e.stopPropagation(); sel = key; removeSel(); });
      }
      // side handles: facings
      $$('.hd', n).forEach(h => {
        let it, w0, unit, tip;
        drag(h, {
          threshold: 1,
          onStart() {
            it = byKey()[key]; w0 = n.getBoundingClientRect().width; unit = w0 / it.f;
            hist.push();
            tip = el(`<div class="ftip pill ac"></div>`); document.body.appendChild(tip);
          },
          onMove(e, dx) {
            const f = Math.max(1, Math.round((w0 + (h.dataset.h === 'r' ? dx : -dx)) / unit));
            if (f !== it.f) { it.f = f; const nn = el(itemHTML(it)); n.style.width = nn.style.width; n.innerHTML = nn.innerHTML; }
            tip.innerHTML = `${icon('move-horizontal')} ${it.f} facing${it.f > 1 ? 's' : ''}`;
            const r = n.getBoundingClientRect();
            tip.style.left = (r.right + 14) + 'px'; tip.style.top = (r.top + r.height / 2 - 18) + 'px';
          },
          onEnd() { tip.remove(); commit(); draw(); },
        });
      });
      // item body: select or move
      let g, target;
      drag(n, {
        filter: e => !e.target.classList.contains('hd') && !e.target.closest('.itx'),
        onClick() { sel = sel === key ? null : key; draw(); },
        onStart() {
          const it = byKey()[key];
          g = makeGhost(srcOf(it), '#cbbfae', `×${it.f}`);
          n.style.opacity = '.3';
          sel = key;
        },
        onMove(e) {
          g.move(e.clientX, e.clientY);
          target = dropTarget(e, n);
          g.tip(target ? tipFor(target) : '');
        },
        onEnd() {
          g.remove(); clearDrop();
          if (!target) { draw(); return; }
          hist.push();
          without(key);
          caps()[target.c][target.ri].splice(target.idx, 0, key);
          dropKey = key;
          commit(); draw();
        },
      });
    });
  }

  // ---------- items from the form that are not on the endcap ----------
  // Anything the form marks End Cap for this theme shows here until it is back on a shelf.
  // To stop seeing one: put it on the endcap, or take "End Cap" off it in the form and Check for changes.
  function missingItems() {
    const on = onBoard(), K = byKey();
    const signs = ec.items.filter(i => isSign(i) && !on.has(i.key));
    if (!ec.feed) return signs;
    return [...signs, ...Object.keys(ec.feed.rows).filter(k => !on.has(k)).map(k => K[k] || addItemFromFeed(k))];
  }
  function addItemFromFeed(k) {
    const r = ec.feed.rows[k];
    const it = itemFromRow({ ...r, plu: r.plu, theme: ec.feed.theme });
    ec.items.push(it);
    return it;
  }
  function drawMissing() {
    const box = $('.ec-missing', node);
    const miss = missingItems();
    const was = !box.hidden;
    box.hidden = !miss.length;
    $('.ec-main', node).classList.toggle('has-miss', !!miss.length);
    if (was !== !box.hidden) requestAnimationFrame(() => { if (zoom == null || Math.abs(zoom - fitW()) < 40) fit(); });
    if (!miss.length) { box.innerHTML = ''; return; }
    box.innerHTML = `<div class="mh"><b>Not on the endcap</b><span class="tag">${miss.length}</span></div><div class="mut" style="font-size:12px;margin:2px 0 8px">${miss.every(isSign) ? 'Drag the sign holder onto a shelf, or press +.' : 'Marked End Cap in the form, and the sign holders. Drag onto a shelf, or press +.'}</div>
      <div class="ml">${miss.map(it => { const s = srcOf(it); return `<div class="mi${isSign(it) ? ' misign' : ''}" data-key="${esc(it.key)}" title="${esc(it.name)}">${isSign(it) ? '<span class="ph sgn"></span>' : s ? `<img src="${s}" alt="">` : '<span class="ph"></span>'}<span class="nm">${esc(it.name)}<small class="mut">${esc(it.size || '')}</small></span><button data-add aria-label="Add ${esc(it.name)}" title="Put on the shelf with the most room">${icon('plus')}</button></div>`; }).join('')}</div>`;
    $$('.mi', box).forEach(row => {
      const key = row.dataset.key;
      $('[data-add]', row).addEventListener('pointerdown', e => e.stopPropagation());
      $('[data-add]', row).addEventListener('click', () => { hist.push(); placeBest(key); dropKey = key; commit(); draw(); });
      let g, target;
      drag(row, {
        filter: e => !e.target.closest('[data-add]'),
        onStart() { const it = byKey()[key]; g = makeGhost(srcOf(it), '#cbbfae', '+1'); },
        onMove(e) { g.move(e.clientX, e.clientY); target = dropTarget(e); g.tip(target ? tipFor(target) : ''); },
        onEnd() { g.remove(); clearDrop(); if (!target) return; hist.push(); caps()[target.c][target.ri].splice(target.idx, 0, key); dropKey = key; commit(); draw(); },
      });
    });
  }
  // Put an item on the shelf with the most free room (both endcaps).
  function placeBest(key) {
    const K = byKey(), it = K[key];
    let best = null, room = -Infinity;
    const own = isSign(it) ? +key.slice(4) - 1 : -1; // a sign holder goes on its own endcap
    caps().forEach((rows, c) => rows.forEach((row, ri) => {
      if (own >= 0 && c !== own) return;
      const free = ec.w - row.reduce((t, k) => t + (K[k] ? itemW(K[k]) * K[k].f : 0), 0);
      if (free > room + .01) { room = free; best = { c, ri }; }
    }));
    if (best) caps()[best.c][best.ri].push(key);
    return it;
  }
  // Lay items out across both endcaps, shelf by shelf, so every shelf gets about the same width.
  // Each item goes to the shelf where the middle of it falls when all items are lined up end to end.
  function pack(keys) {
    const K = byKey(), rows = allRows();
    rows.forEach(r => r.splice(0));
    const ws = keys.map(k => itemW(K[k]) * K[k].f);
    // Fill shelf by shelf in order; each shelf aims for an equal share of what is still left,
    // so one very wide item can't leave the other shelves empty.
    let left = ws.reduce((a, b) => a + b, 0), r = 0, used = 0;
    keys.forEach((k, i) => {
      const target = left / (rows.length - r);
      if (rows[r].length && used + ws[i] / 2 > target && r < rows.length - 1 && keys.length - i >= 1) { left -= used; r++; used = 0; }
      rows[r].push(k); used += ws[i];
    });
    unOverflow();
  }
  // Keep the order but nudge end items to a neighbouring shelf that has room, until no shelf hangs over.
  function unOverflow() {
    const K = byKey(), rows = allRows();
    const wOf = k => K[k] ? itemW(K[k]) * K[k].f : 0;
    const used = r => r.reduce((t, k) => t + wOf(k), 0);
    for (let pass = 0; pass < 200; pass++) {
      let moved = false;
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        if (used(r) <= ec.w + .01 || r.length < 2) continue;
        const nx = rows[i + 1], pv = rows[i - 1];
        if (nx && used(nx) + wOf(r[r.length - 1]) <= ec.w + .01) { nx.unshift(r.pop()); moved = true; }
        else if (pv && used(pv) + wOf(r[0]) <= ec.w + .01) { pv.push(r.shift()); moved = true; }
        else if (nx && used(nx) < used(r) - wOf(r[r.length - 1])) { nx.unshift(r.pop()); moved = true; } // pass the extra down to find room further on
      }
      if (!moved) break;
    }
  }
  // Sign holders stay where you put them; only products move.
  function packKeepingSigns(keys) {
    const K = byKey(), keep = [];
    caps().forEach((rows, c) => rows.forEach((r, ri) => r.forEach((k, i) => { if (isSign(K[k])) keep.push({ k, c, ri, i }); })));
    pack(keys.filter(k => !isSign(K[k])));
    keep.forEach(x => caps()[x.c][x.ri].splice(Math.min(x.i, caps()[x.c][x.ri].length), 0, x.k));
  }
  function spread() {
    hist.push();
    packKeepingSigns(allRows().flat());
    commit(); draw(); toast('Spread evenly across both endcaps');
  }

  // ---------- keyboard ----------
  const onKey = e => {
    if ((e.metaKey || e.ctrlKey) && ['=', '+', '-', '_', '0'].includes(e.key)) {
      e.preventDefault(); // like Google Slides: zoom the endcaps, not the page
      if (e.key === '0') toFit(); else zoomBy(e.key === '-' || e.key === '_' ? 1 / 1.4 : 1.4);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveNow(); return; }
    if (e.target.closest && e.target.closest('input,textarea,select,[contenteditable=true]')) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); removeSel(); }
    const it = sel && byKey()[sel];
    if (it && (e.key === '+' || e.key === '=')) setF(it, it.f + 1);
    if (it && (e.key === '-' || e.key === '_')) setF(it, it.f - 1);
    if (it && e.key === 'ArrowUp') { e.preventDefault(); setS(it, (it.s || 1) + 1); }
    if (it && e.key === 'ArrowDown') { e.preventDefault(); setS(it, (it.s || 1) - 1); }
    if (e.key === 'Escape' && sel) { sel = null; draw(); }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (hist.undo()) commit(); }
  };
  addEventListener('keydown', onKey);

  // ---------- header signs + title: click and type ----------
  const editable = (n, field) => {
    if (n.contentEditable === 'true') return;
    n.contentEditable = 'true'; n.focus(); document.getSelection().selectAllChildren(n);
    n.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); n.blur(); } if (e.key === 'Escape') { n.textContent = ec[field]; n.blur(); } };
    n.onblur = () => { n.contentEditable = 'false'; const v = n.textContent.trim(); if (v && v !== ec[field]) { hist.push(); ec[field] = v.slice(0, 60); commit(); } n.textContent = ec[field]; };
  };
  $$('.ec-sign', node).forEach(n => { n.addEventListener('pointerdown', e => e.stopPropagation()); n.addEventListener('click', () => editable(n, n.dataset.cap === '1' ? 'sign2' : 'sign')); });
  $('.ec-title', node).addEventListener('click', e => editable(e.currentTarget, 'title'));
  $('[data-undo]', node).addEventListener('click', () => { if (hist.undo()) commit(); });
  // One "Sheet" button: a small menu with Check for changes and Import.
  $('[data-sheet]', node).addEventListener('click', e => {
    e.stopPropagation();
    const open = $('.sheet-menu:not(.out)'); if (open) { open.close(); return; }
    const n = pending ? pending.length : 0;
    const r = e.currentTarget.getBoundingClientRect();
    const m = document.createElement('div');
    m.className = 'sheet-menu'; m.setAttribute('role', 'menu');
    m.style.top = (r.bottom + 8) + 'px'; m.style.right = Math.max(12, innerWidth - r.right) + 'px';
    m.innerHTML = `<button role="menuitem" data-m="check">${icon('refresh-cw')}<span><b>${n ? `Review ${n} change${n > 1 ? 's' : ''} from the form` : 'Check for changes'}</b><small>${n ? 'Tick the ones to apply. Nothing changes until you do.' : 'Compare this endcap with the Weekly Specials Form.'}</small></span>${n ? `<span class="badge">${n}</span>` : ''}</button><button role="menuitem" data-m="import">${icon('sheet')}<span><b>Import a promo from the form</b><small>Bring in the End Cap items of a theme.</small></span></button><button role="menuitem" data-m="paste">${icon('clipboard-paste')}<span><b>Paste rows</b><small>Copy rows from the form and paste them here.</small></span></button>`;
    document.body.appendChild(m);
    const close = () => { sendOff(m); removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc1, true); };
    m.close = close;
    const away = ev => { if (!m.contains(ev.target) && !ev.target.closest('[data-sheet]')) close(); };
    const esc1 = ev => { if (ev.key === 'Escape') close(); };
    addEventListener('pointerdown', away, true); addEventListener('keydown', esc1, true);
    m.addEventListener('click', ev => { const b = ev.target.closest('[data-m]'); if (!b) return; close(); if (b.dataset.m === 'check') checkDialog(); else importDialog(b.dataset.m === 'paste'); });
  });
  $('[data-history]', node).addEventListener('click', () => nav('#/history'));
  $('[data-drafts]', node).addEventListener('click', draftsDialog);
  $('[data-clear]', node).addEventListener('click', clearDialog);
  $('[data-send]', node).addEventListener('click', sendDialog);
  $('[data-shelves]', node).addEventListener('click', shelvesDialog);
  $('.ec-head', node).addEventListener('click', e => { if (e.target.closest('[data-spread]')) spread(); });
  $('[data-spread2]', node).addEventListener('click', spread);
  $('.ec-head', node).addEventListener('change', e => { if (e.target.matches('[data-squeeze]')) { hist.push(); if (e.target.checked) ec.squeeze = true; else delete ec.squeeze; commit(); draw(); } });
  async function saveNow() { try { const again = !!ec.archId; await archive('Saved'); unsaved = false; drawSave(); toast(again ? 'Saved ✓ (updated the same endcap)' : 'Saved ✓'); } catch (e) { toast('Not saved. Check your internet and press Save again. ' + e.message); } }
  $('[data-keep]', node).addEventListener('click', saveNow);
  drawSave();

  // ---------- toolbar: hidden until the mouse goes to the bottom of the screen ----------
  const tb = $('.toolbar', node);
  let tbT = null;
  const onMouse = e => {
    const near = e.clientY > innerHeight - 90 && Math.abs(e.clientX - innerWidth / 2) < 360;
    if (near || tb.matches(':hover')) { clearTimeout(tbT); tb.classList.remove('hide'); }
    else if (!tb.classList.contains('hide') && !tbT) tbT = setTimeout(() => { tbT = null; if (!tb.matches(':hover')) tb.classList.add('hide'); }, 500);
  };
  addEventListener('mousemove', onMouse, { passive: true });

  // ---------- zoom (Ctrl + scroll, like Google Slides), scroll, and drag to move around ----------
  // Sizes inside an endcap are in cqw (% of its width), so zooming just changes the endcap's width.
  const GAP = .3; // gap between the two endcaps, as a share of one endcap's width
  const fitW = () => Math.max(120, Math.min((stage.clientWidth - 48) / (2 + GAP), (stage.clientHeight - 40 - 98 - ec.shelves.length * 12) / (ec.shelves.length * ecShelfH() / ec.w)));
  function applyZoom(u, cx, cy) {
    // keep the point under the mouse (or the middle of the view) in place while zooming
    const sr = stage.getBoundingClientRect();
    if (cx == null) { cx = sr.left + stage.clientWidth / 2; cy = sr.top + stage.clientHeight / 2; }
    const u0 = $('.ec-unit', node), r0 = u0.getBoundingClientRect();
    const fx = (cx - r0.left) / (r0.width || 1), fy = (cy - r0.top) / (r0.height || 1);
    zoom = u;
    $$('.selbar').forEach(x => x.remove());
    $$('.ec-unit', node).forEach(n => { n.style.width = u + 'px'; });
    $('.ec-gap', node).style.width = (u * GAP) + 'px';
    const r1 = u0.getBoundingClientRect();
    stage.scrollLeft += r1.left + fx * r1.width - cx;
    stage.scrollTop += r1.top + fy * r1.height - cy;
    $('[data-zfit]', node).textContent = Math.abs(u - fitW()) < 1 ? 'Fit' : Math.round(u / fitW() * 100) + '%';
  }
  const clampZ = u => Math.max(fitW() * .5, Math.min(fitW() * 6, u));
  const zoomer = flowZoom((f, cx, cy) => { const u = zoom * f; applyZoom(clampZ(u), cx, cy); if (clampZ(u) !== u) return 0; });
  const zoomBy = zoomer.by;
  const fit = () => { zoomer.stop(); applyZoom(fitW()); };
  const toFit = () => { zoomer.stop(); zoomBy(fitW() / zoom); };
  stage.addEventListener('scroll', () => $$('.selbar').forEach(x => x.remove()), { passive: true });
  // Ctrl + scroll (and trackpad pinch, which the browser sends as Ctrl + scroll) zooms; plain scroll scrolls.
  const onWheel = e => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault(); // stop the browser zooming the whole page
    const sr = stage.getBoundingClientRect();
    const inside = e.clientX >= sr.left && e.clientX <= sr.right && e.clientY >= sr.top && e.clientY <= sr.bottom;
    zoomBy(wheelZoom(e), inside ? e.clientX : null, inside ? e.clientY : null);
  };
  addEventListener('wheel', onWheel, { passive: false });
  $$('[data-z]', node).forEach(b => b.addEventListener('click', () => zoomBy(+b.dataset.z > 0 ? 1.4 : 1 / 1.4)));
  $('[data-zfit]', node).addEventListener('click', toFit);
  // hold and drag anywhere that is not a product to move around (also with the middle mouse button)
  stage.addEventListener('pointerdown', e => {
    if ((e.button !== 0 && e.button !== 1) || e.target.closest('.it,.ec-sign,.hd')) return;
    if (e.button === 1) e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY, l0 = stage.scrollLeft, t0 = stage.scrollTop;
    let moved = false;
    const mv = ev => { if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) > 4) { moved = true; stage.classList.add('panning'); } stage.scrollLeft = l0 - (ev.clientX - x0); stage.scrollTop = t0 - (ev.clientY - y0); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); stage.classList.remove('panning'); if (!moved && sel) { sel = null; draw(); } };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
  const onResize = () => { if (zoom == null || Math.abs(zoom - fitW()) < 2) fit(); };
  addEventListener('resize', onResize);

  // double-click a sign holder to type on it (on the stage, since a click redraws the items)
  let lastTap = { key: null, t: 0 };
  body.addEventListener('pointerdown', e => {
    const n = e.target.closest('.it.sign'); if (!n || e.target.closest('.itx')) return;
    const now = Date.now(), key = n.dataset.key;
    if (lastTap.key === key && now - lastTap.t < 450) { lastTap = { key: null, t: 0 }; const it = byKey()[key]; if (it) setTimeout(() => signDialog(it), 0); return; }
    lastTap = { key, t: now };
  }, true);
  if (ensureSigns()) commit();
  draw(true);
  fit();
  requestAnimationFrame(fit);
  // (with Google sign-in, the check waits for a click: a sign-in window should never pop up by itself)
  preloadGoogle();
  loadLibrary().then(() => { if (!api() || api().url) checkQuietly(); });

  // ---------- History ----------
  const snapshot = () => clone({ title: ec.title, sign: ec.sign, sign2: ec.sign2, w: ec.w, shelves: ec.shelves, shelves2: ec.shelves2, eye: ec.eye, items: ec.items, feed: ec.feed || null });
  // One History entry per endcap: saving again (or sending) updates the same entry.
  function archive(reason, extra = {}) {
    const n = productCount();
    if (!ec.archId) { ec.archId = `archive:endcap:${Date.now()}`; commit(); }
    return saveArchive(ec.archId, { kind: 'endcap', status: 'draft', title: ec.title, theme: ec.feed ? ec.feed.theme : '', start: ec.feed ? ec.feed.start : '', end: ec.feed ? ec.feed.end : '', items: n, reason, ...(ec.sentMeta || {}), ...extra }, snapshot());
  }
  // After sending: start a fresh, empty endcap (same shelves) for the next theme.
  function blankEndcap() {
    const nS = ec.shelves.length;
    Object.assign(ec, { title: 'New endcap', sign: DEFAULT_SIGNS[0], sign2: DEFAULT_SIGNS[1], items: [], shelves: Array.from({ length: nS }, () => []), shelves2: Array.from({ length: nS }, () => []), feed: null, source: null, prevTitle: '' });
    delete ec.archId; delete ec.sentMeta; delete ec.squeeze;
    pending = []; sel = null; unsaved = false;
    ensureSigns();
  }

  // ---------- dialogs ----------
  // Every change is saved as the endcap on screen, so emptying it is a choice of its own: keep a copy or not.
  function clearDialog() {
    if (!ec.items.some(i => !isSign(i))) { toast('The endcap is already empty.'); return; }
    const clear = () => { hist.push(); blankEndcap(); commit(); unsaved = false; drawSave(); draw(); fit(); toast('This is an empty endcap now. Undo brings the last one back.'); };
    const kept = ec.archId ? `The copy in ${ec.sentMeta ? 'History' : 'Drafts'} stays as you last saved it.` : 'It is not in Drafts yet.';
    dialog(`<h2>Clear this endcap?</h2><div class="mut" style="margin-top:4px">Everything comes off both endcaps. ${kept} Endcaps you sent are not changed.</div>
      <div class="foot"><button class="pill flat" data-x>Cancel</button><span class="row"><button class="pill" data-keepit>${icon('save')} Save it, then clear</button><button class="pill ac" data-ok>${icon('trash-2')} Clear</button></span></div>`, (d, close) => {
      $('[data-x]', d).addEventListener('click', close);
      $('[data-ok]', d).addEventListener('click', () => { close(); clear(); });
      $('[data-keepit]', d).addEventListener('click', async e => {
        e.currentTarget.disabled = true;
        try { await archive('Saved before clearing'); } catch (err) { close(); toast('Not saved, so nothing was cleared. Check your internet and try again. ' + err.message); return; }
        close(); clear();
      });
    });
  }
  // Endcaps saved but never sent. (History lists only the sent ones.)
  function draftsDialog() {
    dialog(`<h2>Drafts</h2><div class="mut" style="margin:4px 0 14px">Endcaps you saved but have not sent. Opening one saves the endcap on screen first.</div><div class="hist-list" style="max-height:50vh"><div class="mut">Loading…</div></div>
      <div class="foot"><span></span><button class="pill flat" data-x>Close</button></div>`, async (d, close) => {
      $('[data-x]', d).addEventListener('click', close);
      const box = $('.hist-list', d);
      let rows;
      try { rows = (await listArchive()).filter(r => r.meta && r.meta.kind === 'endcap' && !r.meta.hidden && !isSent(r) && r.id !== ec.archId).sort((a, b) => b.meta.at.localeCompare(a.meta.at)); }
      catch (e) { box.innerHTML = `<div style="color:var(--red)">Could not load the drafts. Check your internet and open this again. ${esc(e.message)}</div>`; return; }
      const list = () => {
        box.innerHTML = rows.map(r => `<div class="hrow-w"><button class="hrow" data-id="${esc(r.id)}"><b>${esc(r.meta.title)}</b><span class="mut">${r.meta.start ? `Promo ${fmtDate(r.meta.start)} – ${fmtDate(r.meta.end)} · ` : ''}${r.meta.items} items</span><span class="mut sm">Saved ${new Date(r.meta.at).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</span></button><button class="hx" data-hide="${esc(r.id)}" title="Remove this draft" aria-label="Remove the draft ${esc(r.meta.title)}">${icon('x')}</button></div>`).join('') || '<div class="mut">No other drafts. An endcap you save without sending shows here once a new one takes its place.</div>';
        $$('[data-id]', box).forEach(b => b.addEventListener('click', async () => { if (await openDraft(b.dataset.id)) close(); }));
        $$('[data-hide]', box).forEach(b => b.addEventListener('click', async () => {
          const r = rows.find(x => x.id === b.dataset.hide);
          if (!confirm(`Remove the draft “${r.meta.title}”?`)) return;
          try { await hideArchive(r.id); } catch (e) { toast('Could not remove it. Check your internet and try again. ' + e.message); return; }
          rows = rows.filter(x => x !== r); list();
        }));
      };
      list();
    });
  }
  async function openDraft(id) {
    const mine = ec.items.filter(i => !isSign(i));
    let data;
    try {
      data = await getArchive(id);
      if (!data) throw new Error('it is no longer there');
      if (mine.length && !mine.every(i => i.sample)) await archive('Saved before opening a draft');
    } catch (e) { toast('Could not open the draft. Check your internet and try again. ' + e.message); return false; }
    hist.push();
    Object.assign(ec, data, { archId: id });
    delete ec.sentMeta; delete ec.squeeze;
    syncProducts(); ensureSigns();
    pending = null; sel = null; commit(); unsaved = false; drawSave(); draw(true); fit(); checkQuietly();
    toast(`${ec.title} is on the endcap ✓`);
    return true;
  }
  function shelvesDialog() {
    dialog(`<h2>Shelves</h2><div class="mut" style="margin-top:4px">Each endcap is ${Math.round(ec.w)} cm wide. Both endcaps use the same shelves. Eye-level shelves are marked in red.</div>
      <div style="display:flex;gap:14px;margin-top:18px;align-items:end"><label style="flex:1"><div class="mut" style="font-size:13px">Number of shelves</div><input class="field" type="number" min="3" max="10" value="${ec.shelves.length}" data-n></label>
      <label style="flex:2"><div class="mut" style="font-size:13px">Eye-level shelves (from the top, comma separated)</div><input class="field" value="${ec.eye.map(i => i + 1).join(', ')}" data-eye></label></div>
      <div class="foot"><span class="mut" style="font-size:13px">Items on removed shelves move to the bottom shelf.</span><span class="row"><button class="pill flat" data-x>Cancel</button><button class="pill ac" data-ok>Apply</button></span></div>`, (d, close) => {
      $('[data-x]', d).addEventListener('click', close);
      $('[data-ok]', d).addEventListener('click', () => {
        const n = Math.max(3, Math.min(10, +$('[data-n]', d).value || 7));
        const eye = $('[data-eye]', d).value.split(/[,\s]+/).map(x => +x - 1).filter(x => x >= 0 && x < n);
        hist.push();
        caps().forEach(rows => {
          if (n < rows.length) { const extra = rows.splice(n).flat(); rows[n - 1].push(...extra); }
          while (rows.length < n) rows.push([]);
        });
        ec.eye = eye;
        commit(); close(); draw(); fit();
      });
    });
  }

  // Send: the stores (and Head Office) get an email with a picture of both endcaps and the item list,
  // sent from your Google account by the same Google script that reads the form (apps-script/EndcapPush.gs).
  // The endcap is then saved in History as sent, and the endcap screen starts empty for the next theme.
  function sendDialog() {
    if (!productCount()) { toast('Put some items on the endcap first.'); return; }
    sendEndcapDialog(ec, {
      from: ec.feed && ec.feed.start, to: ec.feed && ec.feed.end,
      note: 'After sending, this endcap is saved in History as sent and the endcap screen starts empty for the next one.',
      confirmMore: 'It is then saved in History as sent, and the endcap screen starts empty.',
      async onSent(dt, names, label) {
        ec.sentMeta = { ...(ec.sentMeta || {}), status: 'sent', sentAt: new Date().toISOString(), sentTo: names, from: dt.from, until: dt.to };
        try { await archive(`Sent to ${label} · runs ${fmtDate(dt.from)} – ${fmtDate(dt.to)}`); }
        catch (e) { throw new Error(e.message + '. Close this and press Save to try again.'); }
        finally { sent[ec.archId] = ec.sentMeta; commit(); }
        hist.push(); blankEndcap(); commit(); draw(); fit();
        toast(`Sent to ${label} ✓ Saved in History. This is a fresh endcap for the next theme.`, 'ac');
      }
    });
  }

  // ---------- import from the Weekly Specials Form ----------
  async function loadFeed(force) {
    if (!force && feedCache && Date.now() - feedCache.at < 3 * 60e3) return feedCache.rows;
    const rows = await fetchFeed(api());
    feedCache = { at: Date.now(), rows };
    return rows;
  }

  // paste: open on Paste rows
  function importDialog(paste) {
    let rows = null, pasted = false, themes = [], from = localDay();
    const connected = !!api();
    dialog(`<div><h2>Import from the Weekly Specials Form</h2><div class="mut" style="font-size:15px">Every row marked End Cap in column AE comes in (also “Flyer + End Cap”), for the theme you pick from column C. 1 facing each, spread over both endcaps.</div></div>
      <div class="tabs"><button class="chip on" data-t="sheet">${icon('sheet')} From the sheet</button><button class="chip" data-t="paste">${icon('clipboard-paste')} Paste rows</button><button class="chip" data-t="connect">${icon('link')} Connection</button></div>
      <div data-pane="sheet"></div>
      <div data-pane="paste" style="display:none"><label><div class="mut" style="font-size:13px;margin-bottom:6px">Rows from the form. Select them with the header row, columns A to AE, and paste them here.</div><textarea class="field" data-csv></textarea></label><button class="pill dk sm" data-parse style="margin-top:8px">Read rows</button></div>
      <div data-pane="connect" style="display:none">
        <div class="gconn"><div><b style="font-size:16px">Your Google script sends the form here</b><div class="mut" style="font-size:14px;line-height:1.5;margin-top:4px">A small script in your Google account checks the Weekly Specials Form every minute and sends this site only the End Cap rows (no costs or margins). The form stays private and there is nothing to type here. Set it up once with <b>supabase/endcap-feed.sql</b> and <b>apps-script/EndcapPush.gs</b>.</div><div class="mut" style="font-size:13px;margin-top:6px" data-pushst></div></div></div>
        <div class="foot"><span class="mut" style="font-size:13px" data-cmsg></span><span class="row">${connected ? `<button class="pill flat" data-disc>Disconnect the old script</button>` : ''}</span></div>
      </div>
      <div data-preview style="margin-top:16px"></div>`, (d, close) => {
      const panes = $$('[data-pane]', d);
      const show = t => { $$('[data-t]', d).forEach(x => x.classList.toggle('on', x.dataset.t === t)); panes.forEach(p => p.style.display = p.dataset.pane === t ? '' : 'none'); $('[data-preview]', d).style.display = t === 'connect' ? 'none' : ''; };
      $$('[data-t]', d).forEach(t => t.addEventListener('click', () => show(t.dataset.t)));
      if (paste) { show('paste'); $('[data-csv]', d).focus(); }
      const sheetPane = $('[data-pane="sheet"]', d);
      import('./storage.js').then(m => m.getFeedDoc()).then(doc => { const n = $('[data-pushst]', d); if (n) n.innerHTML = doc ? `<span style="color:var(--green)">● Connected</span> · last sent ${ago(doc.at || doc.saved)} · ${(doc.rows || []).length} End Cap rows` : 'Not set up yet: nothing has been sent.'; }).catch(() => {});
      async function fromSheet(force) {
        if (api() && api().mode === 'google' && !googleSignedIn() && !force) {
          // the Google window must open from a click, or the browser blocks it
          sheetPane.innerHTML = `<button class="pill ac" data-gsign>${icon('sheet')} Sign in with Google to read the form</button>`;
          $('[data-gsign]', d).addEventListener('click', () => fromSheet(true));
          return;
        }
        const kOf = r => (r.theme || '') + '|' + (r.plu || r.desc || '');
        const before = force && rows ? new Map(rows.map(r => [kOf(r), JSON.stringify(r)])) : null;
        sheetPane.innerHTML = `<div class="mut">${before ? 'Checking the form…' : 'Reading the form…'}</div>`;
        try {
          const got = await loadFeed(force);
          if (!force && pasted) return; // rows were pasted meanwhile
          pasted = false; setRows(got);
          // After Refresh: say plainly whether anything changed, and when it checked
          let note = '';
          if (before) {
            const now = new Map(rows.map(r => [kOf(r), JSON.stringify(r)]));
            const added = [...now.keys()].filter(k => !before.has(k)).length;
            const gone = [...before.keys()].filter(k => !now.has(k)).length;
            const changed = [...now].filter(([k, v]) => before.has(k) && before.get(k) !== v).length;
            const t = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
            const parts = [added && `${added} new`, changed && `${changed} changed`, gone && `${gone} removed`].filter(Boolean);
            note = parts.length
              ? `<span class="fresh up">${icon('check')} Updated at ${t}: ${parts.join(', ')}</span>`
              : `<span class="fresh">${icon('check')} Checked at ${t}: no changes</span>`;
          }
          sheetPane.innerHTML = api() ? `<div class="mut" style="font-size:13px">Read just now. <button class="linkbtn" data-reload>Read again</button></div>`
            : `<div class="mut" style="font-size:13px;display:flex;align-items:center;gap:10px;flex-wrap:wrap">${note}<span>Last change from the form arrived ${ago(feedInfo && feedInfo.at)}. Edits reach here about a minute after you make them.</span><button class="pill sm" data-reload title="Read the latest from the form">${icon('refresh-cw')} Refresh</button></div>`;
          const rl = $('[data-reload]', d); rl && rl.addEventListener('click', () => fromSheet(true));
        } catch (e) {
          if (/not connected/.test(e.message)) { sheetPane.innerHTML = `<div class="mut">The form is not connected yet. <button class="pill sm" data-go-connect>${icon('link')} How to connect</button> or use Paste rows for now.</div>`; $('[data-go-connect]', d).addEventListener('click', () => show('connect')); return; }
          sheetPane.innerHTML = `<div style="color:var(--red)">Could not read the form. Close this and try again, or use Paste rows. ${esc(e.message)}</div>`;
        }
      }
      fromSheet();
      $('[data-parse]', d).addEventListener('click', () => {
        pasted = true; setRows(rowsFromPaste(parseCSV($('[data-csv]', d).value)));
        if (themes.length === 1) preview(themes[0]);
      });
      const gc = $('[data-gconnect]', d);
      gc && gc.addEventListener('click', async () => {
        const msg = $('[data-cmsg]', d);
        msg.textContent = 'Signing in with Google and reading the form…';
        try {
          const r = await fetchFeed({ mode: 'google' });
          S.settings.api = { mode: 'google' }; commit(); feedCache = { at: Date.now(), rows: r };
          msg.textContent = `Connected ✓ ${r.length} End Cap rows found.`;
          show('sheet'); fromSheet();
        } catch (e) { msg.textContent = 'Did not work: ' + e.message; }
      });
      const disc = $('[data-disc]', d);
      disc && disc.addEventListener('click', () => { delete S.settings.api; feedCache = null; commit(); close(); toast('Disconnected from the sheet'); });

      function setRows(r) {
        rows = r;
        themes = themesOf(rows);
        pickTheme();
      }
      function pickTheme() {
        const pv = $('[data-preview]', d);
        if (!rows.length) { pv.innerHTML = `<div class="mut">No rows marked End Cap were found.</div>`; return; }
        // only promos that start on or after the date you are working from (today unless you change it)
        const coming = pasted ? themes : themes.filter(t => t.start && t.start >= from); // pasted rows were picked by hand: show them all
        const row = t => `<button class="srow" data-th="${esc(themeId(t))}"><span style="flex:1;font-size:15px"><b style="font-weight:600">${esc(t.name)}</b><br><span class="mut" style="font-size:13px">Promo ${fmtDate(t.start)} – ${fmtDate(t.end)}</span></span><span class="tag">${t.rows.length} items</span>${ec.feed && ec.feed.id === themeId(t) ? '<span class="tag" style="background:var(--acc-soft);color:var(--acc)">On the endcap now</span>' : ''}${icon('arrow-right')}</button>`;
        pv.innerHTML = pasted ? `<div class="mut" style="font-size:14px;margin-bottom:8px">In the rows you pasted</div>${coming.map(row).join('')}` : `<div class="row" style="margin-bottom:8px;flex-wrap:wrap"><span class="mut" style="font-size:14px">Upcoming promos starting from</span><input class="field" type="date" data-from value="${from}" style="width:auto;padding:6px 10px">${from !== localDay() ? '<button class="linkbtn" data-today>back to today</button>' : ''}</div>
          ${coming.map(row).join('') || `<div class="mut">No promos with End Cap items start on or after ${fmtDate(from)}.</div>`}`;
        $$('[data-th]', pv).forEach(b => b.addEventListener('click', () => preview(themes.find(t => themeId(t) === b.dataset.th))));
        if (!pasted) $('[data-from]', pv).addEventListener('change', e => { if (e.target.value) { from = e.target.value; pickTheme(); } });
        const td = $('[data-today]', pv); td && td.addEventListener('click', () => { from = localDay(); pickTheme(); });
      }
      function preview(t) {
        const pv = $('[data-preview]', d);
        const items = t.rows.map(itemFromRow);
        // similar things next to each other: by sub theme, then brand
        items.sort((a, b) => (a.sub || '').localeCompare(b.sub || '') || (a.brand || '').localeCompare(b.brand || ''));
        const drawPv = () => {
          pv.innerHTML = `<div class="row" style="margin-bottom:10px"><button class="pill sm flat" data-back>${icon('arrow-left')} Themes</button><b style="font-size:17px">${esc(t.name)}</b><span class="mut">${t.start ? `${fmtDate(t.start)} – ${fmtDate(t.end)}` : ''}</span></div>
            <table><tr><th>Photo</th><th>Item</th><th>Size</th><th>PLU</th><th>Ad</th></tr>${items.map(it => { const s = photoOf(it); return `<tr><td>${s ? `<img src="${s}" style="width:30px;height:34px;object-fit:contain">` : '<span class="mut" style="font-size:12px">…</span>'}</td><td>${esc(it.name)}<div class="mut" style="font-size:12px">${esc(it.sub)}</div></td><td class="mut">${esc(it.size)}</td><td class="mut" style="font-family:'Geist Mono',monospace;font-size:12px">${esc(it.plu)}</td><td><span class="tag">${esc(it.adType)}</span></td></tr>`; }).join('')}</table>
            <div class="foot"><span class="mut" style="font-size:13px">${items.length} items · 1 facing each · spread over both endcaps<br>${onBoard().size && !(ec.feed && ec.feed.id === themeId(t)) ? 'The endcap on screen now is saved first.' : 'You can undo.'}</span><span class="row"><button class="pill flat" data-x>${icon('x')} Cancel</button><button class="pill ac" data-go>${icon('download')} Import ${items.length} items</button></span></div>`;
          $('[data-back]', pv).addEventListener('click', pickTheme);
          $('[data-x]', pv).addEventListener('click', close);
          $('[data-go]', pv).addEventListener('click', async () => {
            const fresh = !(ec.feed && ec.feed.id === themeId(t));
            if (onBoard().size && fresh && !ec.items.every(i => i.sample)) { try { await archive('Saved before importing ' + t.name); } catch (e) { console.error(e); } }
            hist.push();
            if (fresh) { delete ec.archId; delete ec.sentMeta; }
            const signs = ec.items.filter(isSign);
            signs.forEach(sg => { if (!sg.text || sg.text === ec.title) sg.text = t.name; });
            ec.items = [...signs, ...items];
            ec.feed = { id: themeId(t), theme: t.name, start: t.start, end: t.end, at: new Date().toISOString(), rows: Object.fromEntries(t.rows.map(r => [itemFromRow(r).key, feedRow(r)])) };
            ec.title = t.name;
            if (DEFAULT_SIGNS.includes(ec.sign) || ec.sign === (ec.prevTitle || '')) ec.sign = t.name;
            if (DEFAULT_SIGNS.includes(ec.sign2) || ec.sign2 === (ec.prevTitle || '')) ec.sign2 = t.name;
            ec.prevTitle = t.name;
            ec.source = { label: 'From the Weekly Specials Form' };
            packKeepingSigns(items.map(i => i.key));
            ensureSigns();
            pending = [];
            sel = null; commit(); close(); draw(true); fit();
            toast(`Imported ${items.length} items for ${t.name}`);
          });
        };
        drawPv();
        ensurePhotos(items, api(), () => { if (pv.isConnected && $('[data-go]', pv)) drawPv(); });
      }
    });
  }

  // ---------- check for changes in the form ----------
  async function checkQuietly() {
    if (!ec.feed || !ec.feed.id) return;
    try { pending = diffFor(await loadFeed()); drawBadge(); } catch (e) { /* shown when the button is pressed */ }
  }
  function diffFor(rows) {
    const t = themesOf(rows).find(x => themeId(x) === ec.feed.id);
    return diffFeed(ec.feed.rows, t ? t.rows : []);
  }
  function drawBadge() {
    const b = $('[data-sheet] .sheet-n', node);
    if (!b) return;
    const n = pending ? pending.length : 0;
    b.hidden = !n; b.textContent = `${n} change${n === 1 ? '' : 's'}`;
  }
  async function checkDialog() {
    if (!ec.feed) { toast('Import a theme from the form first.'); return; }
    let diffs = null, tick = new Set(), err = '';
    dialog(`<h2>Changes in the form</h2><div class="mut" style="font-size:15px">${esc(ec.feed.theme)}: compared with what this endcap was built from. Nothing changes until you tick it and press Update.</div><div data-body style="margin-top:14px"><div class="mut">Reading the form…</div></div>`, async (d, close) => {
      const bodyEl = $('[data-body]', d);
      const label = { new: ['New End Cap item', 'Add to the endcap'], gone: ['No longer End Cap in the form', 'Take off the endcap'], changed: ['Details changed', 'Update name and size'] };
      const render = () => {
        if (err) { bodyEl.innerHTML = `<div style="color:var(--red)">${esc(err)}</div>`; return; }
        if (!diffs.length) { bodyEl.innerHTML = `<div class="mut">No changes. The endcap matches the form.</div><div class="foot"><span></span><button class="pill ac" data-x>OK</button></div>`; $('[data-x]', d).addEventListener('click', close); return; }
        bodyEl.innerHTML = `<div class="row" style="justify-content:flex-end;margin-bottom:6px"><button class="linkbtn" data-all>${tick.size === diffs.length ? 'Untick all' : 'Tick all'}</button></div>
          ${diffs.map((x, i) => `<button class="srow" data-i="${i}"><span class="chk${tick.has(i) ? ' on' : ''}">${tick.has(i) ? '✓' : ''}</span><span style="flex:1"><span class="tag dk-${x.kind}">${label[x.kind][0]}</span> <b style="font-weight:600">${esc([x.row.brand, x.row.desc].filter(Boolean).join(' '))}</b> <span class="mut">${esc(x.row.size)}</span>${x.kind === 'changed' ? `<div class="mut" style="font-size:12px">was: ${esc([x.old.brand, x.old.desc, x.old.size].filter(Boolean).join(' · '))}</div>` : ''}</span><span class="mut" style="font-size:13px">${label[x.kind][1]}</span></button>`).join('')}
          <div class="foot"><span class="mut" style="font-size:13px">Unticked changes stay here for next time.</span><span class="row"><button class="pill flat" data-x>Close</button><button class="pill ac" data-ok ${tick.size ? '' : 'disabled title="Tick at least one change first"'}>${icon('check')} Update ${tick.size || ''} on the endcap</button></span></div>`;
        $$('[data-i]', bodyEl).forEach(r => r.addEventListener('click', () => { const i = +r.dataset.i; tick.has(i) ? tick.delete(i) : tick.add(i); render(); }));
        $('[data-all]', bodyEl).addEventListener('click', () => { tick = tick.size === diffs.length ? new Set() : new Set(diffs.map((_, i) => i)); render(); });
        $('[data-x]', bodyEl).addEventListener('click', close);
        $('[data-ok]', bodyEl).addEventListener('click', () => { apply(diffs.filter((_, i) => tick.has(i))); close(); });
      };
      try { diffs = diffFor(await loadFeed(true)); pending = diffs; drawBadge(); }
      catch (e) { err = 'Could not read the form: ' + e.message + (api() ? '' : '. See Import from Google Sheet → Connection.'); }
      render();
    });
  }
  function apply(list) {
    hist.push();
    const K = byKey();
    let add = 0, gone = 0, upd = 0;
    list.forEach(x => {
      if (x.kind === 'new') {
        ec.feed.rows[x.key] = x.row;
        if (!K[x.key]) { const it = itemFromRow(x.row); ec.items.push(it); K[x.key] = it; }
        if (!onBoard().has(x.key)) placeBest(x.key);
        dropKey = x.key; add++;
      } else if (x.kind === 'gone') {
        delete ec.feed.rows[x.key];
        without(x.key);
        ec.items = ec.items.filter(i => i.key !== x.key);
        gone++;
      } else {
        ec.feed.rows[x.key] = x.row;
        const it = K[x.key];
        if (it) {
          const fresh = itemFromRow(x.row);
          Object.assign(it, { name: fresh.name, brand: fresh.brand, size: fresh.size, sub: fresh.sub, img: fresh.img || it.img });
          if (it.est === 1 || it.est === 2) Object.assign(it, estimateDims(fresh.size, photoAspect.get(it.plu)), { est: photoAspect.has(it.plu) ? 2 : 1 });
        }
        upd++;
      }
    });
    pending = (pending || []).filter(p => !list.some(x => x.key === p.key && x.kind === p.kind));
    commit(); draw();
    toast([add && `${add} added`, gone && `${gone} taken off`, upd && `${upd} updated`].filter(Boolean).join(' · ') || 'Nothing changed');
  }

  return { leave() { zoomer.stop(); const sm = $('.sheet-menu'); if (sm) sm.remove(); removeEventListener('keydown', onKey); removeEventListener('resize', onResize); removeEventListener('wheel', onWheel); removeEventListener('mousemove', onMouse); $$('.selbar').forEach(x => x.remove()); } };
}
