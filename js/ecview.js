// A view-only drawing of both endcaps, the same as on the endcap screen: true sizes, facings,
// stacking and steel shelves. A shelf that is too full is drawn a little smaller so every item shows.
// Used by History, the Send preview and the picture that is emailed to the stores.
import { P, itemW, itemH } from './data.js';
import { photoOf } from './photos.js';
import { esc } from './util.js';

const srcOf = it => (P[it.id] && P[it.id].src) || photoOf(it);

export function ecViewHTML(ec, unitW = 360) {
  const K = Object.fromEntries((ec.items || []).map(i => [i.key, i]));
  const n = ec.shelves.length;
  const shelfH = 213 / n - 4; // cm, as on the endcap screen
  const unit = (rows, sign, c) => `<div class="ec-unit ecv-unit" style="width:${unitW}px"><div class="ec-sign">${esc(sign || '')}</div><div class="ec-body">${rows.map((row, ri) => {
    const its = row.map(k => K[k]).filter(Boolean);
    const used = its.reduce((t, it) => t + itemW(it) * (it.f || 1), 0);
    const k = used > ec.w ? ec.w / used : 1;
    return `<div class="ec-shelf${(ec.eye || []).includes(ri) ? ' eye' : ''}" style="height:${shelfH / ec.w * 100}cqw">${its.map(it => {
      const f = it.f || 1, st = it.s || 1, src = srcOf(it);
      const one = src ? `<img src="${src}" alt="">` : `<span class="ph" style="height:${itemH(it) / ec.w * 100 * k}cqw">${esc((it.name || '').slice(0, 28))}</span>`;
      const col = `<span class="col" style="width:${100 / f}%">${one.repeat(st)}</span>`;
      return `<div class="it" style="width:${itemW(it) * f / ec.w * 100 * k}%">${col.repeat(f)}</div>`;
    }).join('')}</div>`;
  }).join('')}</div><div class="ec-lbl mut">Endcap ${c + 1}</div></div>`;
  return `<div class="ecv">${unit(ec.shelves, ec.sign, 0)}${unit(ec.shelves2 || [], ec.sign2, 1)}</div>`;
}

// The view as a JPEG data URL (for email). Loads the picture library only when needed.
export async function ecViewImage(el) {
  if (!window.htmlToImage) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('./vendor/html-to-image.js', import.meta.url); s.onload = ok; s.onerror = () => no(new Error('Could not load the picture maker')); document.head.appendChild(s); });
  await Promise.all([...el.querySelectorAll('img')].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
  return window.htmlToImage.toJpeg(el, { quality: 0.88, pixelRatio: 2, backgroundColor: '#ffffff', cacheBust: false });
}
