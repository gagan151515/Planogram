// A view-only drawing of both endcaps, the same as on the endcap screen: true sizes, facings,
// stacking and steel shelves. A shelf that is too full is drawn at its real size and marked in red
// (it is never squeezed to look like it fits).
// Used by History, the Send preview and the picture that is emailed to the stores.
import { P, itemW, itemH } from './data.js';
import { photoOf } from './photos.js';
import { esc } from './util.js';

const srcOf = it => (P[it.id] && P[it.id].src) || photoOf(it);

// Sign holder: barn red card in a clear acrylic T-stand, 18 × 22 cm. It sits on a shelf like one facing.
export const isSign = it => it && it.kind === 'sign';
export const SIGN_W = 18, SIGN_H = 22;
export function signHTML(it, ecW, k = 1) {
  const u = v => (v / ecW * 100 * k).toFixed(3) + 'cqw'; // cm → size on screen
  // Shrink the big text so its longest word fits on one line and all lines fit on the card (words never split).
  const fit = (txt, max, room, roomH) => {
    const words = String(txt || '').split(/\s+/).filter(Boolean);
    if (!words.length) return max;
    const longest = Math.max(...words.map(w => w.length));
    let f = Math.min(max, room / (longest * 0.56));
    for (; f > 0.8; f -= 0.1) { // check the lines fit in the height too
      const per = Math.max(1, Math.floor(room / (f * 0.56)));
      let lines = 1, cur = 0;
      words.forEach(w => { if (cur && cur + 1 + w.length > per) { lines++; cur = w.length; } else cur += (cur ? 1 : 0) + w.length; });
      if (lines * f * 1.08 <= roomH) break;
    }
    return f;
  };
  const room = SIGN_W - 2.6 - 2.4 - 0.9, tf = fit(it.text, 2.7, room, it.sub ? 10.5 : 13.5), sf = fit(it.sub, 1.15, room, 3);
  return `<div class="shold" style="height:${u(SIGN_H)}"><div class="shc" style="width:${u(SIGN_W - 2.6)};height:${u(SIGN_H - 3)};padding:${u(1.2)}"><div class="t" style="font-size:${u(tf)}">${esc(it.text || '')}</div><div class="rule" style="width:${u(6)};margin-top:${u(.9)}"></div><div class="s" style="font-size:${u(sf)};margin-top:${u(.8)}">${esc(it.sub || '')}</div></div><div class="stem" style="width:${u(4)};height:${u(1.2)}"></div><div class="shbase" style="height:${u(1.5)}"></div></div>`;
}

export function ecViewHTML(ec, unitW = 360) {
  const K = Object.fromEntries((ec.items || []).map(i => [i.key, i]));
  const n = ec.shelves.length;
  const shelfH = 213 / n - 4; // cm, as on the endcap screen
  const unit = (rows, sign, c) => `<div class="ec-unit ecv-unit" style="width:${unitW}px"><div class="ec-sign">${esc(sign || '')}</div><div class="ec-body">${rows.map((row, ri) => {
    const its = row.map(k => K[k]).filter(Boolean);
    const used = its.reduce((t, it) => t + itemW(it) * (it.f || 1), 0);
    const k = 1, over = used > ec.w + .01;
    return `<div class="ec-shelf${(ec.eye || []).includes(ri) ? ' eye' : ''}${over ? ' ecv-over' : ''}" style="height:${shelfH / ec.w * 100}cqw">${over ? `<span class="ecv-tag">Too full · ${Math.round(used / ec.w * 100)}%</span>` : ''}${its.map(it => {
      if (isSign(it)) return `<div class="it sign" style="width:${itemW(it) / ec.w * 100 * k}%">${signHTML(it, ec.w, k)}</div>`;
      const f = it.f || 1, st = it.s || 1, src = srcOf(it);
      const one = src ? `<img src="${src}" alt="">` : `<span class="ph" style="height:${itemH(it) / ec.w * 100 * k}cqw">${esc((it.name || '').slice(0, 28))}</span>`;
      const col = `<span class="col" style="width:${100 / f}%">${one.repeat(st)}</span>`;
      return `<div class="it" style="width:${itemW(it) * f / ec.w * 100 * k}%">${col.repeat(f)}</div>`;
    }).join('')}</div>`;
  }).join('')}</div><div class="ec-lbl mut">Endcap ${c + 1}</div></div>`;
  return `<div class="ecv">${unit(ec.shelves, ec.sign, 0)}${unit(ec.shelves2 || [], ec.sign2, 1)}</div>`;
}

// A sharp picture of both endcaps for the email: drawn off screen at a large size (each endcap
// 640 px wide, at 2x = 1280 px), so labels on the packs stay readable. Returns a JPEG data URL.
export async function ecViewImage(ec) {
  if (!window.htmlToImage) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('./vendor/html-to-image.js', import.meta.url); s.onload = ok; s.onerror = () => no(new Error('Could not load the picture maker')); document.head.appendChild(s); });
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:-20000px;top:0;background:#fff;padding:16px';
  box.innerHTML = ecViewHTML(ec, 640);
  document.body.appendChild(box);
  try {
    const el = box.firstElementChild;
    await Promise.all([...el.querySelectorAll('img')].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    return await window.htmlToImage.toJpeg(el, { quality: 0.92, pixelRatio: 2, backgroundColor: '#ffffff', cacheBust: false });
  } finally { box.remove(); }
}
