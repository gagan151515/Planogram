import { icon } from './icons.js';
import { findStore, aisleFill, sideFill, secsFill, fillColor, persist, widthOf } from './data.js';
import { floorMap } from './floormap.js';
import { endsOf } from './ends.js';
import { fixturesOf, placedIn, spotsIn, clearStore } from './fixtures.js';
import { saveArchive } from './storage.js';
import { islandsOf, sideNames } from './islands.js';
import { realFixtures, lookOf, aislesOf } from './plan.js';
import { esc, $, $$, toast, clone, dialog } from './util.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';

const cleared = {}; // store id -> what Clear store took off, for Undo until the page is closed
export function mapScreen(node, route, ctx = {}) {
  const st = findStore(route.store);
  if (!st) return { redirect: true };
  const fills = st.aisles.map(aisleFill);
  const sideFills = st.aisles.map(a => [sideFill(a.sides.A), sideFill(a.sides.B)]);
  const fixtures = fixturesOf(st), real = realFixtures(st);
  // A frozen island: its freezers and the dry shelves over them are shown and filled apart. dry = the dry part of a side.
  const isIce = st.aisles.map((a, i) => { const it = real && st.plan && aislesOf(st.plan)[i]; return !!it && lookOf(it) === 'freezer' && a.sides.A[0].shelves.length > 1; });
  const part = (l, dry) => sideFill(l.map(s => ({ ...s, shelves: dry ? s.shelves.slice(0, -1) : s.shelves.slice(-1) })));
  st.aisles.forEach((a, i) => { if (isIce[i]) { sideFills[i] = [part(a.sides.A, false), part(a.sides.B, false)]; fills[i] = part([...a.sides.A, ...a.sides.B], false); } });
  const isles = islandsOf(st).flatMap(x => { const l = x.rec ? Object.values(x.rec.sides).flat() : [], f = dry => l.length ? secsFill(l.map(s => ({ ...s, shelves: s.shelves.filter(sh => !!sh.dry === dry) }))) : 0; return x.look === 'cheese' ? [{ ...x, part: '', fill: f(false) }, { ...x, part: 'dry', title: `${x.title} · dry on top`, fill: f(true) }] : [{ ...x, part: '', fill: f(false) }]; });
  const every = endsOf(st), ends = every.filter(e => !e.cold && !e.ice), ices = every.filter(e => e.ice).sort((a, b) => a.title.localeCompare(b.title)), colds = every.filter(e => e.cold), endInfo = Object.fromEntries(every.map(e => [e.key, { key: e.key, title: e.title, cold: !!e.cold, ice: !!e.ice, promo: !!(e.rec && e.rec.promo), fill: e.rec ? secsFill(e.rec.sides.A) : 0 }]));
  const back = cleared[st.id] && cleared[st.id].can();
  node.innerHTML = topbar([['All stores', '#/'], [st.name]], `${back ? `<button class="pill" data-unclear>${icon('undo-2')} Undo clear store</button>` : spotsIn(st) ? `<button class="pill" data-clearstore>${icon('eraser')} Clear store</button>` : ''}<button class="pill" data-nav="#/store/${st.id}/layout">${icon('pencil')} ${st.planDraft ? 'Continue layout draft' : 'Edit layout'}</button>${real ? '' : `${fixtures.some(f => f.kind === 'cooler' && !f.no) ? `<button class="pill" data-go="cooler">${icon('snowflake')} Cooler wall</button>` : ''}<button class="pill" data-nav="#/endcap">${icon('tag')} Promo endcap</button>`}`) + `
  <div class="card map-card">${floorMap(1200, 725, st, { sideFills, ends: endInfo })}</div>
  <div class="card side-panel">
    <div style="display:flex;align-items:center;gap:6px"><div class="ttl" spellcheck="false">${esc(st.name)}</div><button class="edit-btn" style="opacity:.6" title="Rename store" aria-label="Rename store">${icon('pencil')}</button></div>
<div class="mut">${st.aisles.length} aisles · ${st.cooler.doors.length} cooler doors</div>
    <div class="mut" style="margin:20px 0 4px;font-size:13px">Aisles</div>
    <div class="alist">${st.aisles.map((a, i) => `<button class="arow" data-aisle="${a.num}"><span class="num">${a.num}</span><span class="lbl">${esc(a.name || 'Aisle ' + a.num)}</span><span class="bar"><i style="width:${Math.min(100, fills[i])}%;background:${fillColor(fills[i])}"></i></span><span class="pct mut">${fills[i]}%</span></button>${isIce[i] ? `<button class="arow" data-aisle="${a.num}" data-part="dry"><span class="num">${a.num}</span><span class="lbl">${esc(a.name || 'Aisle ' + a.num)} · dry on top</span><span class="mut" style="font-size:13px">${part([...a.sides.A, ...a.sides.B], true)}%</span></button>` : ''}`).join('')}
      ${fixtures.map(f => { const n = f.secs().length, u = f.kind === 'cooler' ? 'door' : real ? 'section' : 'bay'; return `<button class="arow" data-go="${f.kind}" data-no="${f.no}"><span class="num cool">${icon('snowflake')}</span><span class="lbl">${esc(f.title)}</span><span class="mut" style="font-size:13px">${n} ${u}${n > 1 ? 's' : ''} · ${f.kind === 'cooler' ? secsFill(f.secs()) : sideFill(f.secs())}%</span></button>`; }).join('')}
    </div>
    ${ices.length || isles.length ? `<div class="mut" style="margin:20px 0 4px;font-size:13px">Islands</div>
    <div class="alist">${ices.map(e => `<button class="arow" data-end="${e.key}"><span class="num cool">${icon('snowflake')}</span><span class="lbl">${esc(e.title)}</span><span class="mut" style="font-size:13px">${endInfo[e.key].fill}%</span></button>`).join('')}${isles.map(x => `<button class="arow" data-island="${x.id}"${x.part ? ' data-part="dry"' : ''}><span class="num${x.look === 'cheese' && !x.part ? ' cool' : ''}">${icon(x.look === 'cheese' && !x.part ? 'snowflake' : x.look === 'bakery' ? 'croissant' : 'shopping-bag')}</span><span class="lbl">${esc(x.title)}</span><span class="mut" style="font-size:13px">${x.fill}%</span></button>`).join('')}</div>` : ''}
    ${colds.length ? `<div class="mut" style="margin:20px 0 4px;font-size:13px">Cooler endcaps</div>
    <div class="alist">${colds.map(e => `<button class="arow" data-end="${e.key}"><span class="num cool">${icon('snowflake')}</span><span class="lbl">${esc(e.title)}</span><span class="mut" style="font-size:13px">${endInfo[e.key].fill}%</span></button>`).join('')}</div>` : ''}
    ${ends.length ? `<div class="mut" style="margin:20px 0 4px;font-size:13px">Endcaps</div>
    <div class="mut" style="font-size:12px;margin-bottom:6px">${real ? 'Each one starts empty and belongs to this store only. Press <b>Promo</b> if one should hold the promo endcap from the home page.' : 'Press <b>Promo</b> on the ones that hold the promo endcap. Click any other to plan it.'}</div>
    <div class="alist">${ends.map(e => { const i = endInfo[e.key]; return `<div class="erow"><button class="arow" data-end="${e.key}"><span class="lbl">${esc(e.title)}</span><span class="mut" style="font-size:13px">${i.promo ? '' : i.fill + '%'}</span></button><button class="promo-tg${i.promo ? ' on' : ''}" data-promo="${e.key}" aria-pressed="${i.promo}" title="${i.promo ? 'Promo endcap. Press to plan it yourself' : 'Make this a promo endcap'}">${icon('tag')} Promo</button></div>`; }).join('')}</div>` : ''}
    <div class="mut" style="font-size:12px;margin-top:18px">${st.plan ? 'Click an aisle to open that side. A is the left or top side, B the right or bottom side.' : 'Click the left half of an aisle for Side A, the right half for Side B. Layout and sizes are samples: press Edit layout to put in the real ones.'}</div>
  </div>
  <div class="card tip"></div>`;
  bindNav(node, nav);
  const again = () => nav(location.hash, { kind: 'stay', force: true });
  const cl = $('[data-clearstore]', node), un = $('[data-unclear]', node);
  if (un) un.addEventListener('click', () => { if (cleared[st.id].undo()) { persist(); toast('Everything is back on the shelves'); } delete cleared[st.id]; again(); });
  if (cl) cl.addEventListener('click', () => {
    const n = placedIn(st, widthOf).size;
    dialog(`<h2>Clear all of ${esc(st.name)}?</h2><div class="mut" style="margin-top:6px">This takes ${n === 1 ? 'the 1 product' : `all ${n.toLocaleString()} products`} off every aisle, cooler, freezer, endcap and island of this store. The shelves, sizes and layout stay. Other stores and the shared promo endcap don't change.</div>
      <div class="foot"><span></span><span class="row"><button class="pill flat" data-x>Cancel</button><button class="pill ac" data-ok>${icon('eraser')} Clear the whole store</button></span></div>`, (d, close) => {
      $('[data-x]', d).addEventListener('click', close);
      $('[data-ok]', d).addEventListener('click', async e => {
        const btn = e.currentTarget; btn.disabled = true;
        // keep a copy of the store as it is now, for when Undo is gone
        try { await saveArchive(`archive:clear:${st.id}:${Date.now()}`, { kind: 'clear', store: st.id, name: st.name }, clone(st)); }
        catch (err) { btn.disabled = false; toast('Could not save a copy of the store, so nothing was cleared: ' + err.message, 'ac'); return; }
        cleared[st.id] = clearStore(st);
        persist(); close(); toast(`${st.name} is empty. Undo clear store brings it back.`); again();
      });
    });
  });
  const tip = $('.tip', node), card = $('.map-card', node);
  const born = performance.now();

  const openSide = (n, side, rectNode, dry) => {
    const r = rectNode ? rectNode.getBoundingClientRect() : null;
    nav(`#/store/${st.id}/aisle/${n}/${side}${dry ? '/dry' : ''}`, { kind: r ? 'zoom-in' : '', focus: r });
  };
  const wide = n => { const b = $(`[data-aisle="${n}"] .aisle-body`, card).getBoundingClientRect(); return b.width > b.height; }; // runs side to side
  const go = (kind, no) => {
    const f = fixtures.find(x => x.kind === kind && (!x.no || x.no === no)), spot = $(`[data-go="${kind}"]${no ? `[data-no="${no}"]` : ''} rect`, card);
    if (f) nav(`#/store/${st.id}/${f.path}`, spot ? { kind: 'zoom-in', focus: spot.getBoundingClientRect() } : {});
  };

  $$('.hit', card).forEach(h => {
    const n = +h.closest('[data-aisle]').dataset.aisle, side = h.dataset.side, a = st.aisles[n - 1], dry = !!h.dataset.part;
    h.addEventListener('mouseenter', () => {
      if (performance.now() - born < 900) return; // ignore while zooming in
      const f = isIce[n - 1] ? part(a.sides[side], dry) : sideFill(a.sides[side]);
      tip.innerHTML = `<div style="display:flex;justify-content:space-between;gap:8px"><b style="font-size:18px">${isIce[n - 1] ? `${dry ? 'Dry on top' : 'Frozen'} · Side ${side}` : `Aisle ${n} · Side ${side}`}</b><span class="tag" style="background:var(--acc-soft);color:var(--acc)">${f}% full</span></div><div class="mut" style="font-size:14px;margin-top:4px">${!a.sides.B.length ? 'One-sided shelf' : wide(n) ? 'A on the top side, B on the bottom side' : 'A on the left, B on the right'}</div><div class="pill ac">Open Side ${side} ${icon('arrow-right')}</div>`;
      const r = h.getBoundingClientRect(), nr = node.getBoundingClientRect();
      let x = r.right + 14 - nr.left;
      if (x + 260 > nr.width - 370) x = r.left - 264 - nr.left;
      tip.style.left = x + 'px';
      tip.style.top = Math.max(90, r.top + r.height / 2 - 70 - nr.top) + 'px';
      tip.classList.add('on');
      highlight(n);
    });
    h.addEventListener('mouseleave', () => { tip.classList.remove('on'); highlight(null); });
    h.addEventListener('click', () => openSide(n, side, h, dry));
  });
  $$('[data-end]', node).forEach(z => {
    const i = endInfo[z.dataset.end], onMap = !!z.closest('svg'), spot = $(`.ecspot[data-end="${i.key}"]`, card);
    z.addEventListener('click', () => nav(`#/store/${st.id}/end/${i.key}`, spot ? { kind: 'zoom-in', focus: spot.getBoundingClientRect() } : {}));
    z.addEventListener('mouseenter', () => {
      spot && spot.classList.add('hl');
      if (!onMap || performance.now() - born < 900) return;
      tip.innerHTML = `<b style="font-size:18px">${esc(i.title)}</b><div class="mut" style="font-size:14px;margin-top:4px">${i.ice ? `Freezer turned sideways, ${i.fill}% full` : i.cold ? `Chilled drinks, ${i.fill}% full` : i.promo ? 'Promo endcap: holds the shared promo design' : `Regular endcap, ${i.fill}% full`}</div><div class="pill ac">Open ${i.ice ? 'freezer' : 'endcap'} ${icon('arrow-right')}</div>`;
      const r = z.getBoundingClientRect(), nr = node.getBoundingClientRect();
      let x = r.right + 14 - nr.left;
      if (x + 260 > nr.width - 370) x = r.left - 264 - nr.left;
      tip.style.left = x + 'px'; tip.style.top = Math.max(90, r.top + r.height / 2 - 60 - nr.top) + 'px';
      tip.classList.add('on');
    });
    z.addEventListener('mouseleave', () => { tip.classList.remove('on'); spot && spot.classList.remove('hl'); });
  });
  $$('[data-island]', node).forEach(z => {
    const x = isles.find(i => i.id === z.dataset.island && i.part === (z.dataset.part || '')), side = z.dataset.side, spot = $(`.ecspot[data-island="${x.id}"]`, card);
    z.addEventListener('click', () => nav(`#/store/${st.id}/island/${x.id}/${side || 'A'}${x.part ? '/dry' : ''}`, spot ? { kind: 'zoom-in', focus: spot.getBoundingClientRect() } : {}));
    z.addEventListener('mouseenter', () => {
      spot.classList.add('hl');
      if (!z.closest('svg') || performance.now() - born < 900) return;
      const full = !side ? x.fill : x.rec ? secsFill(x.rec.sides[side].map(s => ({ ...s, shelves: s.shelves.filter(sh => !sh.dry) }))) : 0;
      tip.innerHTML = `<b style="font-size:18px">${esc(x.title)}${side ? ` · ${sideNames(x.it)[side]}` : ''}</b><div class="mut" style="font-size:14px;margin-top:4px">${x.part ? 'Dry shelf' : x.look === 'cheese' ? 'Open cooler with steps' : 'Wooden steps'}, ${full}% full. ${side ? 'Click any of the 4 sides.' : 'Shop from 4 sides.'}</div><div class="pill ac">Open${side ? ' ' + sideNames(x.it)[side].toLowerCase() : ''} ${icon('arrow-right')}</div>`;
      const r = spot.getBoundingClientRect(), nr = node.getBoundingClientRect();
      let left = r.right + 14 - nr.left;
      if (left + 260 > nr.width - 370) left = r.left - 264 - nr.left;
      tip.style.left = left + 'px'; tip.style.top = Math.max(90, r.top + r.height / 2 - 60 - nr.top) + 'px';
      tip.classList.add('on');
    });
    z.addEventListener('mouseleave', () => { tip.classList.remove('on'); spot.classList.remove('hl'); });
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
    r.addEventListener('click', () => openSide(n, 'A', $(`[data-aisle="${n}"] .hit[data-side="A"]${r.dataset.part ? '[data-part]' : ''}`, card), !!r.dataset.part));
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
