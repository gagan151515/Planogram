import { icon } from './icons.js';
import { state, storeFill, persist, findStore } from './data.js';
import { remote, userEmail, signOut, flush, unsaved } from './storage.js';
import { loadItems } from './sales.js';
import { floorMap } from './floormap.js';
import { esc, $, $$, toast, dialog } from './util.js';
import { loadPics } from './sitepics.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';
import { dueCount } from './ideas.js';
import { homeSearch } from './homesearch.js';

// Put the photos from a link on their stores, then say so.
async function addPhotos(text) {
  const done = [];
  for (const [id, code] of text.split(',').map(t => t.split(':'))) {
    const st = findStore(id);
    if (!st) continue;
    try { await loadPics(code); } catch (e) { continue; }
    if (st.photos !== code) { st.photos = code; persist(); }
    done.push(st);
  }
  if (!done.length) { toast('That link does not hold store photos', 'ac'); return; }
  dialog(`<h2>The photos are in</h2><div class="mut" style="margin:6px 0 14px">Open a layout to see them inside the comments.</div>
    <div class="row" style="flex-wrap:wrap">${done.map(st => `<button class="pill" data-to="${st.id}">${icon('image')} ${esc(st.name)}</button>`).join('')}</div>`, (d, close) => $$('[data-to]', d).forEach(b => b.addEventListener('click', () => { close(); nav(`#/store/${b.dataset.to}/layout`); })));
}

// Load the website again with its newest files. The browser keeps old ones for up to 10 minutes, so a plain reload can miss an update.
async function refresh(btn) {
  btn.disabled = true; btn.classList.add('spin');
  try {
    await flush();
    if (unsaved()) throw new Error('not saved');
    const files = performance.getEntriesByType('resource').map(r => r.name).filter(u => u.startsWith(location.origin) && /\.(js|css|json)(\?|$)/.test(u));
    await Promise.all([location.href.split('#')[0], ...new Set(files)].map(u => fetch(u, { cache: 'reload' }).then(r => r.blob())));
    location.reload();
  } catch (e) {
    btn.disabled = false; btn.classList.remove('spin');
    toast('Could not refresh: your changes are not saved yet, or there is no internet. Try again in a moment.', 'ac');
  }
}

export function homeScreen(node, route = {}) {
  node.classList.add('home', 'front');
  node.innerHTML = topbar([['Home page']], `<button class="pill" data-refresh title="Refresh: get the newest version of the website" aria-label="Refresh the website">${icon('refresh-cw')}</button><a class="pill" href="#/ideas" data-nav="#/ideas" title="Things we agreed to bring in later">${icon('flask-conical')} Future ideas${dueCount() ? `<span class="badge">${dueCount()} due</span>` : ''}</a><a class="pill" href="#/items" data-nav="#/items" title="Every item by PLU, and which stores carry it">${icon('shopping-bag')} <span>Products<span data-count></span></span></a>${remote ? `<button class="pill" data-signout title="Sign out">${esc(userEmail())} · Sign out</button>` : ''}`);
  const search = homeSearch(node);
  bindNav(node, nav);
  loadItems().then(d => { if (d) $('[data-count]', node).textContent = ` · ${d.items.length.toLocaleString()}`; }).catch(() => { /* the button works without its count */ });
  if (route.photos) addPhotos(route.photos);
  const so = $('[data-signout]', node);
  so && so.addEventListener('click', async () => { await flush(); if (unsaved()) { toast('Not signed out: your last change is not saved yet. Check your internet and try again.', 'ac'); return; } await signOut(); location.reload(); });

  $('[data-refresh]', node).addEventListener('click', e => refresh(e.currentTarget));

  return search;
}

// The stores, one card each.
export function plansScreen(node) {
  const S = state();
  const all = storeFill({ aisles: S.stores.flatMap(s => s.aisles), cooler: { doors: S.stores.flatMap(s => s.cooler.doors) } });
  const fills = S.stores.map(storeFill), short = st => st.name.replace(/^LFM\s+/, '');
  node.classList.add('plans');
  node.innerHTML = topbar([['Home page', '#/'], ['Planogram']]) + `
  <section class="card pl-sum"><div class="mut">All ${S.stores.length} stores</div><h1>${all}% of the shelves are planned</h1>
    <div class="pl-bars">${S.stores.map((st, i) => `<div><span class="bar"><i style="width:${Math.min(100, fills[i])}%"></i></span>${esc(short(st))}</div>`).join('')}</div></section>
  <div class="stores">${S.stores.map((st, i) => {
    const f = Math.min(100, fills[i]);
    return `<div class="card store-card" data-store="${st.id}" tabindex="0" role="button" aria-label="Open ${esc(st.name)}, ${fills[i]}% planned">
      <div class="thumb">${floorMap(330, 178, st, { sm: 1 })}</div>
      <div class="ft"><span class="ring" title="${fills[i]}% planned"><svg viewBox="0 0 62 62" aria-hidden="true"><circle cx="31" cy="31" r="27"/>${f ? `<circle cx="31" cy="31" r="27" pathLength="100" stroke-dasharray="${f} 100"/>` : ''}</svg><b>${fills[i]}%</b></span>
      <div class="tx"><div class="nl"><div class="nm" data-field="name" spellcheck="false">${esc(short(st))}</div><button class="edit-btn" data-edit title="Rename store" aria-label="Rename store">${icon('pencil')}</button></div>
      <div class="mut">${st.aisles.length} aisles${st.plan ? '' : ', sample layout'}</div></div>${icon('arrow-right')}</div>
    </div>`;
  }).join('')}
  </div>`;
  bindNav(node, nav);
  const open = card => {
    const thumb = $('.thumb', card).getBoundingClientRect();
    nav(`#/store/${card.dataset.store}`, { kind: 'store-in', fromRect: thumb });
  };
  $$('[data-store]', node).forEach(card => {
    card.addEventListener('click', e => { if (e.target.closest('[data-edit],[contenteditable=true]')) return; open(card); });
    card.addEventListener('keydown', e => { if (e.target === card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(card); }; });
    $('[data-edit]', card).addEventListener('click', e => { e.stopPropagation(); rename(card); });
  });

  function rename(card) {
    const st = S.stores.find(s => s.id === card.dataset.store);
    const nm = $('.nm', card);
    nm.textContent = st.name;
    nm.contentEditable = 'true';
    nm.focus();
    document.getSelection().selectAllChildren(nm);
    const finish = keep => {
      nm.contentEditable = 'false';
      const v = nm.textContent.trim();
      if (keep && v && v !== st.name) { st.name = v.slice(0, 40); persist(); toast(`Renamed to ${st.name} ✓`); }
      nm.textContent = short(st);
    };
    nm.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); nm.blur(); } if (e.key === 'Escape') { nm.textContent = st.name; nm.blur(); } e.stopPropagation(); };
    nm.onblur = () => finish(true);
  }
  return {};
}
