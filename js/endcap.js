import { icon } from './icons.js';
// The endcaps (two side by side, set up at the same time), designed here and sent to every store.
import { remote } from './storage.js';
import { state, persist, P, PIDS, spreadItems, itemW, itemH } from './data.js';
import { esc, $, $$, toast, history, clone, dialog, drag, makeGhost, el, reduced } from './util.js';
import { topbar, bindNav } from './ui.js';
import { parseCSV, sheetCsvUrl, guessCol, matchProduct, sampleRows } from './sheet.js';
import { nav } from './app.js';

export function endcapScreen(node) {
  const S = state();
  let ec = S.endcap;
  let sel = null;          // selected item key
  let dropKey = null;
  const byKey = () => Object.fromEntries(ec.items.map(i => [i.key, i]));
  // Endcap 1 rows live in ec.shelves, endcap 2 in ec.shelves2. Both share width, shelf count and eye level.
  const caps = () => [ec.shelves, ec.shelves2];
  const setCap = (c, rows) => { if (c) ec.shelves2 = rows; else ec.shelves = rows; };
  const allRows = () => caps().flat();
  const onBoard = () => new Set(allRows().flat());
  const without = key => { ec.shelves = ec.shelves.map(r => r.filter(k => k !== key)); ec.shelves2 = ec.shelves2.map(r => r.filter(k => k !== key)); };
  let zoom = null;         // px width of one endcap; null = fit to screen
  const hist = history(() => S.endcap, v => { S.endcap = v; ec = v; draw(); }, () => { const u = $('[data-undo]', node); if (u) u.disabled = !hist.size; });
  const commit = () => { persist(); };

  node.innerHTML = topbar([['Planogram', '#/'], ['Endcap']],
    `<button class="pill" data-import>${icon('sheet')} Import from Google Sheet</button><button class="pill dk" data-send>${icon('rocket')} Send to ${S.stores.length} stores</button>`) + `
  <div class="card ec-main">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;gap:10px"><b class="ec-title" style="font-size:20px;outline:none" spellcheck="false">${esc(ec.title)}</b><span class="tag ec-meta"></span></div>
    <div class="ec-stage"><div class="ec-world">${[0, 1].map(c => `<div class="ec-unit" data-cap="${c}"><div class="ec-sign" data-cap="${c}" spellcheck="false" title="Double-click to edit the sign">${esc(c ? ec.sign2 : ec.sign)}</div><div class="ec-body" data-cap="${c}"></div><div class="ec-lbl mut">Endcap ${c + 1}</div></div>`).join('<div class="ec-gap"></div>')}</div></div>
    <div class="zoom-ctl"><button data-z="-1" aria-label="Zoom out" title="Zoom out">${icon('minus')}</button><button data-zfit title="Fit both endcaps on screen">Fit</button><button data-z="1" aria-label="Zoom in" title="Zoom in">${icon('plus')}</button></div>
  </div>
  <div class="toolbar"><button class="on">${icon('mouse-pointer-2')} Select</button><button data-import>${icon('sheet')} Import from sheet</button><button data-shelves>${icon('rows-3')} Shelves</button><button data-signbtn>${icon('signpost')} Header sign</button><button data-undo disabled>${icon('undo-2')} Undo</button></div>`;
  bindNav(node, nav);

  const stage = $('.ec-stage', node);
  const world = $('.ec-world', node);
  const body = stage; // all shelves of both endcaps

  // Items are drawn at true proportions against the endcap width (cqw), so they touch side by side.
  // it.s = how many high the item is stacked.
  function itemHTML(it, ri) {
    const p = P[it.id];
    const st = it.s || 1;
    const w = itemW(it) * it.f / ec.w * 100;
    const hCq = itemH(it) / ec.w * 100;
    const unit = p && p.src ? `<img src="${p.src}" alt="">` : `<span class="ph" style="height:${hCq}cqw;background:#cbbfae;display:grid;place-items:center;font-size:9px;color:#5a4a44;overflow:hidden">${esc((it.name || '').slice(0, 14))}</span>`;
    const col = `<span class="col" style="width:${100 / it.f}%">${unit.repeat(st)}</span>`;
    return `<div class="it${it.key === sel ? ' sel' : ''}${it.key === dropKey ? ' drop-in' : ''}" data-key="${esc(it.key)}" title="${esc(it.name)} · ${it.f} facing${it.f > 1 ? 's' : ''}${st > 1 ? ` · stacked ${st} high` : ''}" style="width:${w}%">${col.repeat(it.f)}<i class="hd l" data-h="l"></i><i class="hd r" data-h="r"></i><button class="itx" data-x title="Remove from the endcap" aria-label="Remove ${esc(it.name)}">${icon('x')}</button></div>`;
  }
  // Clear height of each shelf in cm (both endcaps share them). GUESS: 7 ft endcap, 4 cm per shelf board.
  // Starts split evenly; the ruler beside endcap 1 lets you drag the shelves to real heights.
  const ECH = 213, BOARD = 4, MINH = 8;
  const hs = () => {
    const n = ec.shelves.length;
    if (!Array.isArray(ec.hs) || ec.hs.length !== n) ec.hs = Array.from({ length: n }, () => ECH / n - BOARD);
    return ec.hs;
  };
  const totalH = () => hs().reduce((t, h) => t + h, 0);
  const rowOf = key => { for (const rows of caps()) { const ri = rows.findIndex(r => r.includes(key)); if (ri >= 0) return ri; } return 0; };
  const canStack = (it, n) => n >= 1 && itemH(it) * n <= hs()[rowOf(it.key)] + .01;
  // tallest thing on a shelf row (either endcap), so a shelf can't be dragged lower than its items
  const rowNeed = ri => { const K = byKey(); return Math.max(MINH, ...caps().map(rows => Math.max(0, ...(rows[ri] || []).map(k => K[k] ? itemH(K[k]) * (K[k].s || 1) : 0)))); };
  const fmt = h => String(Math.round(h * 2) / 2);
  function rulerHTML() {
    const H = hs(); let fromFloor = totalH() + BOARD * H.length;
    return `<div class="ec-ruler" title="Drag a handle to move that shelf up or down"><span class="ec-rtop">${Math.round(fromFloor)} cm</span>${H.map((h, ri) => { fromFloor -= h + BOARD; return `<div class="ec-rseg" data-ri="${ri}" style="height:${h / ec.w * 100}cqw"><span class="ec-rh">${fmt(h)} cm</span>${ri < H.length - 1 ? `<i class="ec-rgrip" data-ri="${ri}" title="Shelf ${ri + 2} sits ${Math.round(fromFloor)} cm off the floor. Drag to move it."><b>${Math.round(fromFloor)}</b></i>` : ''}</div>`; }).join('')}</div>`;
  }
  function setS(it, n) { if (n === (it.s || 1) || !canStack(it, n)) return; hist.push(); if (n > 1) it.s = n; else delete it.s; commit(); draw(); }

  function draw(stagger) {
    const K = byKey();
    caps().forEach((rows, c) => { $(`.ec-body[data-cap="${c}"]`, node).innerHTML = rows.map((row, ri) => {
      const used = row.reduce((t, k) => t + (K[k] ? itemW(K[k]) * K[k].f : 0), 0);
      const over = used > ec.w + .01;
      return `<div class="ec-shelf${ec.eye.includes(ri) ? ' eye' : ''}${over ? ' over' : ''}" data-cap="${c}" data-row="${ri}" style="height:${hs()[ri] / ec.w * 100}cqw">${ec.eye.includes(ri) && ri === ec.eye[0] ? '<span class="eyelbl">eye level</span>' : ''}${row.map(k => K[k] ? itemHTML(K[k], ri) : '').join('')}<span class="gauge" style="position:absolute;right:2px;top:2px;font-size:10px;font-family:'Geist Mono',monospace;color:${over ? 'var(--red)' : 'var(--mut)'}">${Math.round(used / ec.w * 100)}%</span></div>`;
    }).join('') + (c ? '' : rulerHTML()); });
    bindRuler();
    if (stagger) $$('.it', body).forEach((n, i) => { n.classList.add('drop-in'); n.style.animationDelay = Math.min(i * 10, 240) + 'ms'; });
    dropKey = null;
    const n = onBoard().size;
    $('.ec-meta', node).textContent = `${Math.round(ec.w / 30.48)} ft · ${ec.shelves.length} shelves · 2 endcaps · ${n} items`;
    bindItems();
    drawSel();
  }

  // Small bar above the selected item: facings and stacking. Delete is the × on the item.
  function drawSel() {
    $$('.selbar').forEach(x => x.remove());
    const it = sel && byKey()[sel];
    const n = sel && $(`.it[data-key="${CSS.escape(sel)}"]`, node);
    if (!it || !n) return;
    const st = it.s || 1, up = canStack(it, st + 1);
    const bar = el(`<div class="selbar card"><span class="nm">${esc(it.name)}</span>
      <span class="grp"><button data-f="-1" aria-label="One less facing" ${it.f < 2 ? 'disabled' : ''}>${icon('minus')}</button><b>${it.f} facing${it.f > 1 ? 's' : ''}</b><button data-f="1" aria-label="One more facing">${icon('plus')}</button></span>
      <span class="grp" title="${up || st > 1 ? 'Stack this item on top of itself' : 'Too tall to stack on this shelf'}"><button data-s="-1" aria-label="Stack one lower" ${st < 2 ? 'disabled' : ''}>${icon('minus')}</button><b>${st > 1 ? `Stacked ${st} high` : 'Stack'}</b><button data-s="1" aria-label="Stack one higher" ${up ? '' : 'disabled'}>${icon('plus')}</button></span></div>`);
    document.body.appendChild(bar);
    const r = n.getBoundingClientRect(), bw = bar.offsetWidth;
    bar.style.left = Math.max(8, Math.min(innerWidth - bw - 8, r.left + r.width / 2 - bw / 2)) + 'px';
    bar.style.top = Math.max(8, r.top - bar.offsetHeight - 10) + 'px';
    bar.addEventListener('pointerdown', e => e.stopPropagation());
    $$('[data-f]', bar).forEach(b => b.addEventListener('click', () => setF(it, it.f + +b.dataset.f)));
    $$('[data-s]', bar).forEach(b => b.addEventListener('click', () => setS(it, st + +b.dataset.s)));
  }

  function setF(it, f) { if (f < 1 || f === it.f) return; hist.push(); it.f = f; commit(); draw(); }
  function removeSel() {
    if (!sel) return;
    hist.push();
    without(sel);
    commit(); toast('Removed from the endcap. Undo brings it back.'); sel = null; draw();
  }

  function bindItems() {
    $$('.it', body).forEach(n => {
      const key = n.dataset.key;
      const x = $('.itx', n);
      x.addEventListener('pointerdown', e => e.stopPropagation());
      x.addEventListener('click', e => { e.stopPropagation(); sel = key; removeSel(); });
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
            if (f !== it.f) { it.f = f; const html = itemHTML(it); const nn = el(html); n.style.width = nn.style.width; n.innerHTML = nn.innerHTML; }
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
          g = makeGhost(P[it.id] && P[it.id].src, '#cbbfae', `×${it.f}`);
          n.style.opacity = '.3';
          sel = key;
        },
        onMove(e) {
          g.move(e.clientX, e.clientY);
          $$('.ec-shelf.drop', body).forEach(s => s.classList.remove('drop'));
          $$('.ins', body).forEach(x => x.remove());
          const under = document.elementFromPoint(e.clientX, e.clientY);
          const sh = under && under.closest('.ec-shelf');
          if (!sh) { target = null; g.tip(''); return; }
          const ri = +sh.dataset.row, c = +sh.dataset.cap;
          const its = $$('.it', sh).filter(x => x !== n);
          let idx = its.length, x = null;
          for (let k = 0; k < its.length; k++) { const r = its[k].getBoundingClientRect(); if (e.clientX < r.left + r.width / 2) { idx = k; x = r.left; break; } }
          const sr = sh.getBoundingClientRect();
          if (x == null) x = its.length ? its[its.length - 1].getBoundingClientRect().right + 2 : sr.left + 2;
          sh.classList.add('drop');
          sh.appendChild(el(`<i class="ins" style="left:${x - sr.left}px"></i>`));
          target = { c, ri, idx };
          g.tip(`Endcap ${c + 1} · Shelf ${ri + 1}${ec.eye.includes(ri) ? ' · eye level' : ''}`);
        },
        onEnd() {
          g.remove();
          $$('.ins', body).forEach(x => x.remove());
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

  // ruler: drag the handle between two shelves to move that shelf board up or down.
  // The shelf above gets taller and the one below shorter (the endcap's total height stays the same).
  function bindRuler() {
    $$('.ec-rgrip', node).forEach(g => g.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      const ri = +g.dataset.ri, H = hs(), a0 = H[ri], b0 = H[ri + 1];
      const pxPerCm = $('.ec-shelf', node).getBoundingClientRect().width / ec.w;
      const lo = rowNeed(ri), hi = a0 + b0 - rowNeed(ri + 1);
      const y0 = e.clientY; let moved = false;
      g.classList.add('on');
      const mv = ev => {
        if (!moved) { moved = true; hist.push(); $$('.selbar').forEach(x => x.remove()); }
        const a = Math.max(lo, Math.min(hi, Math.round((a0 + (ev.clientY - y0) / pxPerCm) * 2) / 2));
        H[ri] = a; H[ri + 1] = a0 + b0 - a;
        [ri, ri + 1].forEach(r => {
          $$(`.ec-shelf[data-row="${r}"]`, node).forEach(n => { n.style.height = H[r] / ec.w * 100 + 'cqw'; });
          const seg = $(`.ec-rseg[data-ri="${r}"]`, node); seg.style.height = H[r] / ec.w * 100 + 'cqw'; $('.ec-rh', seg).textContent = fmt(H[r]) + ' cm';
        });
        $('b', g).textContent = Math.round(H.slice(ri + 1).reduce((t, h) => t + h + BOARD, 0));
      };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); g.classList.remove('on'); if (moved) { commit(); draw(); toast(`Shelf ${ri + 1}: ${fmt(H[ri])} cm · shelf ${ri + 2}: ${fmt(H[ri + 1])} cm`); } };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    }));
  }

  // keyboard
  const onKey = e => {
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

  // header sign + title editing
  const editable = (n, field) => {
    n.contentEditable = 'true'; n.focus(); document.getSelection().selectAllChildren(n);
    n.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); n.blur(); } if (e.key === 'Escape') { n.textContent = ec[field]; n.blur(); } };
    n.onblur = () => { n.contentEditable = 'false'; const v = n.textContent.trim(); if (v && v !== ec[field]) { hist.push(); ec[field] = v.slice(0, 60); commit(); } n.textContent = ec[field]; };
  };
  const signField = c => (+c ? 'sign2' : 'sign');
  $('[data-signbtn]', node).addEventListener('click', () => { const c = sel && ec.shelves2.flat().includes(sel) ? 1 : 0; editable($(`.ec-sign[data-cap="${c}"]`, node), signField(c)); });
  $$('.ec-sign', node).forEach(n => n.addEventListener('dblclick', e => editable(e.currentTarget, signField(n.dataset.cap))));
  $('.ec-title', node).addEventListener('dblclick', e => editable(e.currentTarget, 'title'));
  $('[data-undo]', node).addEventListener('click', () => { if (hist.undo()) commit(); });
  $$('[data-import]', node).forEach(b => b.addEventListener('click', () => importDialog()));
  $('[data-send]', node).addEventListener('click', sendDialog);
  $('[data-shelves]', node).addEventListener('click', shelvesDialog);

  // ---------- zoom ----------
  // Sizes inside an endcap are in cqw (% of its width), so zooming just changes the endcap's width.
  const GAP = .3; // gap between the two endcaps, as a share of one endcap's width
  const fitW = () => Math.max(120, Math.min((stage.clientWidth - 48 - 64) / (2 + GAP), (stage.clientHeight - 40 - 70) / (totalH() / ec.w)));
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
    $('[data-zfit]', node).textContent = Math.round(u / fitW() * 100) + '%';
    if (Math.abs(u - fitW()) < 1) $('[data-zfit]', node).textContent = 'Fit';
  }
  const fit = () => applyZoom(fitW());
  stage.addEventListener('scroll', () => $$('.selbar').forEach(x => x.remove()), { passive: true });
  stage.addEventListener('wheel', e => {
    e.preventDefault();
    const f = Math.exp(-e.deltaY * (e.deltaMode === 1 ? .05 : .0015));
    applyZoom(Math.max(fitW() * .5, Math.min(fitW() * 5, zoom * f)), e.clientX, e.clientY);
  }, { passive: false });
  $$('[data-z]', node).forEach(b => b.addEventListener('click', () => applyZoom(Math.max(fitW() * .5, Math.min(fitW() * 5, zoom * (+b.dataset.z > 0 ? 1.25 : .8))))));
  $('[data-zfit]', node).addEventListener('click', fit);
  // drag an empty spot to move around when zoomed in
  stage.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('.it,.ec-sign,.hd,.ec-rgrip')) return;
    const x0 = e.clientX, y0 = e.clientY, l0 = stage.scrollLeft, t0 = stage.scrollTop;
    let moved = false;
    const mv = ev => { if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) > 4) { moved = true; stage.classList.add('panning'); } stage.scrollLeft = l0 - (ev.clientX - x0); stage.scrollTop = t0 - (ev.clientY - y0); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); stage.classList.remove('panning'); if (!moved && sel) { sel = null; draw(); } };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
  const onResize = () => { if (zoom == null || Math.abs(zoom - fitW()) < 2) fit(); };
  addEventListener('resize', onResize);

  draw(true);
  fit();
  requestAnimationFrame(fit);

  // ---------- dialogs ----------
  function shelvesDialog() {
    dialog(`<h2>Shelves</h2><div class="mut" style="margin-top:4px">Each endcap is ${Math.round(ec.w)} cm wide. Both endcaps use the same shelves. Eye-level shelves are marked in red. Drag the handles on the ruler to set each shelf's height.</div>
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
        if (n !== (ec.hs || []).length) ec.hs = null; // new shelf count: split the height evenly again
        commit(); close(); draw(); fit();
      });
    });
  }

  function sendDialog() {
    const pick = new Set(S.stores.map(s => s.id));
    const d0 = new Date(); d0.setDate(d0.getDate() + ((8 - d0.getDay()) % 7 || 7));
    const d1 = new Date(d0); d1.setDate(d1.getDate() + 27);
    const iso = d => d.toISOString().slice(0, 10);
    dialog(`<h2>Send ${esc(ec.title)}</h2><div class="mut" style="font-size:15px;margin-bottom:12px">Each store gets both endcaps.</div>
      <div data-list>${S.stores.map(s => `<button class="srow" data-id="${s.id}"><span class="chk on">✓</span><span style="flex:1;font-size:15px">${esc(s.name)}</span><span class="mut" style="font-size:14px">${esc(s.region)}</span></button>`).join('')}</div>
      <div style="display:flex;gap:12px;margin:18px 0"><label style="flex:1"><div class="mut" style="font-size:13px">Runs from</div><input class="field" type="date" value="${iso(d0)}" data-from style="margin-top:4px"></label><label style="flex:1"><div class="mut" style="font-size:13px">To</div><input class="field" type="date" value="${iso(d1)}" data-to style="margin-top:4px"></label></div>
      <div class="foot"><span class="mut" style="font-size:12px;max-width:260px">${remote ? 'Saved to the shared database, so every store sees it.' : 'For now this is saved in this browser only. Stores will see it once shared storage is set up.'}</span><span class="row"><button class="pill flat" data-x>${icon('x')} Cancel</button><button class="pill ac" data-ok>${icon('send')} Send to ${pick.size} stores</button></span></div>`, (d, close) => {
      const ok = $('[data-ok]', d);
      $$('.srow', d).forEach(r => r.addEventListener('click', () => {
        const id = r.dataset.id; pick.has(id) ? pick.delete(id) : pick.add(id);
        $('.chk', r).classList.toggle('on', pick.has(id)); $('.chk', r).textContent = pick.has(id) ? '✓' : '';
        ok.innerHTML = `${icon('send')} Send to ${pick.size} store${pick.size === 1 ? '' : 's'}`; ok.disabled = !pick.size;
      }));
      $('[data-x]', d).addEventListener('click', close);
      ok.addEventListener('click', () => {
        const from = $('[data-from]', d).value, to = $('[data-to]', d).value;
        if (from && to && to < from) { toast('The end date is before the start date.'); return; }
        ec.sends.push({ at: new Date().toISOString(), stores: [...pick], from, to, layout: clone({ title: ec.title, sign: ec.sign, sign2: ec.sign2, shelves: ec.shelves, shelves2: ec.shelves2, eye: ec.eye, hs: hs(), items: ec.items }) });
        commit(); close();
        toast(`Sent to ${pick.size} store${pick.size === 1 ? '' : 's'} ✓`, 'ac');
      });
    });
  }

  async function syncSheet() {
    try {
      const rows = await fetchSheet(ec.source.url);
      const res = buildImport(rows, ec.source.column, ec.source.nameCol, ec.source.brandCol);
      const have = new Set(ec.items.map(i => i.key));
      const add = res.items.filter(i => !have.has(i.key));
      const keep = new Set(res.items.map(i => i.key));
      hist.push();
      const gone = ec.items.filter(i => !keep.has(i.key)).map(i => i.key);
      ec.items = ec.items.filter(i => keep.has(i.key)).concat(add);
      ec.shelves = ec.shelves.map(r => r.filter(k => keep.has(k)));
      ec.shelves2 = ec.shelves2.map(r => r.filter(k => keep.has(k)));
      spreadItems(ec, add.map(i => i.key));
      commit(); draw(true);
      toast(`Synced · ${add.length} new, ${gone.length} removed`);
    } catch (e) { toast('Could not read the sheet: ' + e.message); }
  }

  function importDialog() {
    let rows = null, cols = [], adCol = '', nameCol = '', brandCol = '', url = ec.source.url || '', isSample = false;
    dialog(`<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px"><div><h2>Import endcap items</h2><div class="mut" style="font-size:15px">Only rows whose ad-type column contains “Endcap” come in, so “Endcap” and “Flyer + Endcap” both match.</div></div></div>
      <div class="tabs"><button class="chip on" data-t="link">${icon('link')} Google Sheet link</button><button class="chip" data-t="paste">${icon('clipboard-paste')} Paste rows</button><button class="chip" data-t="sample">${icon('flask-conical')} Try sample rows</button></div>
      <div data-pane="link"><div class="row"><input class="field" data-url placeholder="https://docs.google.com/spreadsheets/d/…" value="${esc(url)}"><button class="pill dk" data-load>Load</button></div><div class="mut" style="font-size:12px;margin-top:6px">The sheet must be shared as “Anyone with the link can view”. The tab in the link (gid) is used.</div></div>
      <div data-pane="paste" style="display:none"><textarea class="field" data-csv placeholder="Copy the rows from the sheet (with the header row) and paste them here"></textarea><button class="pill dk sm" data-parse style="margin-top:8px">Read rows</button></div>
      <div data-pane="sample" style="display:none" class="mut">Sample rows built from the product library, with a mix of “Flyer”, “Endcap” and “Flyer + Endcap”.</div>
      <div data-preview style="margin-top:16px"></div>`, (d, close) => {
      const panes = $$('[data-pane]', d);
      $$('[data-t]', d).forEach(t => t.addEventListener('click', () => {
        $$('[data-t]', d).forEach(x => x.classList.toggle('on', x === t));
        panes.forEach(p => p.style.display = p.dataset.pane === t.dataset.t ? '' : 'none');
        isSample = t.dataset.t === 'sample';
        if (isSample) { url = ''; setRows(sampleRows(PIDS, P)); }
      }));
      $('[data-load]', d).addEventListener('click', async () => {
        url = $('[data-url]', d).value.trim();
        const pv = $('[data-preview]', d);
        pv.innerHTML = `<div class="mut">Loading…</div>`;
        try { setRows(await fetchSheet(url)); } catch (e) { pv.innerHTML = `<div style="color:var(--red)">Could not read the sheet: ${esc(e.message)}. Check that it is shared as “Anyone with the link”, or copy the rows and use Paste rows.</div>`; }
      });
      $('[data-parse]', d).addEventListener('click', () => { url = ''; setRows(parseCSV($('[data-csv]', d).value)); });

      function setRows(r) {
        rows = r;
        cols = rows.length ? rows[0] : [];
        adCol = guessCol(cols, [/ad.?type/i, /\bad\b/i, /promo/i, /type/i]) || cols[0] || '';
        nameCol = guessCol(cols, [/item|product|description/i, /name/i]) || cols[0] || '';
        brandCol = guessCol(cols, [/brand|vendor|supplier/i]) || '';
        preview();
      }
      function preview() {
        const pv = $('[data-preview]', d);
        if (!rows || rows.length < 2) { pv.innerHTML = `<div class="mut">No rows found. Include the header row.</div>`; return; }
        const res = buildImport(rows, adCol, nameCol, brandCol);
        const opt = (sel, allowNone) => (allowNone ? `<option value="">(none)</option>` : '') + cols.map(c => `<option${c === sel ? ' selected' : ''}>${esc(c)}</option>`).join('');
        pv.innerHTML = `<div class="row" style="flex-wrap:wrap;font-size:14px;margin-bottom:12px"><span class="mut">Only rows where</span><select class="field" style="width:auto" data-col="ad">${opt(adCol)}</select><span class="mut">contains</span><span class="tag" style="background:var(--acc-soft);color:var(--acc);font-size:13px;padding:6px 12px">Endcap</span><span class="mut">· item</span><select class="field" style="width:auto" data-col="name">${opt(nameCol)}</select><span class="mut">brand</span><select class="field" style="width:auto" data-col="brand">${opt(brandCol, true)}</select></div>
          <table><tr><th></th><th>Item</th><th>Brand</th><th>Ad type</th><th>Photo</th><th>Facings</th></tr>${res.items.slice(0, 40).map(it => `<tr><td style="color:var(--acc)">✓</td><td>${esc(it.name)}</td><td class="mut">${esc(it.brand)}</td><td><span class="tag">${esc(it.adType)}</span></td><td>${it.id && P[it.id] ? `<img src="${P[it.id].src}" style="width:26px;height:30px;object-fit:contain">` : '<span class="mut" style="font-size:12px">no match</span>'}</td><td>1</td></tr>`).join('')}</table>
          ${res.items.length > 40 ? `<div class="mut" style="font-size:13px;margin-top:6px">+ ${res.items.length - 40} more</div>` : ''}
          <div class="foot"><span class="mut" style="font-size:14px">${res.items.length} of ${rows.length - 1} rows match · ${res.skipped} skipped${res.unmatched ? ` · ${res.unmatched} without a product photo` : ''}<br><span style="font-size:12px">This replaces the items on the endcap now. You can undo.</span></span><span class="row"><button class="pill flat" data-x>${icon('x')} Cancel</button><button class="pill ac" data-go ${res.items.length ? '' : 'disabled'}>${icon('download')} Import ${res.items.length} items · 1 facing each</button></span></div>`;
        $$('[data-col]', pv).forEach(s => s.addEventListener('change', () => { if (s.dataset.col === 'ad') adCol = s.value; if (s.dataset.col === 'name') nameCol = s.value; if (s.dataset.col === 'brand') brandCol = s.value; preview(); }));
        $('[data-x]', pv).addEventListener('click', close);
        $('[data-go]', pv).addEventListener('click', () => {
          hist.push();
          ec.items = res.items;
          ec.shelves = ec.shelves.map(() => []);
          ec.shelves2 = ec.shelves2.map(() => []);
          spreadItems(ec, res.items.map(i => i.key));
          ec.source = { label: url ? 'From your Google Sheet' : isSample ? 'Sample rows (sheet not connected yet)' : 'From pasted rows', url, column: adCol, nameCol, brandCol };
          sel = null; commit(); close(); draw(true);
          toast(`Imported ${res.items.length} items`);
        });
      }
    });
  }

  function buildImport(rows, adCol, nameCol, brandCol) {
    const head = rows[0], ai = head.indexOf(adCol), ni = head.indexOf(nameCol), bi = brandCol ? head.indexOf(brandCol) : -1;
    const items = [], seen = new Set();
    let skipped = 0, unmatched = 0;
    rows.slice(1).forEach(r => {
      const ad = (r[ai] || '').trim(), name = (r[ni] || '').trim();
      if (!name || !/endcap/i.test(ad)) { skipped++; return; }
      const brand = bi >= 0 ? (r[bi] || '').trim() : '';
      const id = matchProduct(name, brand, r, P);
      const key = 'k' + (id || name.toLowerCase().replace(/\W+/g, '-'));
      if (seen.has(key)) { skipped++; return; }
      seen.add(key);
      if (!id) unmatched++;
      items.push({ key, id: id || null, name: id ? P[id].name : name, brand: brand || (id ? P[id].brand : ''), adType: ad, f: 1, w: 12, h: 20 });
    });
    return { items, skipped, unmatched };
  }

  return { leave() { removeEventListener('keydown', onKey); removeEventListener('resize', onResize); $$('.selbar').forEach(x => x.remove()); } };
}

async function fetchSheet(url) {
  const csvUrl = sheetCsvUrl(url);
  if (!csvUrl) throw new Error('that does not look like a Google Sheets link');
  const r = await fetch(csvUrl);
  if (!r.ok) throw new Error('the sheet answered ' + r.status);
  const t = await r.text();
  if (/^\s*<!DOCTYPE|<html/i.test(t)) throw new Error('the sheet is not shared publicly');
  return parseCSV(t);
}
