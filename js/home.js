import { icon } from './icons.js';
import { state, PIDS, storeFill, persist } from './data.js';
import { remote, userEmail, signOut, flush } from './storage.js';
import { floorMap } from './floormap.js';
import { esc, $, $$, toast } from './util.js';
import { topbar, endcapMini, bindNav } from './ui.js';
import { nav } from './app.js';

export function homeScreen(node) {
  const S = state();
  const ec = S.endcap;
  const lastSend = ec.sends[ec.sends.length - 1];
  node.classList.add('home');
  node.innerHTML = topbar([['Planogram']], `<span class="pill">${icon('package')} Products · ${PIDS.length}</span>${remote ? `<button class="pill" data-signout title="Sign out">${esc(userEmail())} · Sign out</button>` : ''}`) + `
  <div class="hero">
    <div>
      <div class="kick">Planogram <span>${S.stores.length} stores · one endcap</span></div>
      <h1>${['Every shelf.', 'Every store.', 'One endcap'].map((l, li) => `<span class="ln">${l.split(' ').map((w, wi) => `<span class="w" style="animation-delay:${80 + li * 110 + wi * 60}ms">${w}</span>`).join(' ')}${li === 2 ? '<span class="w dot" style="animation-delay:420ms">.</span><svg class="spark" viewBox="0 0 24 24"><path fill="currentColor" d="M12 0l2.6 7.2L22 4.8l-4.4 6.4L24 14l-7.4 1.4L18 24l-6-5.6L6 24l1.4-8.6L0 14l6.4-2.8L2 4.8l7.4 2.4z"/></svg>' : ''}</span>`).join('')}</h1>
      <div class="lede">Pick a store to plan its aisles and cooler doors, or design the endcap once and send it to every store.</div>
    </div>
    <div class="badge" data-badge title="Open the endcap"><svg class="ring" viewBox="0 0 148 148"><defs><path id="bc" d="M74,74 m-60,0 a60,60 0 1,1 120,0 a60,60 0 1,1 -120,0"/></defs><text><textPath href="#bc">Spring endcap ✷ live in ${S.stores.length} stores ✷ </textPath></text></svg><div class="core">${icon('arrow-right')}</div></div>
  </div>
  <div class="marquee" aria-hidden="true"><div class="track">${[0, 1].map(() => `<span>${['Biscuits', 'Dairy cooler', 'Multideck', 'Eye level', 'Ad sheet', 'Endcap', 'Facings', 'Aisle 1 to 10'].map(t => `${t} <i>✷</i>`).join(' ')}</span>`).join('')}</div></div>
  <div class="sec-h"><div class="disp">Stores</div><div class="mono mut">Pick one to open its floor map</div></div>
  <div class="stores">${S.stores.map((st, i) => {
    const f = storeFill(st), dots = f >= 60 ? 3 : f >= 20 ? 2 : f > 0 ? 1 : 0;
    return `<div class="card store-card float" data-store="${st.id}" style="animation-delay:${520 + i * 70}ms" tabindex="0" role="button" aria-label="Open ${esc(st.name)}">
      <div class="thumb">${floorMap(170, 118, st, { sm: 1 })}</div>
      <div style="display:flex;align-items:center"><div class="nm" data-field="name" spellcheck="false">${esc(st.name)}</div><button class="edit-btn" data-edit title="Rename store" aria-label="Rename store">${icon('pencil')}</button></div>
      <div class="rg mut"><span data-field="region">${esc(st.region)}</span> · ${st.aisles.length} aisles</div>
      <div class="foot"><span class="dots" title="${f}% planned">${[0, 1, 2].map(k => `<i class="${k < dots ? 'on' : ''}"></i>`).join('')}</span><span class="tag">${icon('store')} Open ${icon('arrow-right')}</span></div>
    </div>`;
  }).join('')}</div>
  <div class="card ec-card float" tabindex="0" role="button" aria-label="Open endcap">
    <div class="glyph">EC</div><div class="prev"><div class="sign">${esc(ec.sign)}</div>${endcapMini(ec)}</div>
    <div style="flex:1;min-width:0"><div style="opacity:.6;font-size:14px">Endcap</div><div class="ttl">${esc(ec.title).replace(/(\S+)$/, '<em>$1</em>')}</div>
      <div style="opacity:.7;font-size:16px;max-width:460px">One endcap, designed once and sent to all ${S.stores.length} stores. Items come in from your ad sheet.</div>
      <div style="display:flex;gap:10px;margin-top:20px;flex-wrap:wrap"><span class="pill" style="color:var(--ink)">${icon('shopping-cart')} Open endcap ${icon('arrow-right')}</span><span class="pill" style="background:#2a2a2a;color:#fff;box-shadow:none">${lastSend ? `Last sent to ${lastSend.stores.length} stores · ${new Date(lastSend.at).toLocaleDateString()}` : 'Not sent yet'}</span></div></div>
  </div>
  <div class="home-note mut">Store names and regions are samples. Click the pencil to rename a store.</div>`;
  bindNav(node, nav);
  const so = $('[data-signout]', node);
  so && so.addEventListener('click', async () => { await flush(); await signOut(); location.reload(); });

  const open = card => {
    const thumb = $('.thumb', card).getBoundingClientRect();
    nav(`#/store/${card.dataset.store}`, { kind: 'store-in', fromRect: thumb });
  };
  $$('.store-card', node).forEach(card => {
    card.addEventListener('click', e => { if (e.target.closest('[data-edit],[contenteditable=true]')) return; open(card); });
    card.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.target.isContentEditable) open(card); });
    $('[data-edit]', card).addEventListener('click', e => { e.stopPropagation(); rename(card); });
  });
  const ecCard = $('.ec-card', node);
  $('[data-badge]', node).addEventListener('click', () => nav('#/endcap'));
  ecCard.addEventListener('click', () => nav('#/endcap'));
  ecCard.addEventListener('keydown', e => { if (e.key === 'Enter') nav('#/endcap'); });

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
