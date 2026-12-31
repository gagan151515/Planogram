// Price check: LFM's produce prices next to five nearby stores (#/prices).
// Kept apart from the planograms on purpose: it only imports the site's look and helpers, never js/data.js, and no planogram screen reads a price.
import { icon } from './icons.js';
import { $, $$, el, esc, dialog, toast, localDay, keepScroll } from './util.js';
import { topbar, bindNav, askSave } from './ui.js';
import { nav } from './app.js';
import { ST, BRANCH, U, calc, calcLb, m, near, per, converted } from './pricecalc.js';
import { summary, pickTrend } from './pricetrend.js';
import { q } from './pricehelp.js';
import { loadPrices, loadRecent, loadStart, saveItem, saveComment, dropComment, running, startCheck, stopCheck, follow, savePlan, saveFile, me, nameOf } from './pricestore.js';

const NAME = { item: 'Item', ours: 'LFM price', ...Object.fromEntries(ST) };
const FLAGS = [['', 'Items'], ['Cheapest', "We're cheapest"], ['Undercut', 'Undercut'], ['Tied', 'Tied'], ['Not found', 'Not found'], ['No LFM price', 'No LFM price']];
const HEAD = [['plu', 'PLU'], ['name', 'Item'], ['ours', 'LFM'], ...ST, ['gap', 'Gap vs lowest'], ['flag', 'Flag']];
const WHY = { ours: 'ours', ...Object.fromEntries(ST.map(([k]) => [k, 'store'])), gap: 'gap', flag: 'flag' }; // the question marks in the column titles
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Kept while the site is open: coming back shows the same list. A check runs in Supabase, also when the site is closed.
const items = new Map(), notes = new Map(), open = new Set();
const view = { q: '', dept: '', miss: '', flag: '', sort: 'plu', dir: 1, lb: false, sum: false };
let plan = null, run = null, only = null, said = '', loaded = false, node = null, late = false, off = null, busy = 0;

const ago = d => (d ? (new Date(localDay()) - new Date(d)) / 864e5 : 999);
const day = d => (d ? new Date(d + 'T12:00').toLocaleDateString([], { month: 'short', day: 'numeric' }) : '');
const when = (iso, d) => { if (!iso) return day(d) || 'never'; const x = new Date(iso); return `${x.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}, ${clock(x)}`; };
const clock = x => x.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const isLive = s => !!s?.live && s.price != null && Date.now() - Date.parse(s.live) < 7 * 864e5;
const web = u => /^https:\/\//.test(u || '');
const val = (it, f) => { if (f === 'ours') return it.ours ?? null; const s = it.stores?.[f]; return s?.price == null ? null : [s.price, s.size, s.unit]; };
const showVal = (f, v) => (v == null ? (f === 'ours' ? 'no price' : 'not found') : Array.isArray(v) ? `${m(+v[0])} / ${v[1]} ${v[2]}` : m(+v));
// People's changes and price checks are capped apart, so checks never push out what people did.
const addLog = (log, add) => { let h = 0, c = 0; return [...add, ...(log || [])].filter(e => (e.via === 'check' ? ++c <= 20 : ++h <= 30)); };
const lastHand = (it, f) => (it.log || []).find(e => e.f === f && !e.link && e.via !== 'check');
const byLine = e => (e ? `<small>${esc(nameOf(e.by))}, ${esc(day(localDay(new Date(e.at))))}</small>` : '');
const figures = it => (view.lb ? calcLb(it) : calc(it));
const listed = () => [...items.values()].filter(it => !view.lb || converted(it)).map(it => ({ it, r: figures(it) }));
const weighBox = it => `<small><label>Weight of one <input class="pr-w" data-w="${esc(it.plu)}" inputmode="decimal" value="${it.lbOne || ''}" aria-label="Weight of one ${esc(it.name)} in lb"> lb</label> ${q('weight')}</small>`;
const pct = g => (g == null ? '' : `${g > 0 ? '+' : ''}${(g * 100).toFixed(1)}%`);
const say = t => { said = t; if (node) $('.pr-say', node).textContent = t; };

function shown() {
  const q = view.q.trim().toLowerCase(), k = view.sort;
  const key = ({ it, r }) => (k === 'plu' ? +it.plu || 0 : k === 'name' ? it.name : k === 'ours' ? it.ours ?? 1e9 : k === 'gap' ? r.gap ?? -1e9 : k === 'flag' ? r.flag : r.c[k] ?? 1e9);
  return listed()
    .filter(({ it, r }) => (!q || it.name.toLowerCase().includes(q) || it.plu.includes(q)) && (!view.dept || it.dept === view.dept) && (!view.flag || r.flag === view.flag) && (!view.miss || (r.o || r).c[view.miss] == null))
    .sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * view.dir; });
}

const START = '<label>No prices here yet. Choose the starting list file to load them: <input type="file" id="pr-start" accept=".json,application/json"></label>';

// ---- the table ----
const star = key => { const n = (notes.get(key) || []).length; return n ? `<button class="pr-star" data-note="${esc(key)}" aria-label="${n} open comment${n > 1 ? 's' : ''}">*</button>` : ''; };

function storeCell(it, r, k) {
  const key = `${it.plu}|${k}`, s = it.stores?.[k], v = r.c[k], x = r.x?.[k];
  const td = (cls, inner, tip = '') => `<td class="num ${cls}" tabindex="0" data-k="${esc(key)}" data-e="${esc(key)}"${tip ? ` title="${esc(tip)}"` : ''}>${inner}</td>`;
  if (x?.kind === 'need') return td('', `<span class="pr-na">needs weight</span>${star(key)}<small>${m(s.price)} / ${s.size === 1 ? '' : esc(s.size) + ' '}${esc(s.unit)}</small>`);
  if (v == null) return td('', `<span class="pr-na">${s?.price != null ? 'check units' : s?.storeShown || s?.url && !s.date ? 'not checked yet' : s?.oos ? 'out of stock' : s?.away ? 'no local price' : 'not found'}</span>${star(key)}<small>${web(s?.url) ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">link</a> ` : ''}<button class="it-link" data-add="${esc(key)}">Add</button></small>`);
  const tip = [s.storeShown && `price from another store: ${s.storeShown}`, `store price ${showVal(k, val(it, k))}`, s.product, s.listed, s.basis && 'used the ' + s.basis, s.note, 'checked ' + when(s.at, s.date), 'double-click to edit'].filter(Boolean).join(' · ');
  return td((Math.abs(v - r.lo) < 1e-9 ? 'low ' : '') + (s.storeShown || ago(s.date) > 7 ? 'old' : ''), `${m(v)}<span class="pr-per">${x ? `/lb${x.kind === 'est' ? ' est.' : ''}` : esc(per(it, s))}</span>${near(s) ? '<span class="pr-near">≈</span>' : ''}${star(key)}${x && x.how !== 'already per lb' ? `<small>${esc(x.how)}</small>` : ''}`
    + (s.manual && !s.storeShown ? `<small>by hand</small>${byLine(lastHand(it, k))}` : isLive(s) ? '<small>live</small>' : `<small class="pr-late">${s.storeShown ? `old store, ${day(s.date) || 'no date'}` : ago(s.date) < 1 ? 'not live, today' : 'old price, ' + (day(s.date) || 'no date')}</small>`), tip);
}

function row({ it, r }) {
  const p = esc(it.plu), b = !!run && only === it.plu, t = it.checkedAt && new Date(it.checkedAt), now = t && localDay(t) === localDay();
  return `<tr class="${b ? 'busy' : t && Date.now() - t < 9e5 ? 'just' : ''}"><td class="pr-plu">${p}</td>
    <td data-k="${p}|item"><button class="pr-nm" data-open="${p}" aria-expanded="${open.has(it.plu)}">${esc(it.name)}</button>${it.organic ? '<span class="pr-org">Organic</span>' : ''}${star(it.plu + '|item')}<small>${esc(it.compareBy)}${r.raw ? ', not converted' : ''}</small>${view.lb && (r.need || it.lbOne) ? weighBox(it) : ''}</td>
    <td class="num" data-k="${p}|ours">${star(it.plu + '|ours')}<input class="pr-ours" data-p="${p}" inputmode="decimal" aria-label="LFM price for ${esc(it.name)}" value="${it.ours == null ? '' : it.ours.toFixed(2)}" placeholder="NA">${it.ours == null ? '' : `<small>${esc(per(it))}${r.u && r.u.how !== 'already per lb' ? ` = ${m(r.u.v)}/lb` : ''}</small>`}${byLine(lastHand(it, 'ours'))}</td>
    ${ST.map(([k]) => storeCell(it, r, k)).join('')}
    <td class="num">${pct(r.gap)}${r.at ? `<small>vs ${esc(r.at)}</small>` : ''}</td><td><span class="tag pr-${r.flag.replace(/ /g, '')}">${r.flag}</span></td>
    <td class="num"><button class="pill flat sm" data-check="${p}" ${run ? 'disabled' : ''}>${b ? 'Checking…' : 'Check now'}</button>${t && !b ? `<small class="${now ? 'ok' : ''}">${now ? '✓ ' + clock(t) : 'Checked ' + day(localDay(t))}</small>` : ''}</td></tr>`
    + (open.has(it.plu) ? details(it) : '');
}
function details(it) {
  return `<tr class="pr-det"><td colspan="11"><div class="pr-four">${ST.map(([k, n]) => {
    const s = it.stores?.[k];
    if (!s) return `<div><b>${n}</b>No match yet</div>`;
    return `<div><b>${n}</b><span class="mut">${esc(s.storeShown || BRANCH[k])}</span><br>${esc(s.product || '')}<br>${esc(s.listed || '')}${s.sale ? ' (sale)' : ''}<br>${s.price != null && s.basis ? `Used: ${esc(s.basis)}<br>` : ''}${s.note ? `Note: ${esc(s.note)}<br>` : ''}<span class="mut">Checked ${esc(when(s.at, s.date))}${s.miss ? `. Last check ${s.oos ? 'showed it out of stock' : 'found nothing new'}` : ''}</span>${web(s.url) ? `<br><a href="${esc(s.url)}" target="_blank" rel="noopener">Open product page</a>` : ''}</div>`;
  }).join('')}</div><p class="mut">LFM basis: ${esc(it.size)} ${esc(it.unit)}${it.estLb ? `, one unit is about ${esc(it.estLb)} lb` : ''}. LFM price last changed ${esc(day(it.oursDate) || '(from the original sheet)')}.</p>${!view.lb && (it.lbOne || calcLb(it).need) ? weighBox(it) : ''}${it.log?.length ? `<b>Changes</b><ul class="pr-log">${it.log.map(e => change(e)).join('')}</ul>` : ''}<button class="pill flat sm pr-trend" data-trend="${esc(it.plu)}">${icon('trending-up')} See price trend</button></td></tr>`;
}
const change = (e, name) => `<li>${name ? `<b>${esc(name)}</b> · ` : ''}${esc(NAME[e.f] || e.f)}: ${esc(e.link ? (e.to ? 'link saved' : 'link removed') : `${showVal(e.f, e.from)} → ${showVal(e.f, e.to)}`)}<small>${e.via === 'check' ? 'Price check run by ' : ''}${esc(nameOf(e.by))}, ${esc(when(e.at))}</small></li>`;

function draw() {
  if (!node) return;
  if (document.activeElement?.matches('.pr-ours,.pr-w')) { late = true; return; } // someone is typing: draw when they are done
  late = false;
  $('.prices', node).classList.toggle('sum', view.sum);
  $$('[data-sum]', node).forEach(b => { const on = !!b.dataset.sum === view.sum; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  const list = shown(), all = listed().map(x => x.r);
  $('.pr-tiles', node).innerHTML = FLAGS.map(([f, l]) => `<button data-flag="${esc(f)}" aria-pressed="${view.flag === f}"><b>${f ? all.filter(r => r.flag === f).length : all.length}</b><span>${l}</span></button>`).join('');
  $('[data-lb]', node).textContent = `Not sold by lb (${[...items.values()].filter(converted).length})`;
  $('[data-count]', node).textContent = `${list.length} shown`;
  $('tbody', node).innerHTML = list.map(row).join('') || `<tr><td colspan="11" class="it-none mut">${items.size ? 'Nothing matches these filters.' : loaded ? START : 'Loading prices…'}</td></tr>`;
  $$('thead th[data-s]', node).forEach(h => h.setAttribute('aria-sort', h.dataset.s === view.sort ? (view.dir > 0 ? 'ascending' : 'descending') : 'none'));
  $('[data-run]', node).innerHTML = run ? `${icon('x')} Stop check` : `${icon('refresh-cw')} Check prices now`;
  $('.pr-prog i', node).style.width = run ? `${run.total ? Math.max(3, run.done / run.total * 100) : 3}%` : '0';
  $('[data-plan]', node).innerHTML = plan ? `${icon('pencil')} ${esc(planText())}` : '';
}

// The summary reads the past prices again each time it is opened, and after a check
async function openSum() {
  if (!node || !view.sum) return;
  const n = node; let recent = null;
  try { recent = await loadRecent(); } catch (e) { /* the summary says so itself */ }
  if (n === node && view.sum) summary($('.ps', n), [...items.values()], recent);
}

// ---- saving ----
async function save(it, patch, ok, log = []) {
  const was = { ...Object.fromEntries(Object.keys(patch).map(k => [k, null])), ...it };
  Object.assign(it, patch, { stores: { ...it.stores, ...patch.stores }, log: addLog(it.log, log) });
  busy++;
  try { await saveItem(it.plu, patch, log); say(ok); return true; } catch (e) {
    Object.assign(it, was); say(`Not saved, so the old value is back. ${e.message || ''}`); draw();
    if (!node) toast(`The price page did not save ${it.name}. Check your internet and type it again.`, 'ac');
    return false;
  } finally { busy--; }
}
const typed = v => { const t = v.trim().replace('$', ''); return t === '' || /^na$/i.test(t) ? null : /^\d*\.?\d+$/.test(t) && +t > 0 ? +t : NaN; };
function typedIn(e) {
  const box = e.target, ours = box.matches('.pr-ours');
  if (!ours && !box.matches('.pr-w')) return;
  const it = items.get(ours ? box.dataset.p : box.dataset.w), v = typed(box.value), was = (ours ? it.ours : it.lbOne) ?? null;
  if (Number.isNaN(v)) { say(`"${box.value}" isn't a number. Type one like ${ours ? '2.49, or leave it empty for no price' : '0.25'}.`); box.value = was == null ? '' : ours ? was.toFixed(2) : was; return; }
  if (v === was) return;
  late = true;
  if (ours) save(it, { ours: v, oursDate: localDay() }, `Saved ${it.name}: ${v == null ? 'no price' : m(v)}.`, [{ f: 'ours', from: was, to: v, by: me(), at: new Date().toISOString(), via: 'hand' }]);
  else save(it, { lbOne: v }, v ? `Saved: one ${it.name} is ${v} lb.` : `Weight removed for ${it.name}.`);
}

// ---- small windows next to a cell: a store price, or comments ----
let pop = null;
const values = box => $$('input,textarea,select', box).map(i => i.value).join('\n');
const touched = () => !!pop && values(pop.box) !== pop.was;
// Do go, but ask first when the small window holds something that is not saved
function whenFree(go) {
  if (!touched()) { go(); return true; }
  askSave(pop.label, pop.save, () => closePop(false), () => { closePop(false); go(); });
  return false;
}
const typing = () => { const a = document.activeElement; return !!a?.matches('.pr-ours,.pr-w') && a.value !== a.defaultValue; };
function closePop(back = true) { if (!pop) return; const { box, key } = pop; pop = null; box.remove(); if (back && node) { const c = $(`[data-k="${CSS.escape(key)}"]`, node); if (c) { c.tabIndex = 0; c.focus({ preventScroll: true }); } } }
function openPop(key, html) {
  closePop(false);
  const r = $(`[data-k="${CSS.escape(key)}"]`, node).getBoundingClientRect(), box = el(`<div class="card pr-pop" role="dialog" aria-label="${esc(NAME[key.split('|')[1]])}">${html}</div>`);
  document.body.appendChild(box);
  box.style.left = Math.max(72, Math.min(r.left, innerWidth - box.offsetWidth - 10)) + 'px';
  box.style.top = Math.max(8, r.bottom + 4 + box.offsetHeight > innerHeight ? r.top - box.offsetHeight - 4 : r.bottom + 4) + 'px';
  box.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); whenFree(closePop); } });
  $$('[data-x]', box).forEach(b => b.addEventListener('click', () => closePop()));
  pop = { box, key, was: values(box), label: `${items.get(key.split('|')[0]).name}, ${NAME[key.split('|')[1]]}` };
  return box;
}
function editPrice(key) {
  const [plu, k] = key.split('|'), it = items.get(plu), s = it.stores?.[k] || {};
  const units = Object.keys(U).filter(u => !['ml', 'L'].includes(u)), f = (id, l, input) => `<label for="${id}">${l}</label>${input}`;
  const box = openPop(key, `<h3>${esc(it.name)} · ${NAME[k]}</h3><form><div class="pr-form">
    ${f('pr-url', 'Link', `<input class="field" id="pr-url" type="url" placeholder="https://" value="${esc(s.url || '')}">`)}
    ${f('pr-price', 'Price $', `<input class="field" id="pr-price" inputmode="decimal" placeholder="4.99" value="${s.price ?? ''}">`)}
    ${f('pr-size', 'For size', `<span class="row"><input class="field" id="pr-size" inputmode="decimal" value="${s.size ?? it.size ?? 1}"><select class="field" id="pr-unit" aria-label="Unit">${units.map(u => `<option${u === (U[s.unit] ? s.unit : it.unit) ? ' selected' : ''}>${u}</option>`).join('')}</select></span>`)}
    ${f('pr-prod', 'Product', `<input class="field" id="pr-prod" placeholder="Name on the store site" value="${esc(s.product || '')}">`)}</div>
    <p class="mut" role="status">LFM compares this ${esc(it.compareBy[0].toLowerCase() + it.compareBy.slice(1))}. Type the store's price for the size on its site. Your link is used for every later check.</p>
    <div class="foot"><button type="button" class="pill flat sm" data-x>Cancel</button><button class="pill ac sm">Save</button></div></form>`);
  const v = i => $('#pr-' + i, box).value.trim();
  $('#pr-price', box).focus();
  $('form', box).noValidate = true;
  $('form', box).addEventListener('submit', e => { e.preventDefault(); pop.save(); });
  pop.save = async () => {
    const url = v('url'), price = typed(v('price')), size = typed(v('size')) || 1, unit = v('unit'), msg = $('p', box);
    if (url && !web(url)) { msg.textContent = 'The link must start with https://'; return false; }
    if (Number.isNaN(price)) { msg.textContent = 'The price must be a number like 4.99, or empty to save only the link.'; return false; }
    const at = new Date().toISOString(), base = { f: k, by: me(), at, via: 'hand' }, to = price == null ? null : [price, size, unit], log = [];
    if (JSON.stringify(val(it, k)) !== JSON.stringify(to)) log.push({ ...base, from: val(it, k), to });
    if ((s.url || null) !== (url || null)) log.push({ ...base, link: true, to: url || null });
    const hand = price == null ? { listed: '', manual: false } : { listed: `${m(price)} / ${size} ${unit} (entered by hand)`, date: localDay(), at, note: null, manual: true };
    const next = { ...s, url: url || null, staffUrl: !!url, product: v('prod').slice(0, 160) || null, price, size, unit, basis: null, near: false, sale: false, live: null, miss: false, oos: false, away: false, storeShown: null, ...hand };
    if (await save(it, { stores: { [k]: next } }, `Saved ${NAME[k]} for ${it.name}.`, log)) { closePop(); draw(); return true; }
    return false;
  };
}
function comments(key) {
  const [plu, f] = key.split('|'), list = notes.get(key) || [];
  const box = openPop(key, `<h3>${esc(items.get(plu).name)} · ${esc(NAME[f])}</h3>${list.map(c => `<div class="pr-cm"><p>${esc(c.text)}<small>${esc(nameOf(c.by))} · ${esc(when(c.at))}</small></p><button class="pill flat sm" data-done="${esc(c.id)}">${icon('check')} Resolve</button></div>`).join('')}
    <textarea class="field" id="pr-note" aria-label="Comment" placeholder="${list.length ? 'Reply or add a comment' : 'Add a comment'}"></textarea><div class="foot"><button class="pill flat sm" data-x>Close</button><button class="pill ac sm" data-send>Comment</button></div>`);
  const text = $('#pr-note', box), again = () => { draw(); comments(key); };
  text.focus();
  const send = pop.save = async () => {
    if (!text.value.trim()) return true;
    const c = { id: crypto.randomUUID(), plu, field: f, text: text.value.trim().slice(0, 2000), by: me(), at: new Date().toISOString() };
    try { await saveComment(c); notes.set(key, [...list, c]); say('Comment added.'); again(); return true; } catch (e) { say(`The comment was not saved. ${e.message || ''}`); return false; }
  };
  $('[data-send]', box).addEventListener('click', send);
  text.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(); });
  $$('[data-done]', box).forEach(b => b.addEventListener('click', async () => {
    try { await dropComment(b.dataset.done); notes.set(key, list.filter(c => c.id !== b.dataset.done)); const t = text.value; say('Comment resolved.'); again(); $('#pr-note', pop.box).value = t; } catch (e) { say(`Could not resolve it. ${e.message || ''}`); }
  }));
}

// ---- checking ----
const boxes = on => ST.map(([k, n]) => `<label class="pr-tick"><input type="checkbox" value="${k}"${on.includes(k) ? ' checked' : ''}><span><b>${n}</b><small>${BRANCH[k]}</small></span></label>`).join('');
const ticked = d => $$('.pr-ticks input:checked', d).map(i => i.value);
function askCheck() {
  const list = shown().map(x => x.it);
  dialog(`<h2>Check prices now</h2><p class="mut">Reads today's price for the ${list.length} item${list.length === 1 ? '' : 's'} in the list${list.length < items.size ? '. Clear the search and filters to check all of them' : ''}. Anyone who is signed in can do this.</p>
    <div class="pr-ticks">${boxes(plan.stores)}</div>
    <p class="mut">It goes on by itself, so you can keep working or close the website. Only items with a product at a store are read there. Checking everything takes several minutes.</p>
    <div class="foot"><button class="pill flat" data-x>Cancel</button><button class="pill ac" data-go ${list.length ? '' : 'disabled'}>Check ${list.length} item${list.length === 1 ? '' : 's'}</button></div>`, (d, close) => {
    d.classList.add('pr-dlg');
    $('[data-x]', d).addEventListener('click', close);
    d.addEventListener('change', () => { $('[data-go]', d).disabled = !ticked(d).length || !list.length; });
    $('[data-go]', d).addEventListener('click', () => { const st = ticked(d); close(); check(list, st); });
    $('[data-go]', d).focus();
  });
}
async function check(list, stores) {
  if (run || !list.length) return;
  run = { done: 0, total: 0 }; only = list.length === 1 ? list[0].plu : null;
  say(`Checking ${only ? list[0].name : `${list.length} items`} at ${stores.map(k => NAME[k]).join(', ')}…`); draw();
  try { run = await startCheck(list.map(i => i.plu), stores); } catch (e) { run = null; say(`The check did not start. ${e.message || ''}`); draw(); refresh(); return; }
  watch();
}
// Shows how a check goes, also one that someone else or the weekly schedule started
async function watch() {
  try {
    const end = await follow(run, (r, news) => {
      run = r; put(news);
      const left = r.done > 2 ? (Date.now() - Date.parse(r.created_at)) / r.done * (r.total - r.done) / 6e4 : null;
      if (r.status === 'running') say(`${r.total ? `Checking: ${r.done} of ${r.total} store pages read${left ? `, about ${Math.max(1, Math.round(left))} min left` : ''}` : 'The check is starting'}. Started by ${r.by_email === me() ? 'you' : nameOf(r.by_email)}.`);
      draw();
    });
    run = null; say(end.status === 'stopped' ? 'The check was stopped. Prices already saved stay.' : end.message || 'Done.');
  } catch (e) { run = null; say(`Lost sight of the check: ${e.message || 'no internet'}. Open this page again to see how it went.`); }
  draw();
  openSum();
}
const put = list => list.forEach(i => { const it = items.get(i.plu); if (it) { Object.keys(it).forEach(k => delete it[k]); Object.assign(it, i); } else items.set(i.plu, i); });
async function refresh() {
  try {
    const first = !loaded, [d, r] = await Promise.all([loadPrices(), running()]);
    put(d.items); plan = d.plan; loaded = true; notes.clear();
    d.comments.forEach(c => { const k = `${c.plu}|${c.field}`; notes.set(k, [...(notes.get(k) || []), c]); });
    if (first && items.size) say(`Last price check: ${when([...items.values()].map(i => i.checkedAt).filter(Boolean).sort().pop())}.`);
    if (r && !run) { run = r; only = null; watch(); }
  } catch (e) { say(`Could not load the prices. Check your internet, then open this page again. ${e.message || ''}`); }
  draw();
  openSum();
}

// ---- the weekly check ----
function nextRun() {
  const now = new Date(), [h, mi] = plan.time.split(':');
  return plan.days.map(d => { const x = new Date(now); x.setDate(x.getDate() + (d - x.getDay() + 7) % 7); x.setHours(h, mi, 0, 0); if (x <= now) x.setDate(x.getDate() + 7); return x; }).sort((a, b) => a - b)[0];
}
const planText = () => (!plan ? '' : plan.on && plan.days.length ? `Next automatic check: ${when(nextRun().toISOString())}` : 'Automatic check is off');
function editPlan() {
  dialog(`<h2>Automatic check</h2><p class="mut">Runs by itself, also when nobody has the website open. Anyone can still press Check prices now.</p>
    <label class="pr-tick"><input type="checkbox" id="pr-on"${plan.on ? ' checked' : ''}><span><b>Check every week</b></span></label>
    <div class="pr-days" role="group" aria-label="Days">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button class="chip" data-d="${d}" aria-pressed="${plan.days.includes(d)}" aria-label="${DAYS[d]}">${DAYS[d].slice(0, 3)}</button>`).join('')}<label>at <input class="field" type="time" id="pr-time" value="${plan.time}"></label></div>
    <div class="pr-ticks">${boxes(plan.stores)}</div>
    <div class="foot"><button class="pill flat" data-x>Cancel</button><button class="pill ac" data-go>Save</button></div>`, (d, close) => {
    d.classList.add('pr-dlg');
    $('[data-x]', d).addEventListener('click', close);
    $$('[data-d]', d).forEach(b => b.addEventListener('click', () => b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true')));
    const read = () => ({ on: $('#pr-on', d).checked, days: $$('[data-d][aria-pressed=true]', d).map(b => +b.dataset.d), time: $('#pr-time', d).value || '07:00', stores: ticked(d) });
    const good = () => { const p = read(); $('[data-go]', d).disabled = p.on && !(p.days.length && p.stores.length); };
    d.addEventListener('change', () => { d.dataset.changed = 1; good(); }); d.addEventListener('click', e => { if (e.target.closest('[data-d]')) d.dataset.changed = 1; good(); });
    $('[data-go]', d).addEventListener('click', async () => { const p = read(); try { await savePlan(p); plan = p; say('Automatic check saved.'); draw(); close(); } catch (e) { say(`The schedule was not saved. ${e.message || ''}`); close(); } });
  });
}

function changes() {
  dialog(`<div class="pr-top"><h2>Recent changes</h2><div class="seg-tg" role="group" aria-label="Show"><button data-w="" class="on">By people</button><button data-w="all">With price checks</button></div></div><ul class="pr-log"></ul><div class="foot"><span></span><button class="pill ac" data-x>Close</button></div>`, (d, close) => {
    d.classList.add('pr-dlg');
    const fill = all => {
      const a = [...items.values()].flatMap(it => (it.log || []).filter(e => all || e.via !== 'check').map(e => [e, it.name])).sort((x, y) => (x[0].at < y[0].at ? 1 : -1));
      $('.pr-log', d).innerHTML = a.slice(0, 200).map(([e, n]) => change(e, n)).join('') || '<li class="mut">Nobody has typed a price yet.</li>';
    };
    $$('[data-w]', d).forEach(b => b.addEventListener('click', () => { $$('[data-w]', d).forEach(o => o.classList.toggle('on', o === b)); fill(!!b.dataset.w); }));
    $('[data-x]', d).addEventListener('click', close);
    fill(false);
  });
}

async function download(btn) {
  btn.disabled = true; say('Preparing the Excel file…');
  try {
    const { priceWorkbook } = await import('./priceexport.js');
    const all = [...items.values()], last = all.map(i => i.checkedAt).filter(Boolean).sort().pop();
    const file = await priceWorkbook(all.map(it => ({ it, r: calc(it) })), {
      checkedText: when(last), stale: d => ago(d) > 7, near,
      comments: plu => Object.keys(NAME).flatMap(f => (notes.get(`${plu}|${f}`) || []).map(c => `${NAME[f]}: ${c.text}`)).join('; '),
    });
    saveFile(`Produce competitor price check ${localDay()}.xlsx`, file);
    say('Excel file saved.');
  } catch (e) { say(`The Excel file was not saved. ${e.message || ''}`); }
  btn.disabled = false;
}

export function pricesScreen(n) {
  node = n;
  n.innerHTML = topbar([['Planogram', '#/'], ['Produce Live Price']], `<button class="pill" data-changes title="Recent changes" aria-label="Recent changes">${icon('history')}<span class="pr-wide">Recent changes</span></button><button class="pill" data-xl title="Download Excel" aria-label="Download Excel">${icon('download')}<span class="pr-wide">Download Excel</span></button><button class="pill ac" data-run></button>${q('run')}`) + `
  <div class="card items prices">
    <div class="pr-tabs"><div class="seg-tg" role="group" aria-label="View"><button data-sum="">Price list</button><button data-sum="1">Summary and trends</button></div></div>
    <div class="pr-trow"><div class="pr-tiles" role="group" aria-label="Show only"></div>${q('tiles')}</div>
    <div class="it-bar">
      <label class="it-find">${icon('search')}<input type="search" id="pr-q" placeholder="Search item or PLU" aria-label="Search item or PLU" value="${esc(view.q)}"></label>
      <div class="seg-tg" role="group" aria-label="Department">${[['', 'All'], ['Fruit', 'Fruit'], ['Vegetable', 'Vegetables']].map(([v, l]) => `<button data-dept="${v}" class="${v === view.dept ? 'on' : ''}">${l}</button>`).join('')}</div>
      <select class="pill flat" id="pr-miss" aria-label="Not found at"><option value="">Not found at: any</option>${ST.map(([k, l]) => `<option value="${k}"${k === view.miss ? ' selected' : ''}>Not found at ${l}</option>`).join('')}</select>${q('miss')}
      <label class="pr-sw" title="Shows only the items converted to a price per lb. Items without a known weight are left out."><input type="checkbox" role="switch" id="pr-lb"${view.lb ? ' checked' : ''}><i></i><span data-lb></span></label>${q('lb')}
      <span class="mut pr-count" data-count></span>
      <span class="pr-plan"><button class="it-link" data-plan title="Change the automatic check"></button>${q('plan')}</span>
    </div>
    <div class="pr-prog" aria-hidden="true"><i></i></div>
    <div class="pr-say mut" role="status"></div>
    <div class="it-wrap"><table><thead><tr>${HEAD.map(([k, l]) => `<th data-s="${k}"><button><span>${l}${BRANCH[k] ? `<small>${BRANCH[k]}</small>` : ''}</span></button>${WHY[k] ? q(WHY[k]) : ''}</th>`).join('')}<th><span class="pr-th">Check</span>${q('run')}</th></tr></thead><tbody></tbody></table>
    <p class="mut pr-help">Click an item to see what it was matched to. Not sold by lb shows only the items converted to a price per lb; an item without a known weight joins them once you click it and type the weight of one. The unit is beside every price: est. means it was worked out with an average weight, unit unsure means the store doesn't say what is in the pack. Double-click a store price, or press Add, to type a price or save the product link. <span class="pr-near">≈</span> is a close match, not the exact product. Right-click an item or price to comment; a red <span class="pr-star">*</span> is an open comment. Grey prices are older than 7 days, or from a store that is no longer checked (old store).</p></div>
    <div class="ps"></div>
  </div>`;
  bindNav(n, nav);
  keepScroll($('.it-wrap', n), 'prices');
  $('.pr-say', n).textContent = said;
  draw();
  refresh();

  $('#pr-q', n).addEventListener('input', e => { view.q = e.target.value; draw(); });
  $('#pr-miss', n).addEventListener('change', e => { view.miss = e.target.value; draw(); });
  $('#pr-lb', n).addEventListener('change', e => { view.lb = e.target.checked; draw(); });
  $$('[data-dept]', n).forEach(b => b.addEventListener('click', () => { view.dept = b.dataset.dept; $$('[data-dept]', n).forEach(o => o.classList.toggle('on', o === b)); draw(); }));
  $('.pr-tiles', n).addEventListener('click', e => { const b = e.target.closest('[data-flag]'); if (b) { const f = b.dataset.flag; view.flag = view.flag === f ? '' : f; draw(); $(`[data-flag="${f}"]`, n).focus(); } });
  $('thead', n).addEventListener('click', e => { const h = e.target.closest('[data-s]'); if (!h) return; view.dir = view.sort === h.dataset.s ? -view.dir : 1; view.sort = h.dataset.s; draw(); });
  $$('[data-sum]', n).forEach(b => b.addEventListener('click', () => { view.sum = !!b.dataset.sum; draw(); openSum(); }));
  $('[data-changes]', n).addEventListener('click', changes);
  $('[data-xl]', n).addEventListener('click', e => items.size && download(e.currentTarget));
  $('[data-plan]', n).addEventListener('click', () => plan && editPlan());
  $('[data-run]', n).addEventListener('click', () => { if (run) { if (run.id) { say('Stopping…'); stopCheck(run.id).catch(e => say(`Not stopped. ${e.message || ''}`)); } } else if (items.size && plan) askCheck(); });

  const body = $('tbody', n);
  body.addEventListener('click', e => {
    const on = a => e.target.closest(`[data-${a}]`)?.dataset[a], o = on('open'), c = on('check'), k = on('note'), a = on('add'), t = on('trend');
    if (o) { if (!open.delete(o)) open.add(o); draw(); $(`[data-open="${CSS.escape(o)}"]`, n)?.focus({ preventScroll: true }); }
    else if (c) { const it = items.get(c), st = ST.map(x => x[0]).filter(k => it.stores?.[k]?.product || it.stores?.[k]?.url); if (st.length) check([it], st); else say(`${it.name} has no product at any store yet. Press Add on a store price and paste the product link.`); }
    else if (t) { pickTrend(t); view.sum = true; draw(); openSum().then(() => $('.ps-item', n)?.scrollIntoView({ block: 'nearest' })); }
    else if (k) comments(k);
    else if (a) editPrice(a);
  });
  body.addEventListener('dblclick', e => { const c = e.target.closest('td[data-e]'); if (c && !e.target.closest('a,button')) whenFree(() => editPrice(c.dataset.e)); });
  body.addEventListener('contextmenu', e => { const c = e.target.closest('[data-k]'); if (c) { e.preventDefault(); whenFree(() => comments(c.dataset.k)); } });
  body.addEventListener('keydown', e => {
    if (e.target.matches('input') && e.key === 'Enter') e.target.blur();
    if (e.target.matches('td[data-e]') && e.key === 'Enter') { e.preventDefault(); whenFree(() => editPrice(e.target.dataset.e)); }
  });
  body.addEventListener('change', async e => {
    if (e.target.id !== 'pr-start') { typedIn(e); return; }
    say('Loading the list…');
    try { await loadStart(e.target.files[0]); loaded = false; await refresh(); } catch (err) { say(`Not loaded. ${err.message || ''}`); }
  });
  body.addEventListener('focusout', () => setTimeout(() => { if (late) draw(); }));

  off = new AbortController();
  // Clicking elsewhere closes the small window. With something typed in it, it stays, and a button or link asks first.
  document.addEventListener('pointerdown', e => { if (pop && !pop.box.contains(e.target) && !touched()) closePop(false); }, { signal: off.signal });
  document.addEventListener('click', e => {
    const b = e.target.closest('button,a,input,select,label,[data-nav]');
    if (!b || !touched() || pop.box.contains(b) || b.closest('.ov')) return;
    e.preventDefault(); e.stopPropagation(); whenFree(() => b.click());
  }, { capture: true, signal: off.signal });
  return {
    dirty: () => busy > 0 || touched() || typing() || !!$('.ov .pr-dlg[data-changed]'),
    guard(go) { if (typing()) document.activeElement.blur(); /* saves it */ return touched() ? whenFree(go) : true; },
    leave() { off.abort(); closePop(false); if (node === n) node = null; },
  };
}
