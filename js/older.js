// Older versions of one store: the copies the website keeps by itself (one a day, and one before a big change). Look at one, or bring it back.
import { icon } from './icons.js';
import { state, persist, findStore, withVersion, useKept, widthOf } from './data.js';
import { listVersions, getArchive, saveArchive, saveDay, saved } from './storage.js';
import { endsOf } from './ends.js';
import { islandsOf, sideNames } from './islands.js';
import { placedIn, fixturesOf } from './fixtures.js';
import { bayHTML } from './shelves.js';
import { esc, $, $$, toast, clone, dialog, localDay } from './util.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';

const WHY = { clear: 'Before Clear store', fill: 'Before Fill the shelves', copy: 'Before a planogram was copied here', layout: 'Before a new final layout', back: 'Before an older version was brought back' };
const date = d => new Date(d).toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const whenOf = ({ meta }) => (meta.kind === 'store' ? date(meta.day + 'T12:00') : `${date(meta.at)}, ${new Date(meta.at).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })}`);
const whyOf = ({ meta }) => WHY[meta.kind] || (meta.day === localDay() ? 'The last save today' : 'As it was at the end of that day');

const side = (secs, label) => `<div class="hist-side"><div class="mut sm">${label}</div><div class="hist-secs">${secs.map((s, si) => `<div class="hist-sec" style="flex:${s.w}">${bayHTML(s, si, { gauge: false, nox: true })}</div>`).join('')}</div></div>`;
const used = secs => secs.some(s => s.shelves.some(sh => sh.blocks.length));
const shelves = st => `<div class="hist-store">${st.aisles.filter(a => used([...a.sides.A, ...a.sides.B])).map(a => `<div class="hist-aisle"><b>Aisle ${a.num}${a.name ? ' · ' + esc(a.name) : ''}</b>${side(a.sides.A, 'Side A')}${side(a.sides.B, 'Side B')}</div>`).join('')}
        ${endsOf(st).filter(e => e.rec && !e.rec.promo && used(e.rec.sides.A)).map(e => `<div class="hist-aisle"><b>${esc(e.title)}</b><div style="max-width:360px">${side(e.rec.sides.A, 'Endcap')}</div></div>`).join('')}
        ${islandsOf(st).filter(x => x.rec && used(Object.values(x.rec.sides).flat())).map(x => `<div class="hist-aisle"><b>${esc(x.title)}</b>${Object.entries(sideNames(x.it)).map(([q, l]) => side(x.rec.sides[q], l)).join('')}</div>`).join('')}
        ${fixturesOf(st).filter(f => used(f.secs())).map(f => `<div class="hist-aisle"><b>${esc(f.title)}</b>${side(f.secs(), '')}</div>`).join('')}</div>`;

export function olderScreen(node, route) {
  const st = findStore(route.store);
  if (!st) return { redirect: true };
  const NONE = '<div class="mut hist-empty">Pick one on the left to see it.</div>';
  node.innerHTML = topbar([['Planogram', '#/plans'], [st.name, `#/store/${st.id}`], ['Older versions']]) + `
  <div class="card hist">
    <div class="hist-l"><h2 class="hist-t">Older versions</h2><div class="hist-list"><div class="mut">Loading…</div></div></div>
    <div class="hist-r">${NONE}</div>
  </div>`;
  bindNav(node, nav);
  const box = $('.hist-list', node), pane = $('.hist-r', node), bad = (e, what) => `<div style="color:var(--red)">${what} Check your internet, then reload the page. (${esc(e.message)})</div>`;
  let openId = null;
  listVersions(st.id).then(list => {
    list.sort((a, b) => b.meta.at.localeCompare(a.meta.at));
    box.innerHTML = list.map((r, i) => `<button class="hrow" data-n="${i}"><b>${whenOf(r)}</b><span class="mut sm">${whyOf(r)}</span></button>`).join('') || '<div class="mut">Nothing here yet. The website keeps a copy of this store for every day it is changed.</div>';
    $$('.hrow', box).forEach(b => b.addEventListener('click', () => { $$('.hrow', box).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); open(list[b.dataset.n]); }));
  }).catch(e => { box.innerHTML = bad(e, 'Could not load the older versions.'); });

  async function open(r) {
    openId = r.id; pane.innerHTML = '<div class="mut hist-empty">Loading…</div>';
    let old;
    try { old = await getArchive(r.id); } catch (e) { if (openId === r.id) pane.innerHTML = bad(e, 'Could not open this version.'); return; }
    if (openId !== r.id || !node.isConnected) return;
    if (!old) { pane.innerHTML = '<div class="mut hist-empty">This version is empty.</div>'; return; }
    useKept(old);
    const n = placedIn(old, widthOf).size;
    pane.innerHTML = `<div class="hist-h"><div><h2>${whenOf(r)}</h2><div class="mut">${whyOf(r)} · ${n.toLocaleString()} ${n === 1 ? 'product' : 'products'} on the shelves · empty aisles and coolers are not shown</div></div><button class="pill ac" data-back-to>${icon('undo-2')} Bring back</button></div>${n ? shelves(old) : '<div class="mut">All shelves were empty.</div>'}`;
    $('[data-back-to]', pane).addEventListener('click', () => dialog(`<h2>Bring back this version?</h2><div class="mut" style="margin-top:6px">${esc(st.name)} goes back to ${whenOf(r)}: its products, shelves and layout. The store as it is now is kept in this list, so you can return to it. Other stores don't change.</div>
      <div class="foot"><span></span><span class="row"><button class="pill flat" data-x>Cancel</button><button class="pill ac" data-ok>${icon('undo-2')} Bring back</button></span></div>`, (d, close) => {
      $('[data-x]', d).addEventListener('click', close);
      $('[data-ok]', d).addEventListener('click', async e => {
        const btn = e.currentTarget, L = state().stores, i = L.findIndex(s => s.id === st.id), now = L[i]; btn.disabled = true;
        try { await saveArchive(`archive:back:${st.id}:${Date.now()}`, { kind: 'back', store: st.id, name: st.name }, clone(now)); }
        catch (err) { btn.disabled = false; toast('Could not save a copy of the store, so nothing was changed. Check your internet and try again. ' + err.message, 'ac'); return; }
        L[i] = withVersion(now, old); persist();
        if (!await saved()) { L[i] = now; persist(); btn.disabled = false; toast('Not brought back: it could not be saved. Reload the page and try again.', 'ac'); return; }
        await saveDay(L[i]).catch(console.error);
        location.hash = `#/store/${st.id}`; location.reload(); // a version from long ago goes through the same updates as on every start
      });
    }));
  }
}
