import { icon } from './icons.js';
// Shelf rendering and drag-and-drop editing, shared by the aisle, multideck and cooler editors.
import { P, PIDS, fillColor, shelfUsed, goodsReady, goodsState, syncProducts, adviceFor } from './data.js';
import { choices, fits, DRINK_CATS, unitsDeep, carried, carriedAny, kindOf, short } from './goods.js';
import { YES, MAYBE, NO } from './suggest.js';
import { saveSize } from './products.js';
import { runAt, placeRow, holdRow, rowCap, rowUsed, wideOf, gapIn, kindRows } from './flow.js';
import { esc, $, $$, plain, wordsOf, drag, makeGhost, el, toast, dialog, showBar } from './util.js';
import { SCOPE_NAME } from './goods.js';
import { showSales } from './itemsales.js';
import { showBetter } from './better.js';
import { q as ask } from './planhelp.js';

// Products may not go past the end of a shelf (same rule as the endcap).
const wOf = id => (P[id] ? P[id].w : 10);
const full = () => toast('No room: this would go past the end of the shelf', 'ac');

// The empty space before product n of a section, in cm: from the section's left edge, or from the product before it.
const gapBefore = (at, n) => { const g = at.xs[n] - (n ? at.xs[n - 1] + at.ws[n - 1] : at.sec); return Math.abs(g) < .01 ? 0 : g; };

// o.flow for bayHTML: all sections of one aisle side, so products can run on from one section into the next.
const sumW = secs => secs.reduce((t, s) => t + s.w, 0), ownW = (secs, i) => secs.reduce((t, s) => t + wideOf(s, s.shelves[i]), 0);
// One section ("bay"). Sizes are percentages so the bay scales with its box.
export function bayHTML(sec, si, o = {}) {
  const n = sec.shelves.length;
  return `<div class="bay" data-sec="${si}">` + sec.shelves.map((sh, i) => {
    const run = o.flow ? runAt(o.flow, si) : null;
    const cap = run ? rowCap(o.flow, run, i) : wideOf(sec, sh), last = !run || run[run.length - 1] === si;
    const used = run ? rowUsed(o.flow, run, i, wOf) : shelfUsed(sh);
    const fill = Math.round(100 * used / cap);
    const eye = o.eye && o.eye.includes(i);
    // squeeze to fit: draw a too-full shelf a little smaller so it fits (screen only, sizes don't change)
    const k = o.squeeze && used > cap ? cap / used : 1;
    const at = run && placeRow(o.flow, run, i, wOf, k)[si];
    const blocks = sh.blocks.map((b, bi) => {
      const w = wOf(b.id) * b.f * k, over = run ? at.xs[bi] + w - cap : 0; // the part past the end of the aisle is not drawn
      return over > w - .01 ? '' : blockHTML(b, sec, sh, `${si}:${i}:${bi}`, { ...o, k, cut: over > .05 ? 1 - over / w : 0, off: at ? gapBefore(at, bi) / wideOf(sec, sh) * 100 : 0 });
    }).join('');
    // A shelf with its own width stands in the middle of its section. The dry shelves over a freezer stay one shelf, in the middle of the whole side.
    const left = !sh.w ? 0 : o.flow ? (sumW(o.flow) - ownW(o.flow, i)) / 2 + ownW(o.flow.slice(0, si), i) - sumW(o.flow.slice(0, si)) : (sec.w - sh.w) / 2;
    return `<div class="shf${eye ? ' eye' : ''}${fill > 100 ? ' over' : ''}${k < 1 ? ' squeezed' : ''}" data-loc="${si}:${i}" style="${o.own ? `flex:none;height:calc(var(--k) * ${sh.h || 34} * 1px + var(--lip-h))` : `flex:${o.flow ? `${sh.h || 34} 1 10px` : 1};min-height:0`}${sh.w ? `;margin:0 ${100 * (sec.w - sh.w - left) / sec.w}% 0 ${100 * left / sec.w}%` : ''}"><div class="row">${blocks}</div>${o.gauge !== false && last ? `<span class="gauge" style="color:${fill > 100 ? 'var(--red)' : ''}">${fill}%${k < 1 ? ' squeezed' : ''}</span>` : ''}</div>`;
  }).join('') + '</div>';
}

// Products are drawn at true proportions against the section width (cqw = % of the bay's width),
// so neighbours touch like on a real shelf. Stacked items (b.s high) repeat upwards.
// decoding="sync": a picture is never left out of a frame while the shelves change size.
export const stackFits = (p, sh, s) => p && s >= 1 && p.h * s <= (sh.h || 34) + .01;
function blockHTML(b, sec, sh, key, o) {
  const p = P[b.id];
  if (!p) return '';
  const st = b.s || 1;
  const sk = o.k || 1;
  const wPct = (p.w * b.f) / wideOf(sec, sh) * 100 * sk;
  const one = 100 / b.f / (o.cut || 1); // cut: only this part of it is still on the shelf
  const unit = p.src ? `<img src="${p.src}" alt="" decoding="sync">` : `<span class="ph" style="aspect-ratio:${p.w}/${p.h};background:${esc(p.color)}"></span>`;
  const col = `<span class="col" style="width:${one}%${o.cut ? ';flex:none' : ''}">${unit.repeat(st)}</span>`;
  const sel = o.selected === key ? ' sel' : '';
  const anim = o.dropKey === key ? ' drop-in' : '';
  return `<div class="blk${sel}${anim}${o.find === b.id ? ' found' : ''}" data-key="${key}" title="${esc(p.name)} · ${b.f} facing${b.f > 1 ? 's' : ''}${st > 1 ? ` · stacked ${st} high` : ''}" style="width:${wPct * (o.cut || 1)}%;height:100%${o.cut ? ';overflow:hidden' : ''}${o.off ? `;margin-left:${o.off}%` : ''}">${col.repeat(b.f)}${sel ? '<i class="hd l" data-h="l"></i><i class="hd r" data-h="r"></i>' : ''}${o.nox ? '' : `<button class="blkx" data-x title="Take off the shelf" aria-label="Remove ${esc(p.name)}">${icon('x')}</button>`}</div>`;
}

// Interactive editor over a list of sections.
// cfg.flow: the sections are one aisle side, products run on from one into the next
// cfg.own: draw every shelf at its own height (--k = px per cm, set by the screen)
// cfg.depth(i): how deep shelf i is (cm), to say how many units it holds. cfg.lies: products lie in it (a freezer), so height is no limit
// cfg.wrong(i, p): why product p can't go on shelf i, or ''
// cfg.find: a product to mark wherever it stands
// cfg.store: the store's place in the products list, to mark the products it doesn't carry
// cfg.kinds: () => name the category under the products, on the edge of every shelf
// cfg.onMark({ kinds, no }): the categories on these shelves with their colour, and how many products the store doesn't carry
// cfg.better: what js/better.js needs to suggest items ({ scope(i), placed() }). Without it nothing is suggested
// cfg: { root, getSecs(), eye, hist, onChange(), shelfLabel(si, i) }
export function shelfEditor(cfg) {
  let selected = null, dropKey = null;
  const inks = new Map(); // category -> its colour, the same one as long as the screen is open
  // The sections that share a shelf with section si, and the free space on that shelf.
  const runOf = si => cfg.flow ? runAt(cfg.getSecs(), si) : [si];
  const roomLeft = (si, i) => { const secs = cfg.getSecs(), run = runOf(si); return rowCap(secs, run, i) - rowUsed(secs, run, i, wOf) + .01; };
  const squeezed = (secs, run, i) => { const used = rowUsed(secs, run, i, wOf), cap = rowCap(secs, run, i); return cfg.squeeze && cfg.squeeze() && used > cap ? cap / used : 1; };
  // The sections next to a changed one keep their place. The changed one closes up to its own left edge.
  const hold = (si, i) => { const secs = cfg.getSecs(), run = runOf(si); return cfg.flow ? holdRow(secs, run, i, wOf, squeezed(secs, run, i)) : () => {}; };
  const notHere = p => cfg.store != null && goodsState === 'ready' && !carried(p, cfg.store);
  const ed = {
    render(stagger) {
      const secs = cfg.getSecs();
      $$('.bay-slot', cfg.root).forEach(slot => {
        const si = +slot.dataset.sec;
        slot.innerHTML = secs[si] ? bayHTML(secs[si], si, { eye: typeof cfg.eye === 'function' ? cfg.eye(secs[si]) : cfg.eye, selected, dropKey, squeeze: !!(cfg.squeeze && cfg.squeeze()), own: cfg.own, flow: cfg.flow ? secs : null, find: cfg.find }) : '';
      });
      if (stagger) $$('.blk', cfg.root).forEach((b, i) => { b.classList.add('drop-in'); b.style.animationDelay = Math.min(i * 6, 220) + 'ms'; });
      dropKey = null;
      bindBlocks();
      ed.mark();
      selBar();
      cfg.onChange && cfg.onChange();
    },
    deleteSelected() {
      if (!selected) return false;
      const [si, i, bi] = selected.split(':').map(Number);
      takeOff(si, i, bi); return true;
    },
    // What js/better.js reads and does. A place: { si, i, bi }, new products go on at bi. swap: the product at bi makes room for it.
    gap: (si, i) => gapIn(cfg.getSecs(), runOf(si), si, i, wOf),
    put({ si, i, bi }, b, swap) {
      cfg.hist.push(); const keep = hold(si, i);
      cfg.getSecs()[si].shelves[i].blocks.splice(bi, swap ? 1 : 0, b); keep();
      dropKey = `${si}:${i}:${bi}`; selected = null; ed.render();
    },
    edit(fn) { cfg.hist.push(); fn(); selected = null; ed.render(); },
    hold,
    facings(d) {
      if (!selected) return false;
      const [si, i, bi] = selected.split(':').map(Number);
      const b = cfg.getSecs()[si].shelves[i].blocks[bi];
      if (!b || b.f + d < 1) return false;
      if (d > 0 && wOf(b.id) * d > roomLeft(si, i)) { full(); return true; }
      cfg.hist.push(); hold(si, i)(); b.f += d; ed.render(); return true;
    },
    stack(d) {
      if (!selected) return false;
      const [si, i, bi] = selected.split(':').map(Number);
      const sh = cfg.getSecs()[si].shelves[i], b = sh.blocks[bi];
      const n = (b && b.s || 1) + d;
      if (!b || n < 1 || !stackFits(P[b.id], sh, n)) return false;
      cfg.hist.push(); if (n > 1) b.s = n; else delete b.s; ed.render(); return true;
    },
    clearSel() { selected = null; },
    // newp: on the shelf, but this store doesn't carry it (yet). kindbar: which category stands here.
    mark() {
      const secs = cfg.getSecs(), no = new Set(), kinds = new Map(), cats = new Set();
      $$('.blk', cfg.root).forEach(node => { const [si, i, bi] = node.dataset.key.split(':').map(Number), p = P[secs[si].shelves[i].blocks[bi].id], x = notHere(p); cats.add(p.cat); if (x) no.add(p.id); node.classList.toggle('newp', x); });
      $$('.kindbar', cfg.root).forEach(x => x.remove());
      if (cfg.kinds && cfg.kinds()) secs.forEach((s, si) => { const run = runOf(si); if (run[0] === si) s.shelves.forEach((sh, i) => kindRows(secs, run, i, wOf, id => P[id] && kindOf(P[id], cats.size === 1), squeezed(secs, run, i)).forEach(r => {
        if (!inks.has(r.key)) inks.set(r.key, INKS[inks.size % INKS.length]);
        kinds.set(r.key, inks.get(r.key));
        const wide = wideOf(secs[r.si], secs[r.si].shelves[i]) / 100;
        $(`.shf[data-loc="${r.si}:${i}"]`, cfg.root).insertAdjacentHTML('beforeend', `<span class="kindbar" style="left:${r.x / wide}%;width:${r.w / wide}%;--ink:${inks.get(r.key)}"><b><span>${esc(r.key.replace(/^Canned\/(Jarred|Tetra) /, ''))}</span><span>${esc(short(r.key))}</span></b></span>`);
      })); });
      cfg.onMark && cfg.onMark({ kinds, no: no.size });
    },
    // Mark another product wherever it stands on these shelves, or none ('').
    find(id) { cfg.find = id; ed.render(); },
    get selected() { return selected; },
    // drag handlers for a product coming from the tray (fromKey = null) or an existing block
    dragProduct(id, fromKey) {
      const p = P[id];
      const g = makeGhost(p.src, p.color, fromKey ? '↕' : '+1');
      let target = null;
      const clearMarks = () => { $$('.shf.drop', cfg.root).forEach(s => s.classList.remove('drop')); $$('.ins', cfg.root).forEach(x => x.remove()); };
      return {
        move(e) {
          g.move(e.clientX, e.clientY);
          clearMarks();
          const under = document.elementFromPoint(e.clientX, e.clientY);
          const shf = under && under.closest('.shf[data-loc]');
          if (!shf || !cfg.root.contains(shf)) { target = null; g.tip(''); return; }
          let [si, i] = shf.dataset.loc.split(':').map(Number);
          // every product on this shelf, also in the sections next to it: it goes between the two nearest
          const row = runOf(si).map(q => $(`.shf[data-loc="${q}:${i}"]`, cfg.root)).filter(Boolean);
          const blocks = row.flatMap(x => $$('.blk', x)).map(x => { const [q, , bi] = x.dataset.key.split(':').map(Number); return { q, bi, r: x.getBoundingClientRect() }; });
          const at = blocks.findIndex(b => e.clientX < b.r.left + b.r.width / 2);
          const next = blocks[at], prev = at < 0 ? blocks[blocks.length - 1] : blocks[at - 1];
          si = Math.max(prev ? prev.q : 0, Math.min(next ? next.q : Infinity, si));
          const idx = prev && prev.q === si ? prev.bi + 1 : next && next.q === si ? next.bi : 0;
          const sr = shf.getBoundingClientRect();
          const insX = prev && prev.q === si ? prev.r.right : next && next.q === si ? next.r.left : Math.max(prev ? prev.r.right : 0, sr.left + 2);
          row.forEach(x => x.classList.add('drop'));
          shf.appendChild(el(`<i class="ins" style="left:${insX - sr.left}px"></i>`));
          target = { si, i, idx, at: e.clientX >= sr.left };
          g.tip(cfg.shelfLabel(si, i));
        },
        end() {
          clearMarks(); g.remove();
          if (!target) return false;
          const secs = cfg.getSecs();
          let { si, i, idx } = target;
          // no room on that shelf: don't drop (a move within the same shelf is always fine)
          {
            let need = wOf(id);
            if (fromKey) { const [fsi, fi, fbi] = fromKey.split(':').map(Number); const mb = secs[fsi].shelves[fi].blocks[fbi]; need = (runOf(si).includes(fsi) && fi === i) ? 0 : wOf(mb.id) * mb.f; }
            if (need > roomLeft(si, i)) { full(); return false; }
            const no = cfg.wrong && cfg.wrong(i, p);
            if (no) { toast(no, 'ac'); return false; }
            const sh = secs[si].shelves[i], from = fromKey && fromKey.split(':').map(Number);
            if (!stackFits(p, sh, 1) && !(cfg.lies && cfg.lies(i)) && !(from && from[1] === i && from[0] === si)) { toast(`Too tall: it is ${cmOf(p.h)} cm and this shelf has ${cmOf(sh.h || 34)} cm`, 'ac'); return false; }
          }
          cfg.hist.push();
          let f = 1, st = 1;
          const keeps = [hold(si, i)];
          if (fromKey) {
            const [fsi, fi, fbi] = fromKey.split(':').map(Number);
            keeps.push(hold(fsi, fi));
            const [moved] = secs[fsi].shelves[fi].blocks.splice(fbi, 1);
            f = moved.f; st = moved.s || 1;
            if (fsi === si && fi === i && fbi < idx) idx--;
          }
          const row = secs[si].shelves[i].blocks;
          const prev = row[idx - 1], next = row[idx];
          if (!fromKey && prev && prev.id === id) { prev.f += 1; dropKey = `${si}:${i}:${idx - 1}`; }
          else if (!fromKey && next && next.id === id) { next.f += 1; dropKey = `${si}:${i}:${idx}`; }
          else { const nb = { id, f }; if (st > 1 && stackFits(P[id], secs[si].shelves[i], st)) nb.s = st; row.splice(idx, 0, nb); dropKey = `${si}:${i}:${idx}`; }
          keeps.forEach(keep => keep());
          if (cfg.flow && !idx && target.at) row[0].at = 0; // dropped first in this section: it starts at the section's left edge
          selected = fromKey ? dropKey : null;
          ed.render();
          return true;
        },
      };
    },
  };
  // Off the shelf, and what sells best and fits in the space is offered for it.
  function takeOff(si, i, bi) {
    if (cfg.better) cfg.better.start();
    cfg.hist.push();
    const keep = hold(si, i), [b] = cfg.getSecs()[si].shelves[i].blocks.splice(bi, 1); keep();
    selected = null; ed.render();
    if (cfg.better) showBetter(ed, cfg, { si, i, bi }, { gone: P[b.id] });
  }
  // A click on an empty spot asks what fits there. Dragging the shelves along is not a click.
  if (cfg.better) {
    let down = [0, 0];
    cfg.root.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; }, true);
    cfg.root.addEventListener('click', e => {
      const shf = e.target.closest('.shf[data-loc]');
      if (!shf || e.target.closest('.blk,.ht,.ht-grip,.hts,button,input') || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
      const [si, i] = shf.dataset.loc.split(':').map(Number);
      showBetter(ed, cfg, { si, i, bi: cfg.getSecs()[si].shelves[i].blocks.length });
    });
  }
  // Small bar above the selected product: facings, stack height, delete.
  function selBar() {
    $$('.selbar').forEach(x => x.remove());
    if (!selected) return;
    const node = $(`.blk[data-key="${selected}"]`, cfg.root);
    if (!node) return;
    const [si, i, bi] = selected.split(':').map(Number);
    const sh = cfg.getSecs()[si].shelves[i], b = sh.blocks[bi], p = P[b.id], st = b.s || 1;
    const up = stackFits(p, sh, st + 1), deep = unitsDeep(p, cfg.depth(i));
    const step = (a, n, word, less, more) => `<span class="grp"><button data-a="${a}-1" aria-label="${a === 'f' ? 'One less facing' : 'Stack one lower'}" ${less ? '' : 'disabled'}>${icon('minus')}</button><b>${n}<small>${word}</small></b><button data-a="${a}1" aria-label="${a === 'f' ? 'One more facing' : 'Stack one higher'}" ${more ? '' : 'disabled'}>${icon('plus')}</button></span>`;
    const bar = el(`<div class="selbar card"><div class="nm"><span title="${esc(p.name)}">${esc(p.name)}</span>${ask('pl-item')}</div>
      <div class="ctl">${step('f', b.f, b.f > 1 ? 'facings' : 'facing', b.f > 1, true)}${up || st > 1 ? step('s', st, 'high', st > 1, up) : ''}<button data-a="del" title="Take off the shelf" aria-label="Delete">${icon('trash-2')}</button></div>
      <div class="sub"><div><button class="szb" data-a="size" title="${p.est ? 'Size worked out from the pack size. Click to type the real one.' : 'Change the size'}">${p.est ? '~' : ''}${cmOf(p.w)} × ${cmOf(p.h)}${p.d ? ` × ${cmOf(p.d)}` : ''} cm</button>${deep ? `<span title="${b.f} across × ${st} high × ${deep} deep, on a shelf about ${Math.round(cfg.depth(i))} cm deep">Holds ${p.est ? 'about ' : ''}${b.f * st * deep}</span>` : ''}</div>${cfg.better ? `<button class="swb" data-a="swap" title="See what sells better and fits here">${icon('arrow-left-right')} Exchange</button>` : ''}</div></div>`);
    showBar(bar, node, 8);
    $$('[data-a]', bar).forEach(x => x.addEventListener('click', () => {
      const a = x.dataset.a;
      if (a === 'del') ed.deleteSelected();
      else if (a === 'swap') { ed.clearSel(); ed.render(); showBetter(ed, cfg, { si, i, bi }, { swap: true }); }
      else if (a === 'size') sizeDialog(p, () => { ed.render(); cfg.onSize && cfg.onSize(); });
      else if (a[0] === 'f') ed.facings(+a.slice(1));
      else ed.stack(+a.slice(1));
    }));
  }
  // While facings change, the products in the sections next to it move along.
  function slide(si, i) {
    if (!cfg.flow) return;
    const secs = cfg.getSecs(), run = runOf(si), at = placeRow(secs, run, i, wOf, squeezed(secs, run, i));
    run.forEach(q => $$(`.shf[data-loc="${q}:${i}"] .blk`, cfg.root).forEach(r => { r.style.marginLeft = gapBefore(at[q], +r.dataset.key.split(':')[2]) / wideOf(secs[q], secs[q].shelves[i]) * 100 + '%'; }));
  }
  ed.clearBar = () => $$('.selbar').forEach(x => x.remove());
  function bindBlocks() {
    $$('.blk', cfg.root).forEach(node => {
      const key = node.dataset.key;
      let d;
      // × on each product: one click takes it off the shelf (Undo brings it back)
      const x = $('.blkx', node);
      if (x) {
        x.addEventListener('pointerdown', e => e.stopPropagation());
        x.addEventListener('click', e => {
          e.stopPropagation();
          takeOff(...key.split(':').map(Number));
        });
      }
      // side handles on the selected product: drag to add or remove facings, like the endcap
      $$('.hd', node).forEach(h => {
        let b, sec, sh, w0, unit, tip, maxF, si, i;
        drag(h, {
          threshold: 1,
          onStart() {
            let bi; [si, i, bi] = key.split(':').map(Number);
            sec = cfg.getSecs()[si]; sh = sec.shelves[i]; b = sh.blocks[bi];
            w0 = node.getBoundingClientRect().width; unit = w0 / b.f; maxF = Math.max(b.f, b.f + Math.floor(roomLeft(si, i) / wOf(b.id)));
            ed.clearBar(); cfg.hist.push(); hold(si, i)();
            tip = el(`<div class="ftip pill ac"></div>`); document.body.appendChild(tip);
          },
          onMove(e, dx) {
            const f = Math.max(1, Math.min(maxF, Math.round((w0 + (h.dataset.h === 'r' ? dx : -dx)) / unit)));
            if (f !== b.f) { b.f = f; const nn = el(blockHTML(b, sec, sh, key, { selected: key })); node.style.width = nn.style.width; node.innerHTML = nn.innerHTML; slide(si, i); }
            tip.innerHTML = `${icon('move-horizontal')} ${b.f} facing${b.f > 1 ? 's' : ''}`;
            const r = node.getBoundingClientRect();
            tip.style.left = (r.right + 14) + 'px'; tip.style.top = (r.top + r.height / 2 - 18) + 'px';
          },
          onEnd() { tip.remove(); ed.render(); },
        });
      });
      if (cfg.store != null) node.addEventListener('contextmenu', e => {
        e.preventDefault();
        const [si, i, bi] = key.split(':').map(Number), sec = cfg.getSecs()[si], sh = sec.shelves[i], block = sh.blocks[bi], p = P[block.id], deep = unitsDeep(p, cfg.depth(i));
        showSales(p, cfg.store, e, { block, ids: cfg.getSecs().flatMap(s => s.shelves.flatMap(x => x.blocks.map(b => b.id))), holds: deep ? block.f * (block.s || 1) * deep : 0 });
      });
      drag(node, {
        filter: e => !e.target.classList.contains('hd') && !e.target.closest('.blkx'),
        onClick() { selected = selected === key ? null : key; ed.render(); },
        onStart() {
          const [si, i, bi] = key.split(':').map(Number);
          const b = cfg.getSecs()[si].shelves[i].blocks[bi];
          node.classList.add('ghosted');
          d = ed.dragProduct(b.id, key);
        },
        onMove(e) { d.move(e); },
        onEnd() { if (!d.end()) { node.classList.remove('ghosted'); } },
      });
    });
  }
  return ed;
}

// Dark enough to read on white. The name is on the shelf too, so a colour may come back after twelve.
const INKS = ['#2b5f8a', '#a34a12', '#3f6b30', '#5b3e77', '#8a2a2a', '#1b6b70', '#7a5b00', '#9c2f6b', '#4b5563', '#2f4fa3', '#6b4a2b', '#56650f'];

const SAY = [YES, MAYBE, NO];
export const sayHTML = t => (t ? `<b class="say${SAY.indexOf(t.say)}">${t.say}</b>: ${esc(t.why)}` : 'Not in the products list');
const cmOf = v => Math.round(v * 10) / 10;
function sizeDialog(p, done) {
  dialog(`<h2>Size on the shelf</h2><div class="mut" style="margin-top:4px">${esc(p.name)}${p.est ? '<br>Worked out from the pack size. Type the real size if you know it.' : ''}<br>The new size is used on every planogram and endcap.</div>
    <div style="display:flex;gap:14px;margin-top:18px">${[['w', 'Width', 120], ['h', 'Height', 60], ['d', 'Depth', 120]].map(([k, l, max]) => `<label style="flex:1"><div class="mut" style="font-size:13px">${l} (cm)</div><input class="field" type="number" min="1" max="${max}" step=".1" value="${p[k] ? cmOf(p[k]) : ''}" data-${k}></label>`).join('')}</div>
    <div class="foot"><span></span><span class="row"><button class="pill flat" data-x>Cancel</button><button class="pill ac" data-ok>Save</button></span></div>`, (d, close) => {
    const save = () => {
      const w = +$('[data-w]', d).value, h = +$('[data-h]', d).value, deep = +$('[data-d]', d).value;
      if (!(w > 0 && h > 0)) return;
      saveSize(p, w, h, deep > 0 ? deep : 0); syncProducts(); p.redraw && p.redraw();
      close(); done();
    };
    $('[data-x]', d).addEventListener('click', close);
    $('[data-ok]', d).addEventListener('click', save);
    $$('input', d).forEach(x => x.addEventListener('keydown', e => { if (e.key === 'Enter') save(); }));
    $('[data-w]', d).select();
  });
}

// Product tray with search and category chips. onDrag(id) must return {move(e), end()}.
// opts.scope: () => what this fixture offers (FITS in js/goods.js). A cooler only shows what goes in a cooler, a freezer frozen items, an aisle dry items;
//   a search says how many more there are outside it.
// opts.store: the store's place in the list. What it carries is offered, best sellers first. "All stores" shows
//   what any of the stores carries, "Not carried" the others, the ones worth listing first.
// opts.reasons: (scope) => opens the full list of what the store doesn't carry, with the reasons.
// opts.placed: () => Set of product ids that have a place in the store. Those are hidden from the tray
// (they come back once removed), unless "Show placed" is ticked.
// opts.find: (id) => points out a placed product that is clicked, '' when it is clicked again or the search changes.
const PAGE = 60;
export function tray(node, onDrag, opts = {}) {
  let q = '', cat = 'all', showPlaced = false, wide = false, dry = false, show = 'here', one = '', ids = [], drawn = 0, list = [], sets = [];
  // dry: a cooler also offers the drinks of the dry shelves, for who wants an exception
  const cooler = () => !!opts.scope && opts.scope() === 'cooler', scope = () => (wide || !opts.scope ? undefined : dry && cooler() ? 'drinks' : opts.scope());
  const sold = p => (p.units && opts.store != null ? p.units[opts.store] : 0);
  // Without the products list nobody knows what a store carries: then everything is offered.
  const split = () => opts.store != null && goodsState === 'ready';
  const each = p => p.units.reduce((t, n) => t + n, 0) / p.units.filter(n => n > 0).length; // what a store that carries it sells
  const OF = { all: carriedAny, here: p => carried(p, opts.store), not: p => !carried(p, opts.store) };
  const mine = p => !split() || OF[show](p);
  node.innerHTML = `<div class="bar1"><input class="search" type="search" aria-label="Search products"><div class="seg-tg tray-carry" role="group" aria-label="Which products" hidden><button data-carry="all" title="Every product that any of the stores carries">All stores <em></em></button><button data-carry="here">Carried here <em></em></button><button data-carry="not">Not carried <em></em></button></div>${opts.store != null ? ask('pl-tray') : ''}${opts.reasons ? `<button class="chip" data-reasons title="Every product this store doesn't carry, with why to list it or not" hidden>${icon('list-filter')} See reasons</button>` : ''}<label class="tray-placed" data-drywrap title="${DRINK_CATS.map(c => c.label).join(', ')}: they don't need a cooler, but you can put them in one" hidden><input type="checkbox" data-dry> Add dry drinks</label>${opts.placed ? `<label class="tray-placed" title="Products already on a shelf in this store are hidden. Tick to show them too."><input type="checkbox" data-showplaced> Show placed <span class="tag" data-placedn>0</span></label>` : ''}<div class="chips"></div><button class="chip chips-more" data-chipsmore title="More categories" aria-label="More categories" hidden>${icon('arrow-right')}</button></div><div class="items"></div>`;
  const items = $('.items', node), chips = $('.chips', node);
  // the products and choices for this fixture: again when the list arrives or the fixture's temperature changes
  const setup = () => {
    const all = PIDS.map(id => P[id]);
    $('[data-drywrap]', node).hidden = !cooler();
    const here = all.filter(p => fits(p, scope()));
    $('.tray-carry', node).hidden = !split();
    $$('[data-carry]', node).forEach(b => {
      const on = b.dataset.carry === show;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
      if (split()) $('em', b).textContent = here.filter(OF[b.dataset.carry]).length.toLocaleString();
    });
    if (opts.reasons) $('[data-reasons]', node).hidden = !(split() && show === 'not');
    list = here.filter(mine).map((p, i) => ({ p, i, text: plain(`${p.name} ${p.brand} ${p.sub || ''} ${p.cat} ${p.plu || ''}`) }));
    if (show === 'not') {
      const rank = new Map(list.map(({ p }) => { const t = adviceFor(p, opts.store); return [p, t ? SAY.indexOf(t.say) * 1e6 - t.money : 9e6]; }));
      list.sort((a, b) => rank.get(a.p) - rank.get(b.p) || a.i - b.i);
    } else if (show === 'all' && split()) list.sort((a, b) => each(b.p) - each(a.p) || a.i - b.i);
    else if (opts.store != null) list.sort((a, b) => sold(b.p) - sold(a.p) || a.i - b.i);
    pickCat(cat);
    $('.search', node).placeholder = `Search ${list.length.toLocaleString()} ${SCOPE_NAME[scope()] || 'products'}`;
  };
  // the arrow after the choices: on to the next ones, and back to the start from the last
  const next = $('[data-chipsmore]', node), atEnd = () => chips.scrollLeft + chips.clientWidth > chips.scrollWidth - 4;
  const arrow = () => requestAnimationFrame(() => { next.hidden = chips.scrollWidth <= chips.clientWidth + (next.hidden ? 4 : 0); next.classList.toggle('back', atEnd()); });
  next.addEventListener('click', () => chips.scrollTo({ left: atEnd() ? 0 : chips.scrollLeft + chips.clientWidth * .8, behavior: 'smooth' }));
  chips.addEventListener('scroll', arrow);
  const pickCat = k => {
    sets = choices(list.map(x => x.p), scope(), k);
    cat = sets.some(c => c.key === k) ? k : 'all';
    const at = chips.scrollLeft;
    // no button for everything: pressing the picked choice again goes back to that
    chips.innerHTML = sets.filter(c => c.key !== 'all').map(c => { const on = c.key === cat; return `<button class="chip${on ? ' on' : ''}${c.sub ? ' sub' : ''}" data-cat="${esc(c.key)}" aria-pressed="${on}"${on ? ' title="Press again to show everything"' : ''}>${c.icon ? icon(c.icon) + ' ' : ''}${esc(c.label)} <em>${c.n.toLocaleString()}</em>${on ? ' ' + icon('x') : ''}</button>`; }).join('');
    chips.scrollLeft = at;
    arrow();
  };
  const tile = id => {
    const not = show === 'not', p = P[id], br = p.brand || '', nm = br && p.name.toLowerCase().startsWith(br.toLowerCase()) ? p.name.slice(br.length).trim() : p.name;
    const t = not && adviceFor(p, opts.store), tag = !not ? (split() && !carried(p, opts.store) ? '<i class="notc nothere">Not here</i>' : '') : t ? `<i class="notc say${SAY.indexOf(t.say)}">${t.say}</i>` : '<i class="notc">No sales</i>';
    return `<div class="ti" data-id="${id}" title="${esc(p.name)}${tag && !not ? ' · this store does not carry it' : ''}${not ? esc(` · ${t ? t.why : 'not in the products list'}`) : ''}">${tag}${p.src ? `<img src="${p.src}" alt="" loading="lazy" decoding="sync">` : `<div style="width:92px;height:62px;border-radius:8px;background:${esc(p.color)}"></div>`}<div class="br">${esc(br)}</div><div class="n">${esc(nm || p.name)}</div></div>`;
  };
  const more = (n = PAGE) => {
    const placed = opts.placed && showPlaced ? opts.placed() : null, from = drawn;
    drawn = Math.min(ids.length, drawn + n);
    items.insertAdjacentHTML('beforeend', ids.slice(from, drawn).map(tile).join(''));
    $$('.ti', items).slice(from).forEach(t => {
      let d;
      if (placed) t.classList.toggle('placed', placed.has(t.dataset.id));
      if (opts.store != null) t.addEventListener('contextmenu', e => { e.preventDefault(); showSales(P[t.dataset.id], opts.store, e); });
      drag(t, { onStart() { d = onDrag(t.dataset.id); }, onMove(e) { d.move(e); }, onEnd() { d.end(); }, onClick() { if (opts.find && t.classList.contains('placed')) pick(one === t.dataset.id ? '' : t.dataset.id); } });
      t.classList.toggle('picked', t.dataset.id === one);
    });
  };
  const pick = id => { one = id; $$('.ti', items).forEach(t => t.classList.toggle('picked', t.dataset.id === one)); opts.find(one); };
  // keep: stay where the row was scrolled to
  const draw = keep => {
    const words = wordsOf(q), hit = t => words.every(w => t.includes(w)), at = keep ? items.scrollLeft : 0, was = drawn;
    const placed = opts.placed ? opts.placed() : null, has = (sets.find(c => c.key === cat) || sets[0]).has;
    if (placed) { const n = $('[data-placedn]', node); if (n) n.textContent = list.filter(x => placed.has(x.p.id)).length; }
    const found = list.filter(x => has(x.p) && hit(x.text));
    ids = found.filter(x => !placed || showPlaced || !placed.has(x.p.id)).map(x => x.p.id);
    // words that also find products this fixture doesn't offer
    const match = ok => (words.length ? PIDS.filter(id => ok(P[id]) && hit(plain(`${P[id].name} ${P[id].brand} ${P[id].plu || ''}`))).length : 0);
    const other = scope() ? match(p => mine(p) && !fits(p, scope())) : 0, to = show === 'not' ? 'here' : 'not', flip = split() ? match(p => !mine(p) && OF[to](p) && fits(p, scope())) : 0;
    items.innerHTML = ''; drawn = 0;
    more(keep ? Math.max(PAGE, was) : PAGE);
    const say = t => items.insertAdjacentHTML('beforeend', `<div class="mut tray-say">${t}</div>`);
    if (!ids.length) {
      if (found.length) say(`Everything here is already on a shelf in this store. Tick “Show placed” to see them.`);
      else if (goodsState === 'loading') say('Loading the products…');
      else if (words.length) say(`No products match “${esc(q)}”${cat === 'all' ? '' : ' here'}.`);
      else say(goodsState === 'ready' ? 'No products here.' : goodsState === 'error' ? 'The products list could not be loaded. Reload the page to try again.' : 'The products list has not been sent to the site yet.');
    }
    if (flip) say(`<button class="pill sm" data-flip="${to}">${flip.toLocaleString()} ${show === 'not' ? 'that this store carries' : 'not carried here'}. Show ${flip === 1 ? 'it' : 'them'}</button>`);
    if (other) say(`<button class="pill sm" data-wide>${other.toLocaleString()} more outside the ${SCOPE_NAME[scope()]}. Show them</button>`);
    items.scrollLeft = at;
  };
  items.addEventListener('scroll', () => { if (drawn < ids.length && items.scrollLeft + items.clientWidth > items.scrollWidth - 1200) more(); });
  // a mouse wheel moves the rows sideways
  [items, chips].forEach(row => row.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { row.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false }));
  const swap = to => { show = to; setup(); draw(); };
  $$('[data-carry]', node).forEach(b => b.addEventListener('click', () => swap(b.dataset.carry)));
  const rs = $('[data-reasons]', node); if (rs) rs.addEventListener('click', () => opts.reasons(scope()));
  items.addEventListener('click', e => { const b = e.target.closest('[data-flip]'); if (b) { cat = 'all'; swap(b.dataset.flip); } });
  items.addEventListener('click', e => { if (e.target.closest('[data-wide]')) { wide = true; cat = 'all'; setup(); draw(); } });
  $('.search', node).addEventListener('input', e => { q = e.target.value; if (one) pick(''); if (wide && !q.trim()) { wide = false; cat = 'all'; setup(); } draw(); });
  $('[data-dry]', node).addEventListener('change', e => { dry = e.target.checked; e.target.blur(); cat = 'all'; setup(); draw(); });
  const sp = $('[data-showplaced]', node); if (sp) sp.addEventListener('change', () => { showPlaced = sp.checked; sp.blur(); if (one) pick(''); draw(); });
  chips.addEventListener('click', e => { const c = e.target.closest('[data-cat]'); if (c) { pickCat(c.dataset.cat === cat ? 'all' : c.dataset.cat); draw(); } });
  setup();
  // fill the tray just after the screen change starts, so the click responds at once
  requestAnimationFrame(() => setTimeout(draw, 0));
  if (goodsState === 'loading') goodsReady.then(() => { if (node.isConnected) { setup(); draw(); } });
  // redraw after a change on the shelves, but not while a product is being dragged out of the tray
  let t = 0;
  return {
    refresh() { clearTimeout(t); t = setTimeout(() => { if (!document.querySelector('body > .ghost')) draw(true); else this.refresh(); }, 120); },
    reset() { q = $('.search', node).value = ''; wide = false; cat = 'all'; setup(); draw(); },
    get cat() { return cat; },
  };
}

export { fillColor };
