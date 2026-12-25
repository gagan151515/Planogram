// Store photos of every fixture on a layout, shown in the side panel of the layout editor when the fixture is selected.
// They come with the store's photo set (js/sitepics.js): layouts/photos/<set>/items.bin says which photos show which fixture,
// { items: { f1: { kind, pics: [{ p, cap, at, far }] } }, src: { <p>: where it came from } }. Each photo is i<p>.bin, small t<p>.bin.
//   at = the spot in the photo to ring, [x, y] from 0 to 1. far = the fixture is only seen from a distance.
// item.pics on the layout = photos picked by hand; without it, the ones of the set are used.
import { esc, $, $$, el, dialog, toast } from './util.js';
import { icon } from './icons.js';
import { photoBytes } from './sitepics.js';

export async function loadItemPics(code, plan) {
  const data = JSON.parse(new TextDecoder().decode(await photoBytes(code, 'items')));
  // The set belongs to one drawing of the store. On a very different layout the ids would point at the wrong things.
  const ids = plan.items.filter(i => data.items[i.id]), same = ids.filter(i => data.items[i.id].kind === i.kind);
  if (same.length < ids.length * .6 || same.length < 5) data.items = {};
  const urls = new Map();
  let gone = false;
  const url = name => {
    if (!urls.has(name)) urls.set(name, photoBytes(code, name).then(b => URL.createObjectURL(new Blob([b], { type: 'image/webp' }))).catch(e => { urls.delete(name); throw e; }));
    return urls.get(name);
  };
  const own = it => { const e = data.items[it.id]; return e && e.kind === it.kind ? e.pics : []; };
  const of = it => it.pics ? it.pics.map(p => own(it).find(o => o.p === p) || { p, cap: '' }) : own(it);
  const put = (img, name) => { url(name).then(u => { if (!gone) img.src = u; }, () => { if (!gone) img.alt = 'This photo could not be loaded'; }); };
  const from = o => [o.cap, o.far && 'seen from a distance'].filter(Boolean).join(', ');
  const ring = o => o.at ? `<i class="ip-ring" style="left:${o.at[0] * 100}%;top:${o.at[1] * 100}%"></i>` : '';

  // The photos of one fixture. change(list) saves another choice on the fixture.
  function panel(node, it, title, change, start = 0) {
    const list = of(it);
    let at = Math.max(0, Math.min(start, list.length - 1));
    if (!list.length) {
      node.innerHTML = `<div class="ip-none"><span class="mut">No photo of this yet</span><button class="pill flat sm" data-add-pic>${icon('image')} Pick a photo</button></div>`;
    } else {
      node.innerHTML = `<button class="ip-main" title="Open it bigger"><span><img alt=""></span></button>
        <div class="ip-cap"></div>
        <div class="ip-row">${list.map((o, i) => `<button data-i="${i}" aria-label="Photo ${i + 1}"><img alt=""></button>`).join('')}<button class="ip-add" data-add-pic title="Pick another photo" aria-label="Pick another photo">${icon('plus')}</button></div>`;
      const show = i => {
        at = i; const o = list[i], img = $('.ip-main img', node), box = $('.ip-main span', node);
        $$('.ip-ring', box).forEach(r => r.remove()); box.insertAdjacentHTML('beforeend', ring(o));
        img.removeAttribute('src'); img.alt = `${title}: ${from(o)}`;
        url('i' + o.p).then(u => { if (!gone && at === i) img.src = u; }, () => { if (!gone) toast('That photo could not be loaded', 'ac'); });
        $('.ip-cap', node).innerHTML = `<span>${esc(from(o)) || 'Picked by hand'}<small class="mut">From ${esc(data.src[o.p] || 'your store photos')}</small></span><button data-off title="Take this photo off ${esc(title)}">Wrong photo</button>`;
        $('[data-off]', node).addEventListener('click', () => { change(list.filter(x => x !== o).map(x => x.p)); toast('Photo taken off. Undo brings it back.'); });
        $$('[data-i]', node).forEach(b => b.classList.toggle('on', +b.dataset.i === i));
      };
      $$('[data-i]', node).forEach((b, i) => { put($('img', b), 't' + list[i].p); b.addEventListener('click', () => show(i)); });
      $('.ip-main', node).addEventListener('click', () => big(list, at, title));
      show(at);
    }
    $('[data-add-pic]', node).addEventListener('click', () => choose(list.map(o => o.p), title, p => change([...list.map(o => o.p), p])));
  }

  function big(list, at, title) {
    dialog(`<div class="lay-h"><h2>${esc(title)}</h2><div class="row">${list.length > 1 ? `<button class="pill flat sm" data-go="-1">${icon('arrow-left')} Back</button><button class="pill flat sm" data-go="1">Next</button>` : ''}<button class="pill flat sm" data-x aria-label="Close">${icon('x')}</button></div></div><div class="ip-big"><span><img alt=""></span></div><div class="ip-bigcap"></div>`, (d, close) => {
      d.classList.add('lay-pic-dlg');
      const show = i => {
        at = (i + list.length) % list.length; const o = list[at], box = $('.ip-big span', d);
        $$('.ip-ring', box).forEach(r => r.remove()); box.insertAdjacentHTML('beforeend', ring(o));
        put($('img', box), 'i' + o.p); $('img', box).alt = from(o);
        $('.ip-bigcap', d).innerHTML = `${list.length > 1 ? `<span class="mut">${at + 1} of ${list.length}</span> ` : ''}${esc(from(o))} <span class="mut">From ${esc(data.src[o.p] || 'your store photos')}</span>`;
      };
      $$('[data-go]', d).forEach(b => b.addEventListener('click', () => show(at + +b.dataset.go)));
      $('[data-x]', d).addEventListener('click', close);
      show(at);
    });
  }

  function choose(has, title, pick) {
    dialog(`<div class="lay-h"><h2>Pick a photo of ${esc(title)}</h2><button class="pill flat sm" data-x aria-label="Close">${icon('x')}</button></div><div class="ip-grid"></div>`, (d, close) => {
      d.classList.add('lay-pic-dlg');
      $('[data-x]', d).addEventListener('click', close);
      // small photos load when they scroll into view
      const see = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { see.unobserve(e.target); put($('img', e.target), 't' + e.target.dataset.p); } }), { root: $('.ip-grid', d), rootMargin: '200px' });
      Object.keys(data.src).sort((a, b) => data.src[a].localeCompare(data.src[b], 'en', { numeric: true })).filter(p => !has.includes(p)).forEach(p => {
        const b = el(`<button data-p="${esc(p)}" title="${esc(data.src[p])}"><img alt="${esc(data.src[p])}"></button>`);
        b.addEventListener('click', () => { see.disconnect(); close(); pick(p); });
        $('.ip-grid', d).append(b); see.observe(b);
      });
    });
  }
  return { of, panel, destroy() { gone = true; urls.forEach(p => p.then(URL.revokeObjectURL, () => {})); } };
}
