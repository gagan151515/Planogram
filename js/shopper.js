// Shopper view (D16): both endcaps at true height next to a shopper, with the eye line and the buy zone.
// View only: nothing on the endcap changes.
import { icon } from './icons.js';
import { ecViewHTML, isSign } from './ecview.js';
import { esc, $, $$ } from './util.js';

const FIXTURE_CM = 213;          // endcap height (GUESS: 7 ft, as on the endcap screen)
const VIEWS = {
  adult: { label: 'Standing in front', eye: 157, person: 170, who: 'Shopper 170 cm' },
  far: { label: 'From 3 m away', eye: 157, person: 170, who: 'Shopper 170 cm', far: true },
  kid: { label: "Kid's height", eye: 110, person: 122, who: 'Child 122 cm' },
};
const BUY = [120, 160];          // cm from the floor: where most shoppers look and reach first

export function shopperView(ec) {
  let view = 'adult';
  const ov = document.createElement('div');
  ov.className = 'shv';
  ov.innerHTML = `<div class="shv-top"><b>Shopper view</b><span class="mut">${esc(ec.title || '')} · how it looks from the aisle. View only.</span>
    <div class="seg-tg">${Object.entries(VIEWS).map(([k, v]) => `<button data-v="${k}">${v.label}</button>`).join('')}</div>
    <button class="pill" data-close>${icon('x')} Close</button></div>
    <div class="shv-body"><div class="shv-scene"><div class="shv-floor"></div><div class="shv-stage">${ecViewHTML(ec, 300)}</div></div><div class="shv-side card"></div></div>`;
  document.body.appendChild(ov);
  const close = () => { ov.remove(); removeEventListener('keydown', key); removeEventListener('resize', layout); };
  const key = e => { if (e.key === 'Escape') close(); };
  addEventListener('keydown', key); addEventListener('resize', layout);
  $('[data-close]', ov).addEventListener('click', close);
  $$('[data-v]', ov).forEach(b => b.addEventListener('click', () => { view = b.dataset.v; layout(); }));

  const scene = $('.shv-scene', ov), stage = $('.shv-stage', ov);
  function layout() {
    const v = VIEWS[view];
    $$('[data-v]', ov).forEach(b => b.classList.toggle('on', b.dataset.v === view));
    $$('.shv-ann', scene).forEach(x => x.remove());
    const H = scene.clientHeight, floor = H - 54;
    // Fit the endcaps' fixture (213 cm) into the scene height, leaving room for the sign above.
    stage.style.transform = 'none';
    const body = $('.ec-body', stage), sb = stage.getBoundingClientRect(), bb = body.getBoundingClientRect();
    const fixPx = bb.height, signPx = bb.top - sb.top;
    const natK = fixPx / FIXTURE_CM;                       // px per cm as drawn
    const sH = (floor - 30) / (fixPx + signPx);             // fit the height (fixture + sign)
    const sW = (scene.clientWidth - 190 - 190) / sb.width;  // leave room for the shopper and the labels
    const s = Math.min(sH, sW, 4) * (v.far ? .55 : 1);
    const k = natK * s;                                     // px per cm on screen
    const left = v.far ? (scene.clientWidth - sb.width * s) / 2 : 190;
    stage.style.transform = `translate(${left}px, ${floor - (bb.bottom - sb.top) * s}px) scale(${s})`;
    stage.classList.toggle('far', !!v.far);
    const y = cm => floor - cm * k;
    const ann = html => scene.insertAdjacentHTML('beforeend', html);
    if (!v.far) {
      ann(`<div class="shv-ann shv-zone" style="top:${y(BUY[1])}px;height:${(BUY[1] - BUY[0]) * k}px"><span>Buy zone<br>${BUY[0]}–${BUY[1]} cm</span></div>`);
      ann(`<div class="shv-ann shv-eye" style="top:${y(v.eye)}px"><span>Eye · ${v.eye} cm</span></div>`);
      ann(`<div class="shv-ann shv-ruler" style="left:${left + sb.width * s + 14}px;height:${FIXTURE_CM * k}px;bottom:${H - floor}px">${[0, 50, 100, 150, FIXTURE_CM].map(c => `<i style="bottom:${c * k}px"><b>${c}</b></i>`).join('')}</div>`);
      const ph = v.person * k;
      ann(`<svg class="shv-ann shv-person" style="left:36px;bottom:${H - floor}px" width="${ph * .32}" height="${ph}" viewBox="0 0 54 170" preserveAspectRatio="none"><g fill="${view === 'kid' ? '#7a8a98' : '#3b4a5a'}"><circle cx="27" cy="11" r="10"/><path d="M12 26h30l5 52-7 1-4-40v128h-9V100h0v67h-9V39l-4 40-7-1z"/></g></svg><div class="shv-ann shv-who" style="left:30px;top:${floor + 14}px">${v.who}</div>`);
    } else {
      ann(`<div class="shv-ann shv-who" style="left:24px;top:22px">About what a shopper sees walking towards the endcaps from 3 m. Signs and big blocks of colour read; small packs blur together.</div>`);
    }
    side(v, k);
  }
  // What sits on each shelf height, from the shelf order (shelf 1 = top).
  function side(v) {
    const n = ec.shelves.length, shH = FIXTURE_CM / n;
    const band = ri => [FIXTURE_CM - (ri + 1) * shH, FIXTURE_CM - ri * shH];
    const K = Object.fromEntries((ec.items || []).map(i => [i.key, i]));
    const inZone = [], low = [], high = [];
    [ec.shelves, ec.shelves2 || []].forEach((rows, c) => rows.forEach((row, ri) => {
      const [lo, hi] = band(ri);
      const names = row.map(k => K[k]).filter(it => it && !isSign(it)).map(it => it.brand || it.name);
      const uniq = [...new Set(names)].slice(0, 3).join(', ');
      if (!uniq) return;
      const tag = `Endcap ${c + 1} · shelf ${ri + 1}: ${uniq}`;
      if (hi > BUY[0] && lo < BUY[1]) inZone.push(tag); else if (hi <= 50) low.push(tag); else if (lo >= 170) high.push(tag);
    }));
    const eyeShelves = [...new Set(ec.shelves.map((_, ri) => ri).filter(ri => { const [lo, hi] = band(ri); return hi > BUY[0] && lo < BUY[1]; }).map(ri => ri + 1))];
    const marked = (ec.eye || []).map(i => i + 1);
    const same = eyeShelves.join() === marked.join();
    $('.shv-side', ov).innerHTML = `<h3>What a shopper sees</h3>
      <div class="shv-li ${same ? 'g' : 'a'}"><i>${same ? '✓' : '!'}</i><div><b>The buy zone is shelf ${eyeShelves.join(' and ')}.</b> ${same ? 'That matches the shelves marked "eye level".' : `The endcap marks shelf ${marked.join(' and ')} as eye level, so hero items may sit one shelf too low.`}</div></div>
      <div class="shv-li g"><i>★</i><div><b>In the buy zone now:</b><br>${inZone.map(esc).join('<br>') || 'nothing yet'}</div></div>
      ${low.length ? `<div class="shv-li a"><i>↓</i><div><b>Below 50 cm (shoppers bend):</b><br>${low.map(esc).join('<br>')}</div></div>` : ''}
      ${high.length ? `<div class="shv-li a"><i>↑</i><div><b>Above 170 cm (a stretch):</b><br>${high.map(esc).join('<br>')}</div></div>` : ''}
      <div class="mut" style="font-size:12px;margin-top:12px">Heights assume a ${FIXTURE_CM} cm endcap with ${n} evenly spaced shelves.</div>`;
  }
  requestAnimationFrame(layout);
  return close;
}
