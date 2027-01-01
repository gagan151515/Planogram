import { icon } from './icons.js';
import { state, storeFill, fillColor, persist, findStore } from './data.js';
import { remote, userEmail, signOut, flush, unsaved, listArchive } from './storage.js';
import { loadItems } from './sales.js';
import { floorMap } from './floormap.js';
import { esc, $, $$, toast, dialog } from './util.js';
import { loadPics } from './sitepics.js';
import { topbar, bindNav } from './ui.js';
import { nav } from './app.js';
import { isSent } from './sends.js';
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

// The endcap card's picture: two endcaps, drawn like the store plans. It never shows what is on them.
function endcapDrawing() {
  const box = (x, y, w, h, fill, line, r = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${line}" stroke-width=".8"/>`;
  const packs = [[[0, 11, 15], [13, 11, 15], [30, 8, 11], [40, 8, 11]], [[0, 8, 12], [10, 8, 12], [22, 15, 9], [39, 9, 14]], [[0, 16, 10], [18, 9, 15], [29, 9, 15], [40, 8, 10]]];
  const unit = (x, flip) => box(x, 9, 64, 100, '#faf8f3', '#c4b9a9', 4) + `<rect x="${x + 5}" y="14" width="54" height="10" rx="3" fill="#8a2a2a"/>`
    + packs.map((row, i) => { const y = 50 + i * 25; return row.map(([a, w, h], k) => box(x + 8 + (flip ? 48 - a - w : a), y - h, w, h, ...((i + k) % 3 ? ['#efebe3', '#c4b9a9'] : ['#e6eceb', '#b9c9c8']))).join('') + `<line x1="${x + 5}" x2="${x + 59}" y1="${y + 1}" y2="${y + 1}" stroke="#c4b9a9" stroke-width="2" stroke-linecap="round"/>`; }).join('');
  return `<svg viewBox="0 0 170 118" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Drawing of two endcaps">${unit(15)}${unit(91, true)}</svg>`;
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

// The stores and the endcap, one card each.
export function plansScreen(node) {
  const S = state();
  const ec = S.endcap;
  node.classList.add('home');
  node.innerHTML = topbar([['Home page', '#/'], ['Planogram']]) + `
  <div class="stores">${S.stores.map(st => {
    const f = storeFill(st);
    return `<div class="card store-card" data-store="${st.id}" tabindex="0" role="button" aria-label="Open ${esc(st.name)}">
      <div class="thumb">${floorMap(170, 118, st, { sm: 1 })}</div>
      <div class="tx"><div class="nl"><div class="nm" data-field="name" spellcheck="false">${esc(st.name)}</div><button class="edit-btn" data-edit title="Rename store" aria-label="Rename store">${icon('pencil')}</button></div>
      <div class="rg mut">${st.aisles.length} aisles${st.plan ? '' : ', sample layout'}</div>
      <div class="foot"><div class="fl"><span>${f}% planned</span>${icon('arrow-right')}</div><span class="bar"><i style="width:${Math.min(100, f)}%;background:${fillColor(f)}"></i></span></div></div>
    </div>`;
  }).join('')}
    <div class="card store-card ec-card" tabindex="0" role="button" aria-label="Open endcap">
      <div class="thumb">${endcapDrawing()}</div>
      <div class="tx"><div class="nm">${esc(ec.title)}</div>
      <div class="rg mut">Same for all ${S.stores.length} stores</div>
      <div class="foot"><div class="fl"><span data-sent></span>${icon('arrow-right')}</div></div></div>
    </div>
  </div>`;
  bindNav(node, nav);
  listArchive().then(rows => { // every time an endcap was sent, the newest last
    const sends = rows.filter(r => r.meta && r.meta.kind === 'endcap' && isSent(r)).flatMap(({ meta: m }) => [{ at: m.sentAt || m.at, to: m.sentTo }, ...(m.resent || [])]).sort((a, b) => a.at.localeCompare(b.at));
    const last = sends.pop(), n = last && last.to ? last.to.filter(x => x !== 'Head Office').length : 0, pill = $('[data-sent]', node);
    pill.textContent = last ? `Last sent${n ? ` to ${n} store${n === 1 ? '' : 's'}` : ''} · ${new Date(last.at).toLocaleDateString()}` : 'Not sent yet';
  }).catch(() => { /* the card works without it */ });
  const open = card => {
    const thumb = $('.thumb', card).getBoundingClientRect();
    nav(`#/store/${card.dataset.store}`, { kind: 'store-in', fromRect: thumb });
  };
  $$('[data-store]', node).forEach(card => {
    card.addEventListener('click', e => { if (e.target.closest('[data-edit],[contenteditable=true]')) return; open(card); });
    card.addEventListener('keydown', e => { if (e.target === card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(card); }; });
    $('[data-edit]', card).addEventListener('click', e => { e.stopPropagation(); rename(card); });
  });
  const ecCard = $('.ec-card', node);
  ecCard.addEventListener('click', () => nav('#/endcap'));
  ecCard.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); nav('#/endcap'); }; });

  function rename(card) {
    const st = S.stores.find(s => s.id === card.dataset.store);
    const nm = $('.nm', card);
    nm.contentEditable = 'true';
    nm.focus();
    document.getSelection().selectAllChildren(nm);
    const finish = keep => {
      nm.contentEditable = 'false';
      const v = nm.textContent.trim();
      if (keep && v && v !== st.name) { st.name = v.slice(0, 40); persist(); toast(`Renamed to ${st.name} ✓`); }
      nm.textContent = st.name;
    };
    nm.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); nm.blur(); } if (e.key === 'Escape') { nm.textContent = st.name; nm.blur(); } e.stopPropagation(); };
    nm.onblur = () => finish(true);
  }
  return {};
}
