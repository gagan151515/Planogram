import { icon } from './icons.js';
import { findStore, aisleFill, secsFill, fillColor, persist } from './data.js';
import { floorMap } from './floormap.js';
import { esc, $, $$, toast } from './util.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';

export function mapScreen(node, route) {
  const st = findStore(route.store);
  if (!st) return { redirect: true };
  const fills = st.aisles.map(aisleFill);
  const sideFills = st.aisles.map(a => [secsFill(a.sides.A), secsFill(a.sides.B)]);
  const sideFill = (a, s) => secsFill(a.sides[s]);
  node.innerHTML = topbar([['All stores', '#/'], [st.name]], `<button class="pill" data-nav="#/store/${st.id}/layout">${icon('pencil')} ${st.planDraft ? 'Continue layout draft' : 'Edit layout'}</button>${st.cooler.doors.length ? `<button class="pill" data-go="cooler">${icon('snowflake')} Cooler wall</button>` : ''}<button class="pill" data-go="endcap">${icon('tag')} Endcap</button>`) + `
  <div class="card map-card">${floorMap(1000, 760, st, { fills, sideFills })}</div>
  <div class="card side-panel">
    <div style="display:flex;align-items:center;gap:6px"><div class="ttl" spellcheck="false">${esc(st.name)}</div><button class="edit-btn" style="opacity:.6" title="Rename store" aria-label="Rename store">${icon('pencil')}</button></div>
<div class="mut">${st.aisles.length} aisles · ${st.cooler.doors.length} cooler doors</div>
    <div class="mut" style="margin:20px 0 4px;font-size:13px">Aisles</div>
    <div class="alist">${st.aisles.map((a, i) => `<button class="arow" data-aisle="${a.num}"><span class="num">${a.num}</span><span class="lbl">${esc(a.name || 'Aisle ' + a.num)}</span><span class="bar"><i style="width:${Math.min(100, fills[i])}%;background:${fillColor(fills[i])}"></i></span><span class="pct mut">${fills[i]}%</span></button>`).join('')}
      ${st.cooler.doors.length ? `<button class="arow" data-go="cooler"><span class="num cool">${icon('snowflake')}</span><span class="lbl">Cooler wall</span><span class="mut" style="font-size:13px">${st.cooler.doors.length} doors · ${secsFill(st.cooler.doors)}%</span></button>` : ''}
      ${st.multideck.sides.A.length ? `<button class="arow" data-go="multideck"><span class="num cool">${icon('snowflake')}</span><span class="lbl">Multideck</span><span class="mut" style="font-size:13px">${st.multideck.sides.A.length} bays · ${secsFill(st.multideck.sides.A)}%</span></button>` : ''}
    </div>
    <div class="mut" style="font-size:12px;margin-top:18px">${st.plan ? 'Click an aisle to open that side. A is the left or top side, B the right or bottom side.' : 'Click the left half of an aisle for Side A, the right half for Side B. Layout and sizes are samples: press Edit layout to put in the real ones.'}</div>
  </div>
  <div class="card tip"></div>`;
  bindNav(node, nav);
  const tip = $('.tip', node), card = $('.map-card', node);
  const born = performance.now();

  const openSide = (n, side, rectNode) => {
    const r = rectNode ? rectNode.getBoundingClientRect() : null;
    nav(`#/store/${st.id}/aisle/${n}/${side}`, { kind: r ? 'zoom-in' : '', focus: r });
  };
  const wide = n => { const b = $(`[data-aisle="${n}"] .aisle-body`, card).getBoundingClientRect(); return b.width > b.height; }; // runs side to side
  const go = (where, rectNode) => {
    if (where === 'endcap') return nav('#/endcap');
    const r = rectNode ? rectNode.getBoundingClientRect() : $(`[data-go="${where}"] rect`, card).getBoundingClientRect();
    nav(`#/store/${st.id}/${where}`, { kind: 'zoom-in', focus: r });
  };

  $$('.hit', card).forEach(h => {
    const n = +h.closest('[data-aisle]').dataset.aisle, side = h.dataset.side, a = st.aisles[n - 1];
    h.addEventListener('mouseenter', () => {
      if (performance.now() - born < 900) return; // ignore while zooming in
      const f = sideFill(a, side);
      tip.innerHTML = `<div style="display:flex;justify-content:space-between;gap:8px"><b style="font-size:18px">Aisle ${n} · Side ${side}</b><span class="tag" style="background:var(--acc-soft);color:var(--acc)">${f}% full</span></div><div class="mut" style="font-size:14px;margin-top:4px">${!a.sides.B.length ? 'One-sided shelf' : wide(n) ? 'A on the top side, B on the bottom side' : 'A on the left, B on the right'}</div><div class="pill ac">Open Side ${side} ${icon('arrow-right')}</div>`;
      const r = h.getBoundingClientRect(), nr = node.getBoundingClientRect();
      let x = r.right + 14 - nr.left;
      if (x + 260 > nr.width - 370) x = r.left - 264 - nr.left;
      tip.style.left = x + 'px';
      tip.style.top = Math.max(90, r.top + r.height / 2 - 70 - nr.top) + 'px';
      tip.classList.add('on');
      highlight(n);
    });
    h.addEventListener('mouseleave', () => { tip.classList.remove('on'); highlight(null); });
    h.addEventListener('click', () => openSide(n, side, h));
  });
  $$('[data-go]', node).forEach(z => z.addEventListener('click', e => { e.stopPropagation(); go(z.dataset.go, z.closest('svg') ? z : null); }));
  $$('.arow[data-aisle]', node).forEach(r => {
    const n = +r.dataset.aisle;
    r.addEventListener('click', () => openSide(n, 'A', $(`[data-aisle="${n}"] .hit[data-side="A"]`, card)));
    r.addEventListener('mouseenter', () => highlight(n));
    r.addEventListener('mouseleave', () => highlight(null));
  });
  function highlight(n) {
    $$('.arow[data-aisle]', node).forEach(r => r.classList.toggle('hl', +r.dataset.aisle === n));
    $$('[data-aisle] .aisle-body', card).forEach(b => {
      const on = +b.parentNode.dataset.aisle === n;
      b.setAttribute('fill', on ? '#f1dcd6' : '#fff');
      b.setAttribute('stroke', on ? '#8a2a2a' : '#c4b9a9');
    });
  }
  // rename from the side panel
  const ttl = $('.ttl', node);
  $('.edit-btn', node).addEventListener('click', () => {
    ttl.contentEditable = 'true'; ttl.focus(); document.getSelection().selectAllChildren(ttl);
  });
  ttl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ttl.blur(); } if (e.key === 'Escape') { ttl.textContent = st.name; ttl.blur(); } });
  ttl.addEventListener('blur', () => {
    ttl.contentEditable = 'false';
    const v = ttl.textContent.trim();
    if (v && v !== st.name) { st.name = v.slice(0, 40); persist(); toast(`Renamed to ${st.name} ✓`); $('.crumb em', node).textContent = st.name; }
    ttl.textContent = st.name;
  });
  // back to home: shrink into the store's card
  $$('[data-nav="#/"]', node).forEach(a => a.addEventListener('click', e => {
    e.preventDefault(); e.stopImmediatePropagation();
    nav('#/', { kind: 'store-out', toRect: home => { const t = home.querySelector(`[data-store="${st.id}"] .thumb`); return t && t.getBoundingClientRect(); } });
  }, true));
  return {};
}
