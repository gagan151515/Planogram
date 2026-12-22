// Router and screen transitions.
import { boot, persist } from './data.js';
import { remote, currentUser, signIn, signOut, isStaff, onStatus, flush } from './storage.js';
import { icon } from './icons.js';
import { $, el, animate, reduced, EASE } from './util.js';
import { homeScreen } from './home.js';
import { mapScreen } from './map.js';
import { aisleScreen, coolerScreen } from './editors.js';
import { endcapScreen } from './endcap.js';
import { historyScreen } from './history.js';
import { ideasScreen } from './ideas.js';

const app = $('#app');
let current = null;      // { node, api, route }
let pendingCtx = null;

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
    if (parts[2] === 'aisle') return { name: 'aisle', store: parts[1], aisle: +parts[3] || 1, side: parts[4] === 'B' ? 'B' : 'A' };
    if (parts[2] === 'cooler') return { name: 'cooler', store: parts[1] };
    if (parts[2] === 'multideck') return { name: 'multideck', store: parts[1] };
    return { name: 'map', store: parts[1] };
  }
  if (parts[0] === 'endcap') return { name: 'endcap' };
  if (parts[0] === 'history') return { name: 'history' };
  if (parts[0] === 'ideas') return { name: 'ideas' };
  return { name: 'home' };
}

const SCREENS = { home: homeScreen, map: mapScreen, aisle: aisleScreen, multideck: aisleScreen, cooler: aisleScreen, endcap: endcapScreen, history: historyScreen, ideas: ideasScreen };

// The pages visited in this tab, so Back returns to the page you came from.
const trail = (() => { try { return JSON.parse(sessionStorage.getItem('planogram.trail') || '[]'); } catch (e) { return []; } })();
function track() {
  const h = location.hash || '#/';
  if (trail[trail.length - 2] === h) trail.pop();
  else if (trail[trail.length - 1] !== h) trail.push(h);
  if (trail.length > 50) trail.splice(0, trail.length - 50);
  try { sessionStorage.setItem('planogram.trail', JSON.stringify(trail)); } catch (e) { /* private mode */ }
}
addEventListener('app-back', e => {
  const prevHash = trail[trail.length - 2];
  if (prevHash) nav(prevHash); else nav(e.detail || '#/');
});

function render() {
  track();
  const ctx = pendingCtx || {};
  pendingCtx = null;
  const route = parse();
  // leaving without the guard (browser back): let the screen auto-save
  if (current && current.api.leave) current.api.leave();
  const prev = current;
  const node = document.createElement('div');
  node.className = 'screen';
  const api = SCREENS[route.name](node, route, ctx) || {};
  if (!api.ok && api.redirect) { location.replace('#/'); return; }
  app.appendChild(node);
  current = { node, api, route };
  transition(prev, current, ctx);
}

// Transitions: zoom from a home card into a map, zoom from a map into an aisle, and back.
// Demo: "draw" page transition. A thick barn-red brush stroke loops across the screen and covers it,
// the page changes underneath, then the stroke pulls away from its start and shows the new page.
const DRAW = 'M-300 120 C 300 -260 1200 -120 1180 300 C 1160 640 760 780 520 640 C 260 490 420 160 780 220 C 1180 290 1560 520 1240 860 C 1000 1100 300 1040 -260 1000';
async function drawTransition(prev, next) {
  const ov = document.createElement('div');
  ov.className = 'draw-tr';
  ov.innerHTML = `<svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice"><path d="${DRAW}" pathLength="1"/></svg>`;
  document.body.appendChild(ov);
  const path = ov.querySelector('path');
  next.node.style.visibility = 'hidden';
  prev.node.style.pointerEvents = 'none';
  await path.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 560, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'forwards' }).finished;
  prev.node.remove();
  next.node.style.visibility = '';
  await wait(60);
  await path.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -1 }], { duration: 620, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'forwards' }).finished;
  ov.remove();
  next.api.entered && next.api.entered();
}
async function transition(prev, next, ctx) {
  const done = () => { if (prev) prev.node.remove(); };
  if (!prev || reduced()) { done(); next.api.entered && next.api.entered(); return; }
  return drawTransition(prev, next);
  prev.node.style.pointerEvents = 'none';
  const T = 520; // fast zooms: snappy but still smooth
  if (ctx.kind === 'store-in' && ctx.fromRect) {
    // home card thumbnail grows into the floor map
    const card = next.node.querySelector('.map-card');
    const r = card.getBoundingClientRect(), f = ctx.fromRect;
    animate(prev.node, [{ opacity: 1 }, { opacity: 0 }], 260);
    animate(card, [
      { transform: `translate(${f.left - r.left}px,${f.top - r.top}px) scale(${f.width / r.width},${f.height / r.height})`, borderRadius: '40px' },
      { transform: 'none', borderRadius: '20px' }], T);
    next.node.querySelectorAll('.side-panel,.top').forEach(n => animate(n, [{ opacity: 0, transform: 'translateX(30px)' }, { opacity: 1, transform: 'none' }], 380, { delay: 180 }));
    await wait(T);
  } else if (ctx.kind === 'store-out' && ctx.toRect) {
    const card = prev.node.querySelector('.map-card');
    const r = card.getBoundingClientRect();
    const t = typeof ctx.toRect === 'function' ? ctx.toRect(next.node) : ctx.toRect;
    animate(next.node, [{ opacity: 0 }, { opacity: 1 }], 380, { delay: 120 });
    prev.node.querySelectorAll('.side-panel,.top').forEach(n => animate(n, [{ opacity: 1 }, { opacity: 0 }], 180));
    if (t) await animate(card, [{ transform: 'none' }, { transform: `translate(${t.left - r.left}px,${t.top - r.top}px) scale(${t.width / r.width},${t.height / r.height})`, opacity: .4 }], T);
    else await animate(prev.node, [{ opacity: 1 }, { opacity: 0 }], 250);
  } else if (ctx.kind === 'zoom-in' && ctx.focus) {
    // map zooms into the chosen aisle side while the shelves fade in
    const card = prev.node.querySelector('.map-card');
    const r = card.getBoundingClientRect(), f = ctx.focus;
    const ox = f.left + f.width / 2 - r.left, oy = f.top + f.height / 2 - r.top;
    card.style.transformOrigin = `${ox}px ${oy}px`;
    animate(prev.node.querySelector('.side-panel') || prev.node, [{ opacity: 1 }, { opacity: 0 }], 180);
    animate(card, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(2.4)', opacity: 0 }], T);
    const main = next.node.querySelectorAll('.ed-card,.cool-card,.cool-side,.tray');
    main.forEach((n, i) => animate(n, [{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], 420, { delay: 110 + i * 30 }));
    await wait(T);
  } else if (ctx.kind === 'zoom-out') {
    const card = next.node.querySelector('.map-card');
    const focus = ctx.focusFn && ctx.focusFn(next.node);
    animate(prev.node, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.94)' }], 240);
    if (card && focus) {
      const r = card.getBoundingClientRect();
      card.style.transformOrigin = `${focus.left + focus.width / 2 - r.left}px ${focus.top + focus.height / 2 - r.top}px`;
      animate(card, [{ transform: 'scale(2.4)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], T);
      const sp = next.node.querySelector('.side-panel');
      sp && animate(sp, [{ opacity: 0 }, { opacity: 1 }], 280, { delay: 200 });
      await wait(T);
    } else { await animate(next.node, [{ opacity: 0 }, { opacity: 1 }], 300); }
  } else {
    animate(prev.node, [{ opacity: 1 }, { opacity: 0 }], 200);
    await animate(next.node, [{ opacity: 0, transform: 'scale(.98)' }, { opacity: 1, transform: 'none' }], 320);
  }
  done();
  next.api.entered && next.api.entered();
}
const wait = ms => new Promise(r => setTimeout(r, ms));

addEventListener('hashchange', render);
addEventListener('beforeunload', e => { if (current && current.api.dirty && current.api.dirty()) { e.preventDefault(); e.returnValue = ''; } });

// Sign-in screen (shared mode only). Resolves once a staff member is signed in.
async function signInGate(msg) {
  if (!remote) return;
  if (await currentUser() && await staffOrSignOut(msg)) return;
  msg.remove();
  const box = el(`<div class="ov" style="background:none;animation:none"><form class="dlg card" style="width:400px" autocomplete="on">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px">${icon('store')}<h2>Planogram</h2></div>
    <div class="mut" style="margin-bottom:16px">Sign in with the email and password you were given.</div>
    <label><div class="mut" style="font-size:13px">Email</div><input class="field" id="si-email" type="email" autocomplete="username" required style="margin:4px 0 12px"></label>
    <label><div class="mut" style="font-size:13px">Password</div><input class="field" id="si-pw" type="password" autocomplete="current-password" required style="margin-top:4px"></label>
    <div class="si-err" style="color:var(--red);font-size:14px;margin-top:10px;min-height:20px"></div>
    <button class="pill ac" type="submit" style="width:100%;justify-content:center;margin-top:6px">Sign in</button>
  </form></div>`);
  document.body.appendChild(box);
  $('#si-email', box).focus();
  await new Promise(resolve => {
    $('form', box).addEventListener('submit', async e => {
      e.preventDefault();
      const err = $('.si-err', box), btn = $('button', box);
      err.textContent = ''; btn.disabled = true; btn.textContent = 'Signing in…';
      try {
        await signIn($('#si-email', box).value, $('#si-pw', box).value);
        if (await staffOrSignOut(null)) { box.remove(); resolve(); return; }
        err.textContent = 'This email is not on the staff list yet. Ask the owner to add it.';
      } catch (x) { err.textContent = /invalid/i.test(x.message) ? 'Wrong email or password.' : 'Could not sign in: ' + x.message; }
      btn.disabled = false; btn.textContent = 'Sign in';
    });
  });
  document.body.appendChild(el('<div class="loading">Loading layouts…</div>'));
}
async function staffOrSignOut(msg) {
  if (await isStaff()) return true;
  await signOut();
  return false;
}

// Small save-status pill (shared mode).
function syncPill() {
  if (!remote) return;
  const p = el(`<button class="pill sync-pill" title="Saving to the shared database"></button>`);
  document.body.appendChild(p);
  const txt = { loading: 'Loading…', saving: 'Saving…', saved: 'All changes saved', error: 'Not saved, click to retry', idle: '' };
  onStatus(s => { p.textContent = txt[s] || ''; p.dataset.s = s; p.style.display = s === 'idle' ? 'none' : ''; });
  p.addEventListener('click', () => { if (p.dataset.s === 'error') { persist(); flush(); } });
  addEventListener('beforeunload', e => { if (p.dataset.s === 'saving' || p.dataset.s === 'error') { flush(); e.preventDefault(); e.returnValue = ''; } });
}

(async () => {
  let msg = $('.loading');
  try {
    await signInGate(msg);
    msg = $('.loading');
    await boot(t => msg && (msg.textContent = t));
    msg && msg.remove();
    syncPill();
    render();
  } catch (e) {
    console.error(e);
    msg = $('.loading') || document.body.appendChild(el('<div class="loading"></div>'));
    msg.textContent = (remote ? 'Could not load the shared layouts: ' : 'Could not load the product data. Open the app through a web server (see README). ') + e.message;
  }
})();
export { EASE };
