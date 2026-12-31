// Store photos next to the layout editor, one set per store, to answer the open questions on the layout.
// The pictures sit locked (AES-GCM) in layouts/photos/<set>/, and the key is only in the link and in the store's
// saved record (st.photos = "<set>.<key>"), so they can't be seen from this public site or its repository.
import { esc, $, $$, dialog, toast } from './util.js';
import { icon } from './icons.js';
import { state } from './data.js';
import { unlockBytes, turnedAt } from './plan.js';

const CODE = /^([a-z0-9-]+)\.([\w-]+)$/i;
async function fetchLocked(set, file, key) {
  const r = await fetch(`layouts/photos/${set}/${file}.bin`);
  if (!r.ok) throw new Error('no such photo');
  return unlockBytes(new Uint8Array(await r.arrayBuffer()), key);
}

// One file of the set in a code "<set>.<key>".
export function photoBytes(code, file) {
  const m = CODE.exec(code || '');
  return m ? fetchLocked(m[1], file, m[2]) : Promise.reject(new Error('not a photo link'));
}

// The code of a set (sales figures, or a store's photos), without a link: it is in the set too, locked with the key of a store's photos,
// which only signed-in staff have. '' when no store has photos.
export async function ownCode(name) {
  for (const { photos } of state().stores) {
    const [set, key] = (photos || '').split('.');
    try { if (key) return new TextDecoder().decode(await photoBytes(`${name}.${key}`, `key-${set}`)); } catch (e) { /* try the next store */ }
  }
  return '';
}

// Read what is in a set: [{ note, title, ask, pics: [{ file, label }] }]. `note` is the text of the layout note it belongs to,
// and `at` ([x, y] in cm) tells apart notes with the same text. `to` = what the note points at (spotOf in js/plan.js).
// An entry without pictures only says where its note points.
export async function loadPics(code) {
  const m = CODE.exec(code || '');
  if (!m) throw new Error('not a photo link');
  const list = JSON.parse(new TextDecoder().decode(await fetchLocked(m[1], 'index', m[2])));
  if (!Array.isArray(list) || !list.length) throw new Error('no photos');
  return list;
}

// A picture (or video) of a set as an address for the page. Kept while the page is open, so drawing again doesn't load it again.
const shown = new Map();
export function picUrl(code, file, type = 'image/webp') {
  const k = `${code}/${file}`;
  if (!shown.has(k)) shown.set(k, photoBytes(code, file).then(b => URL.createObjectURL(new Blob([b], { type }))).catch(e => { shown.delete(k); throw e; }));
  return shown.get(k);
}

// The photo of a layout note, or -1. The spots in a set are those of the layout as first drawn, so they turn along with it.
export function findPic(list, n, plan = {}) {
  const far = q => { if (!q.at) return 0; const p = turnedAt(plan, q.note, q.at); return Math.hypot(p.x - n.x, p.y - n.y); };
  return list.reduce((best, q, i) => (q.note === n.text && (best < 0 || far(q) < far(list[best])) ? i : best), -1);
}

// The strip under the map. It takes its own room, so nothing on the map is covered. onShow() runs when another photo shows, to mark its note.
export function picsStrip(node, code, all, planNow, onShow) {
  const list = all.filter(q => q.pics.length);
  const [, set, key] = CODE.exec(code), urls = new Map();
  let at = -1, pic = 0, gone = false;
  const url = file => {
    if (!urls.has(file)) urls.set(file, fetchLocked(set, file, key).then(b => URL.createObjectURL(new Blob([b], { type: 'image/webp' }))));
    return urls.get(file);
  };
  async function image() {
    const q = list[at], p = q.pics[pic], img = $('img', node);
    $$('[data-p]', node).forEach(b => { b.classList.toggle('on', +b.dataset.p === pic); b.setAttribute('aria-pressed', +b.dataset.p === pic); });
    img.removeAttribute('src'); img.alt = `${q.title}: ${p.label}`;
    try { const u = await url(p.file); if (!gone && at >= 0 && list[at].pics[pic] === p) img.src = u; }
    catch (e) { urls.delete(p.file); if (!gone) toast('That photo could not be loaded', 'ac'); }
  }
  function show(i) {
    at = (i + list.length) % list.length;
    const q = list[at];
    pic = Math.max(0, q.pics.findIndex(p => p.best));
    node.hidden = false;
    node.innerHTML = `<button class="lay-pic" data-big title="Open it bigger"><img alt=""></button>
      <div class="lay-pic-side">
        <div class="lay-h"><span class="mut">Photo ${at + 1} of ${list.length}</span><button class="pill flat sm" data-close aria-label="Close photos">${icon('x')}</button></div>
        <b>${esc(q.title)}</b><div class="mut">${esc(q.ask)}</div>
        <div class="lay-pic-tabs">${q.pics.map((p, j) => `<button class="chip" data-p="${j}">${esc(p.label)}</button>`).join('')}</div>
        <div class="row lay-pic-nav"><button class="pill flat sm" data-go="-1">${icon('arrow-left')} Back</button><button class="pill flat sm" data-go="1">Next</button></div>
      </div>`;
    $$('[data-p]', node).forEach(b => b.addEventListener('click', () => { pic = +b.dataset.p; image(); }));
    $$('[data-go]', node).forEach(b => b.addEventListener('click', () => show(at + +b.dataset.go)));
    $('[data-close]', node).addEventListener('click', hide);
    $('[data-big]', node).addEventListener('click', () => {
      const src = $('img', node).src;
      if (src) dialog(`<div class="lay-h"><h2>${esc(q.title)}</h2><button class="pill flat sm" data-x aria-label="Close">${icon('x')}</button></div><img class="lay-pic-big" src="${src}" alt="${esc(q.title)}">`, (d, close) => { d.classList.add('lay-pic-dlg'); $('[data-x]', d).addEventListener('click', close); });
    });
    image(); onShow();
  }
  function hide() { at = -1; node.hidden = true; node.innerHTML = ''; onShow(); }
  return {
    show, hide,
    get open() { return at >= 0; },
    find: n => findPic(list, n, planNow()),
    entry: n => all[findPic(all, n, planNow())],
    thumb: i => { const p = list[i].pics; return url((p.find(o => o.best) || p[0]).file); },
    isFor: n => at >= 0 && findPic(list, n, planNow()) === at,
    destroy() { gone = true; urls.forEach(p => p.then(URL.revokeObjectURL, () => {})); },
  };
}
