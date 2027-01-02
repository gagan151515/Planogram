import { icon } from './icons.js';
import { esc, $$, dialog } from './util.js';
import { remote, userEmail } from './storage.js';
import { P, itemW, itemH } from './data.js';
import { photoOf } from './photos.js';

// crumbs: [[label, hash], ..., [label]]  (last is current)
export function topbar(crumbs, actions = '') {
  const c = crumbs.map(([l, h], i) => i === crumbs.length - 1 ? `<em>${esc(l)}</em>` : `<a href="${h}" data-nav="${h}">${esc(l)}</a><span class="sep">/</span>`).join(' ');
  // Back: one page up (js/app.js)
  const back = crumbs.length > 1 ? `<button class="backbtn" data-back="${crumbs[crumbs.length - 2][1] || '#/'}" title="Back to the previous page" aria-label="Back">${icon('arrow-left')} Back</button>` : '';
  const out = remote && userEmail() ? `<button class="pill so" data-signout title="Sign out ${esc(userEmail())}" aria-label="Sign out">${icon('log-out')}</button>` : '';
  return `<div class="top"><div class="topl">${back}${crumbs.length ? `<div class="crumb"><a class="logo" href="#/" data-nav="#/" aria-label="Home"><img src="img/lfm-logo.png" alt="Langley Farm Market"></a>${c}</div>` : ''}</div><div class="actions">${actions}${out}</div></div>`;
}

// Small read-only endcap picture (home card).
export function endcapMini(ec, W = 280, H = 210) {
  const byKey = Object.fromEntries(ec.items.map(i => [i.key, i]));
  const n = ec.shelves.length, sh = (H - (n + 1) * 4) / n;
  return `<div class="bay" style="width:100%;height:${H}px">` + ec.shelves.map((row, ri) => {
    const its = row.map(k => byKey[k]).filter(Boolean);
    const inner = its.map(it => {
      const p = P[it.id], w = itemW(it) / ec.w * 100, src = (p && p.src) || photoOf(it);
      const h = Math.min(100, Math.max(30, itemH(it) / 30 * 100));
      const one = src ? `<img src="${src}" alt="" style="width:${100 / it.f}%;height:${h}%;object-fit:contain;object-position:bottom">` : `<span style="display:block;width:${100 / it.f - 4}%;margin:0 2%;height:${h}%;background:${esc(p ? p.color : it.kind === 'sign' ? '#8A2A2A' : '#e2d9cb')}"></span>`;
      return `<div style="display:flex;align-items:flex-end;height:100%;flex:none;width:${w * it.f}%">${one.repeat(it.f)}</div>`;
    }).join('');
    return `<div class="shf${ec.eye.includes(ri) ? ' eye' : ''}" style="height:${sh}px;gap:2px"><div class="row" style="gap:2px;width:100%">${inner}</div></div>`;
  }).join('') + '</div>';
}

export function bindNav(node, nav) {
  node.querySelectorAll('[data-nav]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); nav(a.dataset.nav, { kind: a.dataset.kind || '' }); }));
  node.querySelectorAll('[data-signout]').forEach(b => b.addEventListener('click', () => dispatchEvent(new Event('app-signout'))));
  node.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => dispatchEvent(new CustomEvent('app-back', { detail: b.dataset.back }))));
}

// Leaving with changes that are not saved. save may return false (or a promise of it) when it did not work: then the person stays.
export function askSave(label, save, discard, go) {
  dialog(`<h2>Save changes to ${esc(label)}?</h2><div class="mut" style="margin-top:6px">You have changes that are not saved yet.</div>
    <div class="foot"><span></span><span class="row"><button class="pill flat" data-x="discard">Discard</button><button class="pill flat" data-x="cancel">Keep editing</button><button class="pill ac" data-x="save">${icon('save')} Save</button></span></div>`, (d, close) => {
    $$('[data-x]', d).forEach(b => b.addEventListener('click', async () => {
      close();
      if (b.dataset.x === 'save' && await save() !== false) go();
      if (b.dataset.x === 'discard') { discard(); go(); }
    }));
  });
}
