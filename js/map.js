import { icon } from './icons.js';
import { findStore, aisleFill, sideFill, secsFill, fillColor, persist } from './data.js';
import { floorMap } from './floormap.js';
import { endsOf } from './ends.js';
import { fixturesOf } from './fixtures.js';
import { realFixtures } from './plan.js';
import { esc, $, $$, toast } from './util.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';

export function mapScreen(node, route, ctx = {}) {
  const st = findStore(route.store);
  if (!st) return { redirect: true };
  const fills = st.aisles.map(aisleFill);
  const sideFills = st.aisles.map(a => [sideFill(a.sides.A), sideFill(a.sides.B)]);
  const fixtures = fixturesOf(st), real = realFixtures(st);
  const every = endsOf(st), ends = every.filter(e => !e.cold), colds = every.filter(e => e.cold), endInfo = Object.fromEntries(every.map(e => [e.key, { key: e.key, title: e.title, cold: !!e.cold, promo: !!(e.rec && e.rec.promo), fill: e.rec ? secsFill(e.rec.sides.A) : 0 }]));
  node.innerHTML = topbar([['All stores', '#/'], [st.name]], `<button class="pill" data-nav="#/store/${st.id}/layout">${icon('pencil')} ${st.planDraft ? 'Continue layout draft' : 'Edit layout'}</button>${real ? '' : `${fixtures.some(f => f.kind === 'cooler' && !f.no) ? `<button class="pill" data-go="cooler">${icon('snowflake')} Cooler wall</button>` : ''}<button class="pill" data-nav="#/endcap">${icon('tag')} Promo endcap</button>`}`) + `
  <div class="card map-card">${floorMap(1200, 725, st, { sideFills, ends: endInfo })}</div>
  <div class="card side-panel">
    <div style="display:flex;align-items:center;gap:6px"><div class="ttl" spellcheck="false">${esc(st.name)}</div><button class="edit-btn" style="opacity:.6" title="Rename store" aria-label="Rename store">${icon('pencil')}</button></div>
<div class="mut">${st.aisles.length} aisles · ${st.cooler.doors.length} cooler doors</div>
    <div class="mut" style="margin:20px 0 4px;font-size:13px">Aisles</div>
    <div class="alist">${st.aisles.map((a, i) => `<button class="arow" data-aisle="${a.num}"><span class="num">${a.num}</span><span class="lbl">${esc(a.name || 'Aisle ' + a.num)}</span><span class="bar"><i style="width:${Math.min(100, fills[i])}%;background:${fillColor(fills[i])}"></i></span><span class="pct mut">${fills[i]}%</span></button>`).join('')}
      ${fixtures.map(f => { const n = f.secs().length, u = f.kind === 'cooler' ? 'door' : real ? 'section' : 'bay'; return `<button class="arow" data-go="${f.kind}" data-no="${f.no}"><span class="num cool">${icon('snowflake')}</span><span class="lbl">${esc(f.title)}</span><span class="mut" style="font-size:13px">${n} ${u}${n > 1 ? 's' : ''} · ${f.kind === 'cooler' ? secsFill(f.secs()) : sideFill(f.secs())}%</span></button>`; }).join('')}
    </div>
    ${colds.length ? `<div class="mut" style="margin:20px 0 4px;font-size:13px">Cooler endcaps</div>
    <div class="alist">${colds.map(e => `<button class="arow" data-end="${e.key}"><span class="num cool">${icon('snowflake')}</span><span class="lbl">${esc(e.title)}</span><span class="mut" style="font-size:13px">${endInfo[e.key].fill}%</span></button>`).join('')}</div>` : ''}
    ${ends.length ? `<div class="mut" style="margin:20px 0 4px;font-size:13px">Endcaps</div>
    <div class="mut" style="font-size:12px;margin-bottom:6px">${real ? 'Each one starts empty and belongs to this store only. Press <b>Promo</b> if one should hold the promo endcap from the home page.' : 'Press <b>Promo</b> on the ones that hold the promo endcap. Click any other to plan it.'}</div>
    <div class="alist">${ends.map(e => { const i = endInfo[e.key]; return `<div class="erow"><button class="arow" data-end="${e.key}"><span class="lbl">${esc(e.title)}</span><span class="mut" style="font-size:13px">${i.promo ? '' : i.fill + '%'}</span></button><button class="promo-tg${i.promo ? ' on' : ''}" data-promo="${e.key}" aria-pressed="${i.promo}" title="${i.promo ? 'Promo endcap. Press to plan it yourself' : 'Make this a promo endcap'}">${icon('tag')} Promo</button></div>`; }).join('')}</div>` : ''}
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
  const go = (kind, no) => {
    const f = fixtures.find(x => x.kind === kind && (!x.no || x.no === no)), spot = $(`[data-go="${kind}"]${no ? `[data-no="${no}"]` : ''} rect`, card);
    if (f) nav(`#/store/${st.id}/${f.path}`, spot ? { kind: 'zoom-in', focus: spot.getBoundingClientRect() } : {});
  };

  $$('.hit', card).forEach(h => {
    const n = +h.closest('[data-aisle]').dataset.aisle, side = h.dataset.side, a = st.aisles[n - 1];
    h.addEventListener('mouseenter', () => {
      if (performance.now() - born < 900) return; // ignore while zooming in
      const f = sideFill(a.sides[side]);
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
  $$('[data-end]', node).forEach(z => {
    const i = endInfo[z.dataset.end], onMap = !!z.closest('svg'), spot = $(`.ecspot[data-end="${i.key}"]`, card);
    z.addEventListener('click', () => nav(`#/store/${st.id}/end/${i.key}`, spot ? { kind: 'zoom-in', focus: spot.getBoundingClientRect() } : {}));
    z.addEventListener('mouseenter', () => {
      spot && spot.classList.add('hl');
      if (!onMap || performance.now() - born < 900) return;
      tip.innerHTML = `<b style="font-size:18px">${esc(i.title)}</b><div class="mut" style="font-size:14px;margin-top:4px">${i.cold ? `Chilled drinks, ${i.fill}% full` : i.promo ? 'Promo endcap: holds the shared promo design' : `Regular endcap, ${i.fill}% full`}</div><div class="pill ac">Open endcap ${icon('arrow-right')}</div>`;
      const r = z.getBoundingClientRect(), nr = node.getBoundingClientRect();
      let x = r.right + 14 - nr.left;
      if (x + 260 > nr.width - 370) x = r.left - 264 - nr.left;
      tip.style.left = x + 'px'; tip.style.top = Math.max(90, r.top + r.height / 2 - 60 - nr.top) + 'px';
      tip.classList.add('on');
    });
    z.addEventListener('mouseleave', () => { tip.classList.remove('on'); spot && spot.classList.remove('hl'); });
  });
  $$('[data-promo]', node).forEach(b => b.addEventListener('click', () => {
    const e = ends.find(x => x.key === b.dataset.promo), rec = e.make(), top = $('.side-panel', node).scrollTop;
    if (rec.promo) delete rec.promo; else rec.promo = true;
    persist();
    toast(rec.promo ? `${e.title} is a promo endcap ✓` : `${e.title} is a regular endcap ✓`);
    nav(location.hash, { kind: 'stay', scroll: top });
  }));
  $$('[data-go]', node).forEach(z => z.addEventListener('click', e => { e.stopPropagation(); go(z.dataset.go, +z.dataset.no || 0); }));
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
      b.setAttribute('fill', on ? '#f1dcd6' : b.dataset.fill || '#fff');
      b.setAttribute('stroke', on ? '#8a2a2a' : b.dataset.line || '#c4b9a9');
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
  return { entered() { if (ctx.scroll) $('.side-panel', node).scrollTop = ctx.scroll; } };
}
