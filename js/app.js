// Router and screen transitions.
import { boot, persist, findStore, state } from './data.js';
import { remote, userEmail, currentUser, signIn, signOut, isStaff, onStatus, flush, clashes, keepMine, dropMine, isStale, unsaved } from './storage.js';
import { icon } from './icons.js';
import { $, $$, el, esc, dialog, toast, animate, reduced, MOVE } from './util.js';
import { homeScreen, plansScreen, leaveSite } from './home.js';
import { mapScreen } from './map.js';
import { aisleScreen, endScreen } from './editors.js';
import { endcapScreen } from './endcap.js';
import { historyScreen } from './history.js';
import { olderScreen } from './older.js';
import { ideasScreen, dueCount } from './ideas.js';
import { itemsScreen } from './items.js';
import { fixScreen } from './fixlist.js';
import { adviceScreen } from './advice.js';
import { topScreen } from './topsell.js';
import { layoutScreen } from './layout.js';
import { salesScreen } from './bysales.js';
import { copyScreen } from './copyplan.js';
import { pricesScreen } from './prices.js';
import { reportsScreen } from './reports.js';
import { addRail, markRail } from './rail.js';
import { silk } from './silk.js';
import { usersScreen } from './users.js';
import { denied, deniedScreen, lookOnly } from './look.js';
import { can, canSave } from './access.js';

const app = $('#app');
let current = null;      // { node, api, route }
let pendingCtx = null;
let at = '';             // the address of the page on screen

export function nav(hash, ctx = {}) {
  if (current && current.api.guard && !ctx.force) {
    const ok = current.api.guard(() => nav(hash, { ...ctx, force: true }));
    if (ok === false) return;
  }
  pendingCtx = ctx;
  if (location.hash === hash) render();
  else location.hash = hash;
}

function parse() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'store' && parts[1]) {
    if (parts[2] === 'aisle') return { name: 'aisle', store: parts[1], aisle: +parts[3] || 1, side: parts[4] === 'B' ? 'B' : 'A', part: parts[5] || '' };
    if (parts[2] === 'end') return { name: 'end', store: parts[1], end: parts[3] || '' };
    if (parts[2] === 'island') return { name: 'island', store: parts[1], id: parts[3] || '', side: 'BCD'.includes(parts[4] || '-') ? parts[4] : 'A', part: parts[5] || '' };
    if (parts[2] === 'cooler') return { name: 'cooler', store: parts[1], no: +parts[3] || 0 };
    if (parts[2] === 'multideck') return { name: 'multideck', store: parts[1], no: +parts[3] || 0 };
    if (parts[2] === 'sales') return { name: 'sales', store: parts[1], scope: parts[3] || 'cooler', from: parts.slice(4).join('/') }; // from: the shelves it was opened from
    if (parts[2] === 'copy') return { name: 'copy', store: parts[1], scope: parts[3] || '', from: parts.slice(4).join('/') };
    if (parts[2] === 'layout') {
      // #/store/s3/layout/open/<layout>: a layout sent as a link. Shorten the address, so a reload does not open it again.
      // .../layout/photos/<set>.<key> adds a set of store photos and leaves the layout alone.
      const open = parts[3] === 'open' ? parts[4] : null, photos = parts[3] === 'photos' ? parts[4] : null;
      if (parts[3]) history.replaceState(null, '', `#/store/${encodeURIComponent(parts[1])}/layout`);
      return { name: 'layout', store: parts[1], open, photos };
    }
    if (parts[2] === 'older') return { name: 'older', store: parts[1] };
    return { name: 'map', store: parts[1] };
  }
  // #/photos/s3:<set>.<key>,s4:…  adds the store photos of several stores at once
  if (parts[0] === 'photos') { history.replaceState(null, '', '#/'); return { name: 'home', photos: parts[1] || '' }; }
  if (parts[0] === 'endcap') return { name: 'endcap' };
  if (parts[0] === 'prices') return { name: 'prices' };
  if (parts[0] === 'history') return { name: 'history' };
  if (parts[0] === 'items') return { name: ['fix', 'advice', 'top'].includes(parts[1]) ? parts[1] : 'items' };
  // #/ideas/pics/<set>.<key>  puts locked pictures under an idea
  if (parts[0] === 'ideas') { if (parts[1]) history.replaceState(null, '', '#/ideas'); return { name: 'ideas', pics: parts[1] === 'pics' ? parts[2] : null }; }
  if (parts[0] === 'reports') return { name: 'reports' };
  if (parts[0] === 'plans') return { name: 'plans' };
  if (parts[0] === 'users') return { name: 'users' };
  return { name: 'home' };
}

const SCREENS = { home: homeScreen, plans: plansScreen, map: mapScreen, older: olderScreen, end: endScreen, layout: layoutScreen, aisle: aisleScreen, multideck: aisleScreen, cooler: aisleScreen, island: aisleScreen, sales: salesScreen, copy: copyScreen, endcap: endcapScreen, history: historyScreen, prices: pricesScreen, ideas: ideasScreen, items: itemsScreen, fix: fixScreen, advice: adviceScreen, top: topScreen, reports: reportsScreen, users: usersScreen };

// Back goes one page up, as the path at the top shows it: not to the side, door or aisle that was open before. Only
// Products or the promo endcap, opened from inside a store, go back to that spot in the store (kept for a reload).
const FROM = 'planogram.from', inStore = h => h.startsWith('#/store/');
function track(was) {
  if (inStore(location.hash) || !was || was === location.hash) return;
  try { if (inStore(was)) sessionStorage.setItem(FROM, was); else if (was === '#/' || was === '#/plans') sessionStorage.removeItem(FROM); } catch (e) { /* private mode */ }
}
addEventListener('app-back', e => {
  let from = '';
  try { from = sessionStorage.getItem(FROM) || ''; } catch (x) { /* private mode */ }
  nav(e.detail === '#/' && !inStore(location.hash) && location.hash !== '#/plans' && from ? from : e.detail);
});

function render() {
  const route = parse();
  const was = current ? at || '#/' : '';
  at = location.hash;
  track(was);
  const no = denied(route), ctx = (!no && pendingCtx) || {};
  pendingCtx = null;
  // leaving without the guard (browser back): let the screen auto-save
  if (current && current.api.leave) current.api.leave();
  const prev = current;
  const node = document.createElement('div');
  node.className = 'screen';
  const api = (no ? deniedScreen(no) : SCREENS[route.name])(node, route, ctx) || {};
  if (!api.ok && api.redirect) { location.replace('#/plans'); return; }
  if (!no) lookOnly(node, route);
  app.appendChild(node);
  // the browser tab and a screen reader say which page this is, and the keyboard goes on from the top of the new page
  const here = $('.crumb em', node), names = [...$$('.crumb a[data-nav^="#/store/"]', node), ...(here ? [here] : [])].map(x => x.textContent);
  document.title = [...new Set([...names.reverse(), 'Planogram'])].join(' · ');
  if (here && !$('h1', node)) { here.setAttribute('role', 'heading'); here.setAttribute('aria-level', 1); }
  if (prev && !node.contains(document.activeElement)) { node.tabIndex = -1; node.focus({ preventScroll: true }); }
  current = { node, api, route };
  markRail(route.name, can('ideas') ? dueCount() : 0);
  transition(prev, current, ctx);
}

// Transitions: zoom from a home card into a map, zoom from a map into an aisle, and back.
async function transition(prev, next, ctx) {
  const done = () => { if (prev) prev.node.remove(); };
  if (!prev || reduced() || ctx.kind === 'stay') { done(); next.api.entered && next.api.entered(); return; }
  prev.node.style.pointerEvents = 'none';
  prev.node.classList.add('leaving');
  const T = 340, zoom = { easing: MOVE }; // fast zooms: snappy but still smooth
  if (ctx.kind === 'store-in' && ctx.fromRect) {
    // home card thumbnail grows into the floor map
    const card = next.node.querySelector('.map-card');
    const r = card.getBoundingClientRect(), f = ctx.fromRect;
    animate(prev.node, [{ opacity: 1 }, { opacity: 0 }], 200);
    const grow = animate(card, [
      { transform: `translate(${f.left - r.left}px,${f.top - r.top}px) scale(${f.width / r.width},${f.height / r.height})`, borderRadius: '40px' },
      { transform: 'none', borderRadius: '20px' }], T, zoom);
    next.node.querySelectorAll('.side-panel,.top').forEach(n => animate(n, [{ opacity: 0, transform: 'translateX(16px)' }, { opacity: 1, transform: 'none' }], 220, { delay: 80 }));
    await grow;
  } else if (ctx.kind === 'store-out' && ctx.toRect) {
    const card = prev.node.querySelector('.map-card');
    const r = card.getBoundingClientRect();
    const t = typeof ctx.toRect === 'function' ? ctx.toRect(next.node) : ctx.toRect;
    animate(next.node, [{ opacity: 0 }, { opacity: 1 }], 240, { delay: 40 });
    prev.node.querySelectorAll('.side-panel,.top').forEach(n => animate(n, [{ opacity: 1 }, { opacity: 0 }], 180));
    if (t) await animate(card, [{ transform: 'none' }, { transform: `translate(${t.left - r.left}px,${t.top - r.top}px) scale(${t.width / r.width},${t.height / r.height})`, opacity: 0 }], T, zoom);
    else await animate(prev.node, [{ opacity: 1 }, { opacity: 0 }], 250);
  } else if (ctx.kind === 'zoom-in' && ctx.focus) {
    // map zooms into the chosen aisle side while the shelves fade in
    const card = prev.node.querySelector('.map-card');
    const r = card.getBoundingClientRect(), f = ctx.focus;
    const ox = f.left + f.width / 2 - r.left, oy = f.top + f.height / 2 - r.top;
    card.style.transformOrigin = `${ox}px ${oy}px`;
    animate(prev.node.querySelector('.side-panel') || prev.node, [{ opacity: 1 }, { opacity: 0 }], 180);
    const grow = animate(card, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(2.4)', opacity: 0 }], T, zoom);
    const main = next.node.querySelectorAll('.ed-card,.cool-card,.cool-side,.tray');
    main.forEach((n, i) => animate(n, [{ opacity: 0 }, { opacity: 1 }], 240, { delay: 40 + i * 30 }));
    await grow;
  } else if (ctx.kind === 'zoom-out') {
    const card = next.node.querySelector('.map-card');
    const focus = ctx.focusFn && ctx.focusFn(next.node);
    animate(prev.node, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.94)' }], 240);
    if (card && focus) {
      const r = card.getBoundingClientRect();
      card.style.transformOrigin = `${focus.left + focus.width / 2 - r.left}px ${focus.top + focus.height / 2 - r.top}px`;
      const back = animate(card, [{ transform: 'scale(2.4)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], T, zoom);
      const sp = next.node.querySelector('.side-panel');
      sp && animate(sp, [{ opacity: 0 }, { opacity: 1 }], 280, { delay: 200 });
      await back;
    } else { await animate(next.node, [{ opacity: 0 }, { opacity: 1 }], 300); }
  } else {
    next.node.classList.add('over');
    await animate(next.node, [{ opacity: 0 }, { opacity: 1 }], 160); // over the old screen: one see-through layer, not two
  }
  next.node.classList.remove('over');
  done();
  next.api.entered && next.api.entered();
}

addEventListener('hashchange', () => {
  // The browser's own Back button skips nav(): stay on the page and ask about unsaved changes first.
  if (!pendingCtx && current && current.api.dirty && current.api.dirty()) {
    const to = location.hash;
    history.pushState(null, '', at);
    if (!$('.ov')) nav(to);
    return;
  }
  render();
});
addEventListener('beforeunload', e => { if (current && current.api.dirty && current.api.dirty()) { e.preventDefault(); e.returnValue = ''; } });

// Sign-in screen (shared mode only). Resolves once a staff member is signed in.
async function signInGate(msg) {
  if (!remote) return;
  if (await currentUser() && await staffOrSignOut(msg)) return;
  msg.remove();
  const box = el(`<div class="si"><canvas aria-hidden="true"></canvas><form autocomplete="on" aria-label="Sign in">
    <img src="img/lfm-logo.png" width="84" height="69" alt="Langley Farm Market">
    <div class="si-f"><input id="si-email" type="email" autocomplete="username" required placeholder=" "><label for="si-email">Email</label></div>
    <div class="si-f"><input id="si-pw" type="password" autocomplete="current-password" required placeholder=" "><label for="si-pw">Password</label><button type="button" class="si-eye" aria-label="Show password" aria-pressed="false">${icon('eye')}${icon('eye-off')}</button></div>
    <div class="si-err" role="alert"></div>
    <button class="si-go" type="submit"><span>Sign in</span>${icon('arrow-right')}</button>
    <p>No password yet? Ask the owner to add you.</p>
  </form></div>`);
  document.body.appendChild(box);
  silk($('canvas', box));
  $('.si-eye', box).addEventListener('click', e => {
    const show = $('#si-pw', box).type === 'password';
    $('#si-pw', box).type = show ? 'text' : 'password';
    e.currentTarget.setAttribute('aria-pressed', show);
  });
  $('#si-email', box).focus();
  await new Promise(resolve => {
    $('form', box).addEventListener('submit', async e => {
      e.preventDefault();
      const err = $('.si-err', box), btn = $('.si-go', box), word = $('span', btn);
      err.textContent = ''; btn.disabled = true; word.textContent = 'Signing in…';
      try {
        await signIn($('#si-email', box).value, $('#si-pw', box).value);
        if (await staffOrSignOut(null)) { box.remove(); resolve(); return; }
        err.textContent = 'This email is not on the staff list yet. Ask the owner to add it.';
      } catch (x) { err.textContent = /invalid/i.test(x.message) ? 'Wrong email or password.' : 'Could not sign in. Check your internet and try again. ' + x.message; }
      btn.disabled = false; word.textContent = 'Sign in';
    });
  });
  document.body.appendChild(el('<div class="loading">Loading layouts…</div>'));
}
async function staffOrSignOut(msg) {
  if (await isStaff()) return true;
  await signOut();
  return false;
}

// The save status, at the foot of the icon strip: the top bar is full on some pages (shared mode).
function syncPill() {
  if (!remote || !canSave('settings')) return; // nothing this person can save here
  const p = el(`<button class="sync-pill"><span role="status"></span></button>`);
  document.body.appendChild(p);
  const txt = { loading: ['Loading…'], saving: ['Saving…'], saved: ['Saved', 'All changes saved'], error: ['Not saved. Retry', 'Not saved, click to retry'], clash: ['Not saved. Choose', 'Not saved, click to choose'], idle: [''] };
  let was = '';
  onStatus(s => { const [short, long = short] = txt[s] || ['']; $('span', p).textContent = short; p.title = long; p.dataset.s = s; p.style.display = s === 'idle' ? 'none' : ''; if (s === 'clash') askClash(); if (s === 'error' && was !== s && was !== 'loading') toast('Not saved yet. Keep this page open, it tries again by itself. Check your internet.', 'ac'); if (s !== 'saving') was = s; });
  p.addEventListener('click', () => { if (p.dataset.s === 'error') { persist(); flush(); } if (p.dataset.s === 'clash') askClash(); });
  addEventListener('beforeunload', e => { if (['saving', 'error', 'clash'].includes(p.dataset.s)) { flush(); e.preventDefault(); e.returnValue = ''; } });
}

// Someone else saved the same store or endcap after this tab read it. Nothing is overwritten until the person picks.
function askClash() {
  if ($('[data-clash]')) return;
  const names = clashes().map(id => id.startsWith('store:') ? findStore(id.slice(6)).name : { endcap: 'The promo endcap', ideas: 'Future ideas' }[id] || 'The shared settings').join(', ');
  dialog(`<h2 data-clash>Someone else changed this too</h2><div class="mut" style="margin-top:6px"><b>${esc(names)}</b> was changed in another tab or by someone else after you opened this page. Your last change is not saved yet.</div>
    <div class="foot"><span></span><span class="row"><button class="pill flat" data-mine>Keep mine and replace theirs</button><button class="pill ac" data-new>Load the newest, drop my change</button></span></div>`, (d, close) => {
    $('[data-mine]', d).addEventListener('click', () => { close(); keepMine(); });
    $('[data-new]', d).addEventListener('click', () => { close(); dropMine(); location.reload(); });
  });
}
// Back on a tab that was left open: load what others saved meanwhile, unless something is being edited here.
const editing = () => $('.ov') || (current && current.api.dirty && current.api.dirty()) || document.activeElement.matches('input,textarea,[contenteditable=true]');
// Also load a newer version of the website itself. Every publish gives index.html a new date.
const published = () => fetch('index.html', { method: 'HEAD', cache: 'no-store' }).then(r => r.ok ? r.headers.get('last-modified') : null, () => null);
const opened = published();
const isOld = async () => { const [was, now] = await Promise.all([opened, published()]); return !!was && !!now && was !== now && !unsaved(); };
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible' && current && !editing() && (await isStale() || await isOld()) && !editing()) location.reload();
});
if (navigator.serviceWorker) navigator.serviceWorker.register('sw.js').catch(() => {}); // sw.js: a refresh always gets the newest files

(async () => {
  let msg = $('.loading');
  try {
    await signInGate(msg);
    msg = $('.loading');
    await boot(t => msg && (msg.textContent = t));
    msg && msg.remove();
    syncPill();
    const signOut = () => { if (!current.api.guard || current.api.guard(leaveSite) !== false) leaveSite(); }; // an open page asks about its changes first
    addRail(nav, { email: remote ? userEmail() : '', signOut });
    addEventListener('app-signout', signOut); // the icon at the top right (js/ui.js)
    render();
  } catch (e) {
    console.error(e);
    msg = $('.loading') || document.body.appendChild(el('<div class="loading"></div>'));
    msg.textContent = (remote ? 'Could not load the shared layouts. Check your internet, then reload the page. ' : 'Could not load the product data. Open the app through a web server (see README). ') + e.message;
  }
})();
