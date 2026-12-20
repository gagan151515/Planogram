import { icon } from './icons.js';
// Shelf rendering and drag-and-drop editing, shared by the aisle, multideck and cooler editors.
import { P, PIDS, CATS, shelfFill, fillColor } from './data.js';
import { esc, $, $$, drag, makeGhost, el } from './util.js';

// One section ("bay"). Sizes are percentages so the bay scales with its box.
export function bayHTML(sec, si, o = {}) {
  const n = sec.shelves.length;
  return `<div class="bay" data-sec="${si}">` + sec.shelves.map((sh, i) => {
    const fill = shelfFill(sh, sec.w);
    const eye = o.eye && o.eye.includes(i);
    const blocks = sh.blocks.map((b, bi) => blockHTML(b, sec, sh, `${si}:${i}:${bi}`, o)).join('');
    return `<div class="shf${eye ? ' eye' : ''}${fill > 100 ? ' over' : ''}" data-loc="${si}:${i}" style="flex:1;min-height:0"><div class="row">${blocks}</div>${o.gauge !== false ? `<span class="gauge" style="color:${fill > 100 ? 'var(--red)' : ''}">${fill}%</span>` : ''}</div>`;
  }).join('') + '</div>';
}

function blockHTML(b, sec, sh, key, o) {
  const p = P[b.id];
  if (!p) return '';
  const wPct = (p.w * b.f) / sec.w * 100;
  const hPct = Math.max(25, Math.min(100, (p.h / (sh.h || 34)) * 100));
  const one = 100 / b.f;
  const img = p.src ? `<img src="${p.src}" alt="" decoding="async" style="width:${one}%;height:${hPct}%">` : `<span class="ph" style="width:${one - 2}%;margin:0 1%;height:${hPct}%;background:${esc(p.color)}"></span>`;
  const sel = o.selected === key ? ' sel' : '';
  const anim = o.dropKey === key ? ' drop-in' : '';
  return `<div class="blk${sel}${anim}" data-key="${key}" title="${esc(p.name)} · ${b.f} facing${b.f > 1 ? 's' : ''}" style="width:${wPct}%;height:100%">${img.repeat(b.f)}</div>`;
}

// Interactive editor over a list of sections.
// cfg: { root, getSecs(), eye, hist, onChange(), shelfLabel(si, i) }
export function shelfEditor(cfg) {
  let selected = null, dropKey = null;
  const ed = {
    render(stagger) {
      const secs = cfg.getSecs();
      $$('.bay-slot', cfg.root).forEach(slot => {
        const si = +slot.dataset.sec;
        slot.innerHTML = secs[si] ? bayHTML(secs[si], si, { eye: cfg.eye, selected, dropKey }) : '';
      });
      if (stagger) $$('.blk', cfg.root).forEach((b, i) => { b.classList.add('drop-in'); b.style.animationDelay = Math.min(i * 6, 220) + 'ms'; });
      dropKey = null;
      bindBlocks();
      cfg.onChange && cfg.onChange();
    },
    deleteSelected() {
      if (!selected) return false;
      const [si, i, bi] = selected.split(':').map(Number);
      cfg.hist.push();
      cfg.getSecs()[si].shelves[i].blocks.splice(bi, 1);
      selected = null; ed.render(); return true;
    },
    facings(d) {
      if (!selected) return false;
      const [si, i, bi] = selected.split(':').map(Number);
      const b = cfg.getSecs()[si].shelves[i].blocks[bi];
      if (!b || b.f + d < 1) return false;
      cfg.hist.push(); b.f += d; ed.render(); return true;
    },
    clearSel() { selected = null; },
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
          const [si, i] = shf.dataset.loc.split(':').map(Number);
          const blocks = $$('.blk', shf);
          let idx = blocks.length, insX = null;
          for (let k = 0; k < blocks.length; k++) {
            const r = blocks[k].getBoundingClientRect();
            if (e.clientX < r.left + r.width / 2) { idx = k; insX = r.left; break; }
          }
          const sr = shf.getBoundingClientRect();
          if (insX == null) insX = blocks.length ? blocks[blocks.length - 1].getBoundingClientRect().right : sr.left + 2;
          shf.classList.add('drop');
          shf.appendChild(el(`<i class="ins" style="left:${insX - sr.left}px"></i>`));
          target = { si, i, idx };
          g.tip(cfg.shelfLabel(si, i));
        },
        end() {
          clearMarks(); g.remove();
          if (!target) return false;
          const secs = cfg.getSecs();
          cfg.hist.push();
          let { si, i, idx } = target;
          let f = 1;
          if (fromKey) {
            const [fsi, fi, fbi] = fromKey.split(':').map(Number);
            const [moved] = secs[fsi].shelves[fi].blocks.splice(fbi, 1);
            f = moved.f;
            if (fsi === si && fi === i && fbi < idx) idx--;
          }
          const row = secs[si].shelves[i].blocks;
          const prev = row[idx - 1], next = row[idx];
          if (!fromKey && prev && prev.id === id) { prev.f += 1; dropKey = `${si}:${i}:${idx - 1}`; }
          else if (!fromKey && next && next.id === id) { next.f += 1; dropKey = `${si}:${i}:${idx}`; }
          else { row.splice(idx, 0, { id, f }); dropKey = `${si}:${i}:${idx}`; }
          selected = fromKey ? dropKey : null;
          ed.render();
          return true;
        },
      };
    },
  };
  function bindBlocks() {
    $$('.blk', cfg.root).forEach(node => {
      const key = node.dataset.key;
      let d;
      drag(node, {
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

// Product tray with search and category chips. onDrag(id) must return {move(e), end()}.
export function tray(node, onDrag) {
  let q = '', cat = 'all';
  node.innerHTML = `<div class="bar1"><input class="search" type="search" placeholder="Search ${PIDS.length} products" aria-label="Search products">${CATS.map(([k, e, l]) => `<button class="chip${k === 'all' ? ' on' : ''}" data-cat="${k}">${icon(e)} ${esc(l)}</button>`).join('')}</div><div class="items"></div>`;
  const items = $('.items', node);
  const draw = () => {
    const ql = q.trim().toLowerCase();
    const ids = PIDS.filter(id => (cat === 'all' || P[id].cat === cat) && (!ql || (P[id].name + ' ' + P[id].brand).toLowerCase().includes(ql)));
    items.innerHTML = ids.length ? ids.map(id => `<div class="ti" data-id="${id}" title="${esc(P[id].name)}">${P[id].src ? `<img src="${P[id].src}" alt="" loading="lazy" decoding="async">` : `<div style="width:92px;height:92px;border-radius:8px;background:${esc(P[id].color)}"></div>`}<div class="n">${esc(P[id].name)}</div></div>`).join('') : `<div class="mut" style="padding:20px">No products match “${esc(q)}”.</div>`;
    $$('.ti', items).forEach(t => {
      let d;
      drag(t, { onStart() { d = onDrag(t.dataset.id); }, onMove(e) { d.move(e); }, onEnd() { d.end(); } });
    });
  };
  $('.search', node).addEventListener('input', e => { q = e.target.value; draw(); });
  $$('.chip', node).forEach(c => c.addEventListener('click', () => { cat = c.dataset.cat; $$('.chip', node).forEach(x => x.classList.toggle('on', x === c)); draw(); }));
  // fill the tray just after the screen change starts, so the click responds at once
  requestAnimationFrame(() => setTimeout(draw, 0));
}

export { fillColor };
