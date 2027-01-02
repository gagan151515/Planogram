import { icon } from './icons.js';
import { findStore, aisleFill, sideFill, secsFill, fillColor, persist, widthOf, P, state, goodsReady, salesRows, salesWeeks, salesWhen } from './data.js';
import { floorMap } from './floormap.js';
import { endsOf } from './ends.js';
import { guesses, markOf } from './guess.js';
import { fixturesOf, findFixture, placedIn, spotsIn, clearStore } from './fixtures.js';
import { saveArchive } from './storage.js';
import { islandsOf, sideNames } from './islands.js';
import { heatOf, cutsOf, stepOf, STEPS } from './heat.js';
import { spotsOf, findPlaced } from './finder.js';
import { lookOf, aislesOf, canOff, isOff, titleOf } from './plan.js';
import { esc, $, $$, toast, clone, dialog, keepScroll } from './util.js';
import { topbar, bindNav } from './ui.js';
import { canStore, EDIT } from './access.js';
import { nav } from './app.js';

// One line of the store's list: what it is, how full, and a bar under the name.
const row = (attrs, num, label, fill, meta = '', cool = false) => `<button class="arow" ${attrs}><span class="num${cool ? ' cool' : ''}">${num}</span><span class="lbl" title="${esc(label)}"><span class="nm">${esc(label)}</span><span class="bar"><i style="width:${Math.min(100, fill)}%;background:${fillColor(fill)}"></i></span></span><span class="pct">${fill}%${meta ? `<small>${meta}</small>` : ''}</span></button>`;

const cleared = {}; // store id -> what Clear store took off, for Undo until the page is closed
export function mapScreen(node, route, ctx = {}) { // ctx.find: a product to point out, picked in the search on the home page
  const st = findStore(route.store);
  if (!st) return { redirect: true };
  const fills = st.aisles.map(aisleFill);
  const sideFills = st.aisles.map(a => [sideFill(a.sides.A), sideFill(a.sides.B)]);
  const fixtures = fixturesOf(st);
  // A frozen island: its freezers and the dry shelves over them are shown and filled apart. dry = the dry part of a side.
  const isIce = st.aisles.map((a, i) => { const it = st.plan && aislesOf(st.plan)[i]; return !!it && lookOf(it) === 'freezer' && a.sides.A[0].shelves.length > 1; });
  const part = (l, dry) => sideFill(l.map(s => ({ ...s, shelves: dry ? s.shelves.slice(0, -1) : s.shelves.slice(-1) })));
  st.aisles.forEach((a, i) => { if (isIce[i]) { sideFills[i] = [part(a.sides.A, false), part(a.sides.B, false)]; fills[i] = part([...a.sides.A, ...a.sides.B], false); } });
  const isles = islandsOf(st).flatMap(x => { const l = x.rec ? Object.values(x.rec.sides).flat() : [], f = dry => l.length ? secsFill(l.map(s => ({ ...s, shelves: s.shelves.filter(sh => !!sh.dry === dry) }))) : 0; return x.look === 'cheese' ? [{ ...x, part: '', fill: f(false) }, { ...x, part: 'dry', title: `${x.title} · dry on top`, fill: f(true) }] : [{ ...x, part: '', fill: f(false) }]; });
  const every = endsOf(st), ends = every.filter(e => !e.cold && !e.ice), ices = every.filter(e => e.ice).sort((a, b) => a.title.localeCompare(b.title)), colds = every.filter(e => e.cold), endInfo = Object.fromEntries(every.map(e => [e.key, { key: e.key, title: e.title, cold: !!e.cold, ice: !!e.ice, promo: !!(e.rec && e.rec.promo), fill: e.rec ? secsFill(e.rec.sides.A) : 0 }]));
  const special = st.plan ? st.plan.items.filter(canOff) : [];
  const back = cleared[st.id] && cleared[st.id].can();
  node.innerHTML = topbar([['Planogram', '#/plans'], [st.name]], `<div class="map-find"><label class="it-find">${icon('search')}<input type="search" placeholder="Find an item: name, brand or PLU" aria-label="Find an item in this store by name, brand or PLU" autocomplete="off"></label><div class="card mf-list" hidden></div></div>${back ? `<button class="pill" data-unclear>${icon('undo-2')} Undo clear store</button>` : spotsIn(st) ? `<button class="pill danger" data-clearstore>${icon('eraser')} Clear store</button>` : ''}<button class="pill" data-heat aria-pressed="false" title="Colour the map by what each shelf section sells">${icon('flame')} Heat map</button><button class="pill" data-nav="#/store/${st.id}/sales/cooler" title="How many shelves each category gets, from this store's sales">${icon('rows-3')} Shelves by sales</button><button class="pill" data-nav="#/store/${st.id}/layout">${icon('pencil')} ${st.planDraft ? 'Continue layout draft' : 'Edit layout'}</button>`) + `
  <div class="card map-card">${floorMap(1200, 725, st, { sideFills, ends: endInfo, mark: it => markOf(st, it) })}</div>
  <div class="card side-panel">
    <div class="heat-box" hidden></div>
    <div style="display:flex;align-items:center;gap:6px"><div class="ttl" spellcheck="false">${esc(st.name)}</div><button class="edit-btn" style="opacity:.6" title="Rename store" aria-label="Rename store">${icon('pencil')}</button></div>
<div class="mut">${st.aisles.length} aisles · ${st.cooler.doors.length} cooler doors${canStore(st.id, EDIT) ? `<br><button class="older" data-nav="#/store/${st.id}/older">${icon('history')} Older versions</button>` : ''}</div>
    <h3>Aisles</h3>
    <div class="alist">${st.aisles.map((a, i) => { const nm = a.name || 'Aisle ' + a.num; return row(`data-aisle="${a.num}"`, a.num, nm, fills[i]) + (isIce[i] ? row(`data-aisle="${a.num}" data-part="dry"`, a.num, nm + ', dry on top', part([...a.sides.A, ...a.sides.B], true)) : ''); }).join('')}</div>
    ${fixtures.length ? `<h3>Coolers</h3>
    <div class="alist">${fixtures.map(f => { const n = f.secs().length, u = f.kind === 'cooler' ? 'door' : 'section'; return row(`data-go="${f.kind}" data-no="${f.no}"`, icon('snowflake'), f.title, f.kind === 'cooler' ? secsFill(f.secs()) : sideFill(f.secs()), `${n} ${u}${n > 1 ? 's' : ''}`, true); }).join('')}</div>` : ''}
    ${ices.length || isles.length ? `<h3>Islands</h3>
    <div class="alist">${ices.map(e => row(`data-end="${e.key}"`, icon('snowflake'), e.title, endInfo[e.key].fill, '', true)).join('')}${isles.map(x => { const cool = x.look === 'cheese' && !x.part; return row(`data-island="${x.id}"${x.part ? ' data-part="dry"' : ''}`, icon(cool ? 'snowflake' : x.look === 'bakery' ? 'croissant' : 'shopping-bag'), x.title, x.fill, '', cool); }).join('')}</div>` : ''}
    ${special.length ? `<h3>Special fixtures</h3>
    <div class="mut" style="font-size:12px;margin-bottom:6px">Turn off what this store doesn't use now. Its shelves and products stay saved.</div>
    <div class="alist">${special.map(it => `<button class="arow sw-row" role="switch" aria-checked="${!isOff(it)}" data-use="${esc(it.id)}"><span class="lbl">${esc(it.name || titleOf(st.plan, it))}</span><span class="mut">${isOff(it) ? 'Off' : 'On'}</span><i class="sw-tg"></i></button>`).join('')}</div>` : ''}
    ${colds.length ? `<h3>Cooler endcaps</h3>
    <div class="alist">${colds.map(e => row(`data-end="${e.key}"`, icon('snowflake'), e.title, endInfo[e.key].fill, '', true)).join('')}</div>` : ''}
    ${ends.length ? `<h3>Endcaps</h3>
    <div class="mut" style="font-size:12px;margin-bottom:6px">Each one starts empty and belongs to this store only. Press <b>Promo</b> if one should hold the promo endcap from the Planogram page.</div>
    <div class="alist">${ends.map(e => { const i = endInfo[e.key]; return `<div class="erow"><button class="arow" data-end="${e.key}"><span class="lbl">${esc(e.title)}</span><span class="mut" style="font-size:13px">${i.promo ? '' : i.fill + '%'}</span></button><button class="promo-tg${i.promo ? ' on' : ''}" data-promo="${e.key}" aria-pressed="${i.promo}" title="${i.promo ? 'Promo endcap. Press to plan it yourself' : 'Make this a promo endcap'}">${icon('tag')} Promo</button></div>`; }).join('')}</div>` : ''}
    ${st.plan && st.plan.items.some(it => guesses(st, it).length) ? '<div class="mut guess-key"><i class="gmark">!</i> A size here is still a guess. Press Edit layout to check it. <i class="gmark ok">✓</i> Checked.</div>' : ''}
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
      <div class="foot"><span></span><span class="row"><button class="pill flat" data-x>Cancel</button><button class="pill danger" data-ok>${icon('eraser')} Clear the whole store</button></span></div>`, (d, close) => {
      $('[data-x]', d).addEventListener('click', close);
      $('[data-ok]', d).addEventListener('click', async e => {
        const btn = e.currentTarget; btn.disabled = true;
        // keep a copy of the store as it is now, for when Undo is gone
        try { await saveArchive(`archive:clear:${st.id}:${Date.now()}`, { kind: 'clear', store: st.id, name: st.name }, clone(st)); }
        catch (err) { btn.disabled = false; toast('Could not save a copy of the store, so nothing was cleared. Check your internet and try again. ' + err.message, 'ac'); return; }
        cleared[st.id] = clearStore(st);
        persist(); close(); toast(`${st.name} is empty. Undo clear store brings it back.`); again();
      });
    });
  });
  const tip = $('.tip', node), card = $('.map-card', node);
  const born = performance.now();

  // Find an item: its aisle flashes and stays marked until the search is emptied
  const findBox = $('.map-find', node), findIn = $('input', findBox), findList = $('.mf-list', findBox), MOST = 40;
  let hits = [], found = null;
  const spotText = l => `${l[0].where}${l.length > 1 ? ` and ${l.length - 1} more ${l.length > 2 ? 'places' : 'place'}` : ''}`;
  const lookUp = () => {
    hits = findPlaced(spotsOf(st, widthOf), P, findIn.value);
    findList.hidden = !findIn.value.trim();
    findList.innerHTML = hits.slice(0, MOST).map(({ p, spots }, i) => `<button class="mf-row" data-hit="${i}">${p.src ? `<img src="${p.src}" alt="">` : '<span></span>'}<span class="mf-txt"><b>${esc(p.name)}</b><span>${esc(spotText(spots))}</span>${p.plu ? `<small>PLU ${esc(p.plu)}</small>` : ''}</span></button>`).join('')
      + (hits.length > MOST ? `<div class="mut mf-say">${hits.length - MOST} more. Keep typing to narrow it down.</div>` : hits.length ? '' : `<div class="mut mf-say" role="status">No item on the shelves of ${esc(st.name)} matches “${esc(findIn.value.trim())}”.</div>`);
  };
  const mark = hit => {
    $$('.found', card).forEach(x => x.classList.remove('found'));
    found = hit;
    if (hit) { hit.spots.forEach(s => $$(s.sel, card).forEach(x => x.classList.add('found'))); findList.hidden = true; }
    untip();
  };
  function untip() {
    const at = found && $(found.spots[0].sel, card);
    tip.classList.toggle('on', !!at); tip.classList.toggle('pin', !!at);
    if (!at) return;
    tip.innerHTML = `<b style="font-size:16px">${esc(found.p.name)}</b>${found.spots.slice(0, 4).map((s, i) => `<div class="tip-spot"><span class="mut">${esc(s.where)}</span><button data-spot="${i}" title="Show it on the shelf" aria-label="Show it on the shelf: ${esc(s.where)}">${icon('arrow-right')}</button></div>`).join('')}${found.spots.length > 4 ? `<div class="mut" style="font-size:14px">and ${found.spots.length - 4} more</div>` : ''}`;
    const r = at.getBoundingClientRect(), nr = node.getBoundingClientRect();
    let x = r.right + 14 - nr.left;
    if (x + 260 > nr.width - 370) x = r.left - 264 - nr.left;
    tip.style.left = Math.max(8, x) + 'px';
    tip.style.top = Math.max(90, Math.min(r.top + r.height / 2 - 70 - nr.top, nr.height - tip.offsetHeight - 16)) + 'px';
  }
  const find = () => (found ? found.p.id : null); // goes along to the shelf screen, which marks it there
  tip.addEventListener('click', e => { const b = e.target.closest('[data-spot]'); if (b) $(found.spots[+b.dataset.spot].sel, card).dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  findIn.addEventListener('input', () => { mark(null); lookUp(); });
  findIn.addEventListener('focus', () => { if (findIn.value.trim()) lookUp(); });
  findBox.addEventListener('focusout', e => { if (!findBox.contains(e.relatedTarget)) findList.hidden = true; });
  findList.addEventListener('mousedown', e => e.preventDefault()); // Safari: a pressed button takes no focus, so the list would close before the click
  findList.addEventListener('click', e => { const b = e.target.closest('[data-hit]'); if (b) mark(hits[+b.dataset.hit]); });
  findBox.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target === findIn && hits.length && !findList.hidden) { e.preventDefault(); mark(hits[0]); }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const l = [findIn, ...$$('.mf-row', findList)], to = l[l.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1)];
    if (to && !findList.hidden) to.focus();
  });

  const openSide = (n, side, rectNode, dry) => {
    const r = rectNode ? rectNode.getBoundingClientRect() : null;
    nav(`#/store/${st.id}/aisle/${n}/${side}${dry ? '/dry' : ''}`, { kind: r ? 'zoom-in' : '', focus: r, find: find() });
  };
  const wide = n => { const b = $(`[data-aisle="${n}"] .aisle-body`, card).getBoundingClientRect(); return b.width > b.height; }; // runs side to side
  const go = (kind, no) => {
    const f = findFixture(st, kind, no), spot = $(`[data-go="${kind}"]${no ? `[data-no="${no}"]` : ''} rect`, card);
    if (f) nav(`#/store/${st.id}/${f.path}`, { ...(spot && { kind: 'zoom-in', focus: spot.getBoundingClientRect() }), find: find() });
  };

  // Heat map: every section in the colour of its sales a week for each foot of shelf
  let heat = null, by = 'money';
  const heatBox = $('.heat-box', node), heatBtn = $('[data-heat]', node), say = v => (by === 'money' ? '$' : '') + (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString('en') + (by === 'money' ? '' : ' sold');
  const codeOf = x => (x && !x.matches('.hit,.dryspot') && x.nextElementSibling && x.nextElementSibling.tagName === 'text' ? x.nextElementSibling : null); // its section code, C-14
  const paint = (z, i) => $$(z.sel, card).forEach(x => {
    x.style.fill = i == null ? '' : i < 0 ? '#efebe3' : STEPS[i];
    if (codeOf(x)) codeOf(x).style.fill = i > 2 ? '#fff' : '';
  });
  function drawHeat() {
    const zones = heat.filter(z => z.items.length).map(z => Object.assign(z, { v: z[by] / z.ft })).sort((a, b) => b.v - a.v), cuts = cutsOf(zones.map(z => z.v));
    heat.forEach(z => paint(z, z.items.length ? stepOf(z.v, cuts) : -1));
    const list = (l, t) => `<h3>${t}</h3><div class="alist">${l.map(z => { const i = stepOf(z.v, cuts), code = codeOf($(z.sel, card)); return `<button class="arow" data-zone="${heat.indexOf(z)}"><span class="heat-no" style="background:${STEPS[i]};color:${i > 2 ? '#fff' : 'var(--ink)'}">${code ? code.textContent : ''}</span><span class="lbl">${esc(z.title)}</span><span class="pct">${say(z.v)}</span></button>`; }).join('')}</div>`;
    const n = Math.min(5, zones.length >> 1);
    heatBox.innerHTML = `<div class="ttl">Heat map</div><div class="mut">${by === 'money' ? 'Sales' : 'Items sold'} a week for each foot of shelf, ${salesWhen()}.</div>
      <div class="seg-tg" role="group" aria-label="Colour by">${[['money', 'Sales $'], ['units', 'Items sold']].map(([k, t]) => `<button data-by="${k}" class="${by === k ? 'on' : ''}" aria-pressed="${by === k}">${t}</button>`).join('')}</div>
      ${zones.length ? `<div class="heat-key">${STEPS.map((c, i) => (i && cuts[i] === cuts[i - 1] ? '' : `<span><i style="background:${c}"></i>${i ? `${say(cuts[i - 1])}+` : `< ${say(cuts[0])}`}</span>`)).join('')}</div><div class="mut heat-none"><i class="heat-sw"></i> Nothing placed yet</div>
      ${n ? list(zones.slice(0, n), 'Sell the most') + list(zones.slice(-n).reverse(), 'Sell the least') : ''}` : '<p>No products are on the shelves of this store yet, so there is nothing to colour.</p>'}`;
    $$('[data-by]', heatBox).forEach(b => b.addEventListener('click', () => { by = b.dataset.by; drawHeat(); $(`[data-by="${by}"]`, heatBox).focus(); }));
    $$('[data-zone]', heatBox).forEach(b => {
      const z = heat[b.dataset.zone], at = $(z.sel, card);
      if (!at) return;
      b.addEventListener('mouseenter', () => heatTip(z, at));
      b.addEventListener('mouseleave', () => heatTip());
      b.addEventListener('click', () => at.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    });
  }
  function heatTip(z, at) {
    $$('.heat-on', card).forEach(x => x.classList.remove('heat-on'));
    tip.classList.toggle('on', !!z);
    if (!z) return;
    at.classList.add('heat-on');
    const top = z.items.slice().sort((a, b) => b[by] - a[by]).slice(0, 3);
    tip.innerHTML = `<b style="font-size:16px">${esc(z.title)}</b>${z.items.length ? `<div class="heat-big">${say(z.v)}<span>a week per foot</span></div><div class="mut" style="font-size:14px">${say(z[by])} a week in all, ${z.items.length} ${z.items.length === 1 ? 'product' : 'products'}</div>${top.map(x => `<div class="tip-spot"><span>${esc(P[x.id] ? P[x.id].name : 'Unknown product')}</span><b>${say(x[by])}</b></div>`).join('')}` : '<div class="mut" style="font-size:14px;margin-top:4px">Nothing placed yet</div>'}`;
    const r = at.getBoundingClientRect(), nr = node.getBoundingClientRect();
    let x = r.right + 14 - nr.left;
    if (x + 260 > nr.width - 370) x = r.left - 264 - nr.left;
    tip.style.left = Math.max(8, x) + 'px';
    tip.style.top = Math.max(90, Math.min(r.top + r.height / 2 - 70 - nr.top, nr.height - tip.offsetHeight - 16)) + 'px';
  }
  heatBtn.addEventListener('click', async () => {
    if (heat) { heat.forEach(z => paint(z)); heat = null; heatTip(); }
    else {
      await goodsReady;
      if (!node.isConnected || heat) return;
      if (!salesRows().length) { toast('The sales could not be loaded. Check your internet and reload the page.', 'ac'); return; }
      const no = state().stores.indexOf(st), of = new Map(salesRows().map(r => [r[0], r])), w = salesWeeks();
      if (found) { findIn.value = ''; mark(null); }
      heat = heatOf(st, id => { const r = P[id] && of.get(P[id].plu); return r ? { money: r[5][no] / w, units: r[4][no] / w } : { money: 0, units: 0 }; }, widthOf);
      drawHeat();
    }
    node.classList.toggle('heat', !!heat); heatBox.hidden = !heat;
    heatBtn.classList.toggle('ac', !!heat); heatBtn.setAttribute('aria-pressed', !!heat);
  });
  card.addEventListener('mouseover', e => {
    if (!heat || found) return;
    const z = heat.find(z => e.target.matches(z.sel));
    heatTip(z, e.target);
  });
  card.addEventListener('mouseleave', () => { if (heat && !found) heatTip(); });
  $$('[data-aisle] .sect', card).forEach(x => x.addEventListener('click', () => { // the side's own shape is off while the map is coloured
    const a = x.closest('[data-aisle]').dataset.aisle;
    openSide(+a, x.dataset.sec[0], x);
  }));

  $$('.hit', card).forEach(h => {
    const n = +h.closest('[data-aisle]').dataset.aisle, side = h.dataset.side, a = st.aisles[n - 1], dry = !!h.dataset.part;
    h.addEventListener('mouseenter', () => {
      if (found || heat || performance.now() - born < 900) return; // the card of a found item stays, and ignore while zooming in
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
    h.addEventListener('mouseleave', () => { if (!heat) untip(); highlight(null); });
    h.addEventListener('click', () => openSide(n, side, h, dry));
  });
  $$('[data-end]', node).forEach(z => {
    const i = endInfo[z.dataset.end], onMap = !!z.closest('svg'), spot = $(`.ecspot[data-end="${i.key}"]`, card);
    z.addEventListener('click', () => nav(`#/store/${st.id}/end/${i.key}`, { ...(spot && { kind: 'zoom-in', focus: spot.getBoundingClientRect() }), find: find() }));
    z.addEventListener('mouseenter', () => {
      spot && spot.classList.add('hl');
      if (!onMap || found || heat || performance.now() - born < 900) return;
      tip.innerHTML = `<b style="font-size:18px">${esc(i.title)}</b><div class="mut" style="font-size:14px;margin-top:4px">${i.ice ? `Freezer turned sideways, ${i.fill}% full` : i.cold ? `Chilled drinks, ${i.fill}% full` : i.promo ? 'Promo endcap: holds the shared promo design' : `Regular endcap, ${i.fill}% full`}</div><div class="pill ac">Open ${i.ice ? 'freezer' : 'endcap'} ${icon('arrow-right')}</div>`;
      const r = z.getBoundingClientRect(), nr = node.getBoundingClientRect();
      let x = r.right + 14 - nr.left;
      if (x + 260 > nr.width - 370) x = r.left - 264 - nr.left;
      tip.style.left = x + 'px'; tip.style.top = Math.max(90, r.top + r.height / 2 - 60 - nr.top) + 'px';
      tip.classList.add('on');
    });
    z.addEventListener('mouseleave', () => { if (!heat) untip(); spot && spot.classList.remove('hl'); });
  });
  $$('[data-island]', node).forEach(z => {
    const x = isles.find(i => i.id === z.dataset.island && i.part === (z.dataset.part || '')), side = z.dataset.side, spot = $(`.ecspot[data-island="${x.id}"]`, card);
    z.addEventListener('click', () => nav(`#/store/${st.id}/island/${x.id}/${side || 'A'}${x.part ? '/dry' : ''}`, { ...(spot && { kind: 'zoom-in', focus: spot.getBoundingClientRect() }), find: find() }));
    z.addEventListener('mouseenter', () => {
      spot.classList.add('hl');
      if (!z.closest('svg') || found || heat || performance.now() - born < 900) return;
      const full = !side ? x.fill : x.rec ? secsFill(x.rec.sides[side].map(s => ({ ...s, shelves: s.shelves.filter(sh => !sh.dry) }))) : 0;
      tip.innerHTML = `<b style="font-size:18px">${esc(x.title)}${side ? ` · ${sideNames(x.it)[side]}` : ''}</b><div class="mut" style="font-size:14px;margin-top:4px">${x.part ? 'Dry shelf' : x.look === 'cheese' ? 'Open cooler with steps' : 'Wooden steps'}, ${full}% full. ${side ? 'Click any of the 4 sides.' : 'Shop from 4 sides.'}</div><div class="pill ac">Open${side ? ' ' + sideNames(x.it)[side].toLowerCase() : ''} ${icon('arrow-right')}</div>`;
      const r = spot.getBoundingClientRect(), nr = node.getBoundingClientRect();
      let left = r.right + 14 - nr.left;
      if (left + 260 > nr.width - 370) left = r.left - 264 - nr.left;
      tip.style.left = left + 'px'; tip.style.top = Math.max(90, r.top + r.height / 2 - 60 - nr.top) + 'px';
      tip.classList.add('on');
    });
    z.addEventListener('mouseleave', () => { if (!heat) untip(); spot.classList.remove('hl'); });
  });
  $$('[data-use]', node).forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.use, it = special.find(x => x.id === id), idle = !isOff(it), before = placedIn(st, widthOf);
    [st.planDraft, st.plan].forEach(p => p && p.items.forEach(x => { if (x.id === id) x.idle = idle; })); // the draft too, or Make final would bring the old choice back
    persist();
    const isle = islandsOf(st).find(x => x.id === id), fx = fixturesOf(st).find(f => f.it === it), secs = isle && isle.rec ? Object.values(isle.rec.sides).flat() : fx ? fx.secs() : [];
    const twice = idle ? 0 : new Set(secs.flatMap(s => s.shelves.flatMap(sh => sh.blocks.map(x => x.id))).filter(p => before.has(p))).size;
    toast(`${it.name || titleOf(st.plan, it)} is ${idle ? 'off. Its products stay saved' : 'on'} ✓${twice ? ` ${twice} of its products also got a place elsewhere while it was off.` : ''}`);
    again();
  }));
  $$('[data-promo]', node).forEach(b => b.addEventListener('click', () => {
    const e = ends.find(x => x.key === b.dataset.promo), rec = e.make();
    if (rec.promo) delete rec.promo; else rec.promo = true;
    persist();
    toast(rec.promo ? `${e.title} is a promo endcap ✓` : `${e.title} is a regular endcap ✓`);
    nav(location.hash, { kind: 'stay' });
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
  // back to the Planogram page: shrink into the store's card
  $$('[data-nav="#/plans"]', node).forEach(a => a.addEventListener('click', e => {
    e.preventDefault(); e.stopImmediatePropagation();
    nav('#/plans', { kind: 'store-out', toRect: home => { const t = home.querySelector(`[data-store="${st.id}"] .thumb`); return t && t.getBoundingClientRect(); } });
  }, true));
  keepScroll($('.side-panel', node), 'map:' + st.id);
  return { entered() {
    const spots = ctx.find && P[ctx.find] ? spotsOf(st, widthOf).filter(s => s.id === ctx.find) : [];
    if (spots.length) { findIn.value = P[ctx.find].name; mark({ p: P[ctx.find], spots }); }
  } };
}
