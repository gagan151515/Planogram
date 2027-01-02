// The moving parts of Sales reports and Products: tiles that count up, the health dial, the months, stores by month, categories, and the panel with one item.
// The sums stay in js/buying.js. Figures run from what they were to what they are, so a change of store or period can be followed.
import { $, $$, esc, dialog, reduced } from './util.js';
import { icon } from './icons.js';
import { pictureOf } from './items.js';
import { monthName } from './sales.js';
import { figuresOf, change, weeksIn, scaleTop, heatOf } from './buying.js';

const sum = l => l.reduce((a, b) => a + b, 0), many = v => Math.round(v).toLocaleString('en'), few = v => (v > 0 && v < 10 ? v.toFixed(1) : many(v)), usd = v => '$' + many(v);
export const short$ = v => (v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `$${Math.round(v / 1e3)}k` : usd(v));
export const diff = v => (v == null ? '<span class="mut">new</span>' : Math.abs(v) < .005 ? '<span class="mut">0%</span>' : `<span class="${v < 0 ? 'rp-down' : 'rp-up'}">${v < 0 ? '▼' : '▲'} ${many(Math.abs(v) * 100)}%</span>`);

const last = {}, runs = {};
function run(key, to, set, ms = 1000, wait = 0) {
  const from = last[key] ?? 0, id = runs[key] = {}, old = key in last, t0 = performance.now() + (old ? 0 : wait);
  last[key] = to;
  if (reduced()) return set(to);
  set(from);
  const step = now => {
    if (runs[key] !== id) return; // a newer figure took over
    const t = Math.min(1, Math.max(0, (now - t0) / ms));
    set(from + (to - from) * (1 - (1 - t) ** 4));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ---- tiles ----
export const mini = {
  bars: l => { const top = Math.max(...l, 1); return `<span class="ds-mb" aria-hidden="true">${l.map(v => `<i style="--h:${v / top * 100}%"></i>`).join('')}</span>`; },
  line: l => { const a = Math.min(...l), d = Math.max(...l) - a || 1, p = l.map((v, i) => [3 + i * 78 / Math.max(1, l.length - 1), 36 - (v - a) / d * 30]); return `<svg class="ds-sp" viewBox="0 0 84 40" aria-hidden="true"><path pathLength="1" d="M${p.map(q => q.map(n => n.toFixed(1)).join(' ')).join('L')}"/><circle cx="${p.at(-1)[0]}" cy="${p.at(-1)[1]}" r="3.4"/></svg>`; },
  ring: v => `<span class="ds-rg" aria-hidden="true"><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="17"/><circle class="v" cx="22" cy="22" r="17" pathLength="100" style="stroke-dasharray:${v * 100} 200"/></svg><b>${Math.round(v * 100)}%</b></span>`,
};
const SHOW = { usd, many, price: v => '$' + v.toFixed(2) };
// l: [tone, label, value, how it is shown, note (HTML), mini graph, what a press does]. Without the last one it is no button.
export const tiles = l => `<div class="ds-ts">${l.map(([tone, label, v, f, note, m = '', go]) => `<${go ? `button data-go="${go}" aria-pressed="false"` : 'div'} class="ds-t ${tone}"><span>${esc(label)}</span><span class="ds-in"><span><b data-v="${v}" data-f="${f}">${SHOW[f](v)}</b><small>${note}</small></span>${m}</span></${go ? 'button' : 'div'}>`).join('')}</div>`;
export const countUp = (box, key) => $$('[data-v]', box).forEach((b, i) => run(key + i, +b.dataset.v, v => { b.textContent = SHOW[b.dataset.f](v); }, 1100, 150));

// ---- the dial ----
const at = (r, v) => { const a = Math.PI * (1 + v / 100); return [120 + r * Math.cos(a), 125 + r * Math.sin(a)]; };
export const dial = (title, say) => `<section class="card ds-dial"><h2>${title}</h2><svg viewBox="0 0 240 134" aria-hidden="true"><g>${Array.from({ length: 31 }, (_, i) => { const [x1, y1] = at(104, i / .3), [x2, y2] = at(i % 5 ? 109 : 113, i / .3); return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`; }).join('')}</g><path d="M30 125A90 90 0 0 1 210 125"/><path class="v" pathLength="100" d="M30 125A90 90 0 0 1 210 125"/><circle r="10"/><circle class="in" r="4"/></svg><b></b><p>${say}</p></section>`;
export function turnDial(box, v) {
  const arc = $('.v', box), dots = $$('circle', box), ticks = $$('line', box), n = $('b', box);
  run('dial', v, x => {
    const [cx, cy] = at(90, x);
    arc.style.strokeDasharray = `${x} 200`; n.textContent = Math.round(x);
    dots.forEach(d => { d.setAttribute('cx', cx); d.setAttribute('cy', cy); });
    ticks.forEach((l, i) => { l.style.opacity = i <= x * .3 ? .9 : .22; });
  }, 1500, 250);
}

// ---- the months: one solid bar glides to the month you point at ----
let month = null; // the one it stays on
export function drawMonths(box, { money, units, months, n }) {
  const L = money.length, H = 190, left = 52, top = scaleTop(Math.max(...money)), avg = sum(money) / L, nm = i => monthName(months[i], 'short'), x = i => `calc(${left}px + (100% - ${left}px) * ${i / L})`, w = `calc((100% - ${left}px) / ${L})`;
  if (month == null || month >= L) month = L - 1;
  box.setAttribute('role', 'group'); box.tabIndex = 0;
  box.setAttribute('aria-label', `Sales by month: ${money.map((v, i) => `${nm(i)} ${usd(v)}`).join(', ')}. The arrow keys read each month.`);
  box.innerHTML = [0, 1, 2, 3, 4].map(i => `<div class="gl" style="top:${H * i / 4}px"><span>${short$(top * (1 - i / 4))}</span></div>`).join('')
    + money.map((_, i) => `<div class="mb ${i >= L - n ? 'c' : i >= L - 2 * n ? 'p' : ''}" style="left:${x(i)};width:${w}"><i></i><b>${nm(i)}</b></div>`).join('')
    + `<div class="av"><span>average ${short$(avg)}</span></div><div class="ln" style="width:${w}"><i></i></div><div class="ds-tip" aria-live="polite"></div>`;
  $$('.mb i', box).forEach((b, i) => run('m' + i, money[i] / top * H, h => { b.style.height = h + 'px'; }, 900, 200 + i * 40));
  run('avg', avg / top * H, h => { $('.av', box).style.top = H - h + 'px'; }, 900, 500);
  const ln = $('.ln', box), tip = $('.ds-tip', box);
  function show(i) {
    const was = money[i - 1], h = money[i] / top * H, right = i > L / 2;
    month = i;
    ln.style.left = x(i); run('lens', h, v => { $('i', ln).style.height = v + 'px'; }, 600, 600);
    Object.assign(tip.style, { left: right ? `calc(${x(i)} - 176px)` : `calc(${x(i + 1)})`, top: Math.max(-6, H - h - 6) + 'px' });
    tip.innerHTML = `<b>${monthName(months[i])} ${months[i].slice(0, 4)}</b><p>Sales <em>${usd(money[i])}</em></p><p>Units <em>${many(units[i])}</em></p>${was ? `<p>On ${nm(i - 1)} <em>${money[i] < was ? '▼' : '▲'} ${Math.abs(money[i] / was * 100 - 100).toFixed(1)}%</em></p>` : ''}`;
    $$('.mb', box).forEach((m, k) => m.classList.toggle('on', k === i));
  }
  show(month);
  box.onpointermove = e => { const r = box.getBoundingClientRect(), i = Math.floor((e.clientX - r.left - left) / (r.width - left) * L); if (i >= 0 && i < L && i !== month) show(i); };
  box.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d && money[month + d] != null) { e.preventDefault(); show(month + d); } };
}

// ---- stores by month ---- stores: [{ name, money, now, was }], on: the chosen one or null
export function drawHeat(box, stores, months, on) {
  const nm = i => monthName(months[i], 'short');
  box.style.setProperty('--m', months.length);
  box.innerHTML = `<span></span>${months.map((_, i) => `<small>${nm(i)}</small>`).join('')}<small class="to">Sales</small><small></small>${stores.map((s, k) => { const h = heatOf(s.money); return `<span class="nm">${esc(s.name)}</span>${s.money.map((v, i) => `<i class="h${h[i]}${on != null && on !== k ? ' off' : ''}" data-c="${k},${i}"></i>`).join('')}<b>${short$(s.now)}</b><em>${diff(change(s.now, s.was))}</em>`; }).join('')}<div class="ds-tip"></div>`;
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', stores.map(s => `${s.name}: ${usd(s.now)}, best month ${monthName(months[s.money.indexOf(Math.max(...s.money))])}`).join('. '));
  const tip = $('.ds-tip', box);
  box.onpointerover = e => {
    const c = e.target.closest('[data-c]'); if (!c) { tip.classList.remove('on'); return; }
    const [k, i] = c.dataset.c.split(',').map(Number), s = stores[k], v = s.money[i], best = Math.max(...s.money);
    tip.innerHTML = `<b>${esc(s.name)}, ${nm(i)}</b><p>Sales <em>${usd(v)}</em></p>${best ? `<p>${v === best ? 'Its best month' : `${Math.round(100 - v / best * 100)}% under its best month`}</p>` : ''}`;
    tip.style.left = Math.max(0, Math.min(box.clientWidth - 200, c.offsetLeft - 80)) + 'px'; tip.style.top = c.offsetTop - tip.offsetHeight - 8 + 'px';
    tip.classList.add('on');
  };
  box.onpointerleave = () => tip.classList.remove('on');
}

// ---- categories ---- l: [[name, sales now, sales before]], biggest first
const COLORS = ['#8a2a2a', '#d09a90', '#5b7f4c', '#d39b3a', '#7c6a5c', '#d8cdbb'];
export function drawCats(box, l) {
  const rest = l.slice(5), r = rest.length > 1 ? [...l.slice(0, 5), [`${rest.length} others`, sum(rest.map(x => x[1])), sum(rest.map(x => x[2]))]] : l, all = sum(r.map(x => x[1]));
  if (!all) { box.innerHTML = '<p class="mut">No sales for this choice.</p>'; return; }
  let a = 0;
  box.innerHTML = `<svg viewBox="0 0 160 160" aria-hidden="true">${r.map((x, i) => { const w = x[1] / all * 100, s = `<circle cx="80" cy="80" r="62" pathLength="100" stroke="${COLORS[i]}" stroke-dasharray="${Math.max(w - .8, .3)} 200" stroke-dashoffset="${-a}" data-c="${i}"/>`; a += w; return s; }).join('')}</svg><div class="mid" aria-hidden="true"><b></b><small></small></div>
    <ul>${r.map((x, i) => `<li data-c="${i}"><i style="background:${COLORS[i]}"></i><span>${esc(x[0])}</span><b>${short$(x[1])}</b><em>${diff(change(x[1], x[2]))}</em></li>`).join('')}</ul>`;
  const show = i => { $('.mid b', box).textContent = i == null ? short$(all) : Math.round(r[i][1] / all * 100) + '%'; $('.mid small', box).textContent = i == null ? 'sold' : r[i][0]; $$('[data-c]', box).forEach(n => n.classList.toggle('dim', i != null && +n.dataset.c !== i)); };
  show();
  box.onpointerover = e => { const c = e.target.closest('[data-c]'); show(c ? +c.dataset.c : null); };
  box.onpointerleave = () => show();
}

// ---- one item, in a panel on the right ---- at: { stores: which are added up, n: months, who: their name }, say: { do, why, tone }. False: not in the sales.
export function itemPanel(sales, plu, names, { stores, n, who }, say) {
  const r = sales.rows.find(x => x[0] === plu), x = r && figuresOf({ months: sales.months, rows: [r] }, stores, n)[0];
  if (!x) return false;
  const w = weeksIn(sales.months, n), each = names.map((_, s) => sum(r[4][s].slice(-n)) / w), top = Math.max(...each, .1), L = x.u.length, high = Math.max(...x.u, 1), nm = i => monthName(sales.months[i], 'short');
  dialog(`<button class="ds-x" data-x aria-label="Close">${icon('x')}</button><div class="rp-card"><img src="${esc(pictureOf(r.slice(0, 4)).src)}" alt=""><div><h2>${esc(r[1])}</h2><div class="mut">PLU ${esc(plu)} · ${esc(r[2])}${r[3] ? ' · ' + esc(r[3]) : ''}</div></div></div>
    ${say ? `<div class="rp-say"><em class="rp-t${say.tone}">${esc(say.do)}</em><p>${esc(say.why)}</p></div>` : ''}
    <div class="rp-tiles">${[['Sold a week', few(x.c / w)], ['Sales', usd(x.cm)], ['Change', diff(change(x.cm, x.pm))], ['Average price', x.c ? '$' + (x.cm / x.c).toFixed(2) : '–']].map(([t, v]) => `<div><span class="mut">${t}</span><b>${v}</b></div>`).join('')}</div>
    <h3>Units by month, ${esc(who)}</h3><div class="ds-um" role="img" aria-label="${x.u.map((v, i) => `${nm(i)} ${many(v)}`).join(', ')}">${x.u.map((v, i) => `<div class="${i >= L - n ? 'on' : ''}"><small>${v >= 1e4 ? Math.round(v / 1e3) + 'k' : many(v)}</small><i style="height:${v / high * 84}px"></i><b>${nm(i)}</b></div>`).join('')}</div>
    <h3>Sold a week in each store</h3>${names.map((s, i) => `<div class="rp-line"><span>${esc(s)}</span><div><i style="width:${each[i] / top * 100}%"></i></div><b>${each[i] ? few(each[i]) : 'none'}</b></div>`).join('')}`,
  (d, close) => { d.classList.add('ds-panel'); d.parentElement.classList.add('ds-right'); $('[data-x]', d).addEventListener('click', close); });
  return true;
}
