import { icon } from './icons.js';
import { state, storeFill, fillColor, persist, findStore } from './data.js';
import { remote, userEmail, signOut, flush, unsaved, countItems, listArchive } from './storage.js';
import { floorMap } from './floormap.js';
import { esc, $, $$, toast, dialog } from './util.js';
import { loadPics } from './sitepics.js';
import { topbar, endcapMini, bindNav } from './ui.js';
import { nav } from './app.js';
import { isSent } from './history.js';
import { dueCount } from './ideas.js';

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
  const S = state();
  const ec = S.endcap;
  node.classList.add('home');
  node.innerHTML = topbar([['Planogram']], `<button class="pill" data-refresh title="Refresh: get the newest version of the website" aria-label="Refresh the website">${icon('refresh-cw')}</button><a class="pill" href="#/ideas" data-nav="#/ideas" title="Things we agreed to bring in later">${icon('flask-conical')} Future ideas${dueCount() ? `<span class="badge">${dueCount()} due</span>` : ''}</a><a class="pill" href="#/items" data-nav="#/items" title="Every item by PLU, and which stores carry it">${icon('package')} <span>Products<span data-count></span></span></a>${remote ? `<button class="pill" data-signout title="Sign out">${esc(userEmail())} · Sign out</button>` : ''}`) + `
  <div class="home-head"><h1>Pick a store</h1><div class="sub mut">Or open the endcap you send to all ${S.stores.length} of them.</div></div>
  <div class="stores">${S.stores.map(st => {
    const f = storeFill(st);
    return `<div class="card store-card" data-store="${st.id}" tabindex="0" role="button" aria-label="Open ${esc(st.name)}">
      <div class="thumb">${floorMap(170, 118, st, { sm: 1 })}</div>
      <div class="tx"><div class="nl"><div class="nm" data-field="name" spellcheck="false">${esc(st.name)}</div><button class="edit-btn" data-edit title="Rename store" aria-label="Rename store">${icon('pencil')}</button></div>
      <div class="rg mut">${st.aisles.length} aisles${st.plan ? '' : ', sample layout'}</div>
      <div class="foot"><div class="fl"><span>${f}% planned</span>${icon('arrow-right')}</div><span class="bar"><i style="width:${Math.min(100, f)}%;background:${fillColor(f)}"></i></span></div></div>
    </div>`;
  }).join('')}</div>
  <div class="card ec-card" tabindex="0" role="button" aria-label="Open endcap">
    <div class="tx"><div class="ttl">${esc(ec.title)}</div>
      <div class="say">Two endcaps side by side, designed together and sent to all ${S.stores.length} stores. Items come in from your ad sheet.</div>
      <div style="display:flex;gap:10px;margin-top:20px;flex-wrap:wrap"><span class="pill" style="color:var(--ink)">${icon('shopping-cart')} Open endcap ${icon('arrow-right')}</span><span class="pill" data-sent style="display:none;background:var(--acc-deep);color:#f3efe6;box-shadow:none"></span></div></div>
    <div class="prev two"><div><div class="sign">${esc(ec.sign)}</div>${endcapMini(ec, 130, 196)}</div><div><div class="sign">${esc(ec.sign2 || '')}</div>${endcapMini({ ...ec, shelves: ec.shelves2 || [] }, 130, 196)}</div></div>
  </div>`;
  bindNav(node, nav);
  countItems().then(n => { if (n) $('[data-count]', node).textContent = ` · ${n.toLocaleString()}`; }).catch(() => { /* the button works without its count */ });
  listArchive().then(rows => { // every time an endcap was sent, the newest last
    const sends = rows.filter(r => r.meta && r.meta.kind === 'endcap' && isSent(r)).flatMap(({ meta: m }) => [{ at: m.sentAt || m.at, to: m.sentTo }, ...(m.resent || [])]).sort((a, b) => a.at.localeCompare(b.at));
    const last = sends.pop(), n = last && last.to ? last.to.filter(x => x !== 'Head Office').length : 0, pill = $('[data-sent]', node);
    pill.textContent = last ? `Last sent${n ? ` to ${n} store${n === 1 ? '' : 's'}` : ''} · ${new Date(last.at).toLocaleDateString()}` : 'Not sent yet'; pill.style.display = '';
  }).catch(() => { /* the card works without it */ });
  if (route.photos) addPhotos(route.photos);
  const so = $('[data-signout]', node);
  so && so.addEventListener('click', async () => { await flush(); await signOut(); location.reload(); });

  $('[data-refresh]', node).addEventListener('click', e => refresh(e.currentTarget));

  const open = card => {
    const thumb = $('.thumb', card).getBoundingClientRect();
    nav(`#/store/${card.dataset.store}`, { kind: 'store-in', fromRect: thumb });
  };
  $$('.store-card', node).forEach(card => {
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
