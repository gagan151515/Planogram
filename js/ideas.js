import { icon } from './icons.js';
// Future ideas: things we agreed to bring in later, so they aren't forgotten.
// Each idea can have a "remind me" date; when it comes, the idea moves to "Due now"
// and the home page shows a badge. Saved with the rest of the planogram data (shared).
import { state, persist } from './data.js';
import { esc, $, $$, toast, dialog, localDay } from './util.js';
import { loadPics, picUrl, ownCode } from './sitepics.js';
import { topbar, bindNav, askSave } from './ui.js';
import { nav } from './app.js';

const inDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return localDay(d); };
const fmtDay = day => { const d = new Date(day + 'T12:00'); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); };

// Ideas Gagan already said to bring later (Dec 2026). No private details here: the code is public.
const START = [
  ['Sales data for Auto-fill', 'Put best sellers at eye level and give them more facings, using sales from the stores.', 30],
  ['Import file to prefill aisle planograms', 'Bring in all items from your file and lay them out, then take a final look before it goes live.', 14],
  ['Auto-fill: facings by sales', 'Fast sellers get more space and the top sellers sit at eye level. Needs sales data.', 30],
  ['Auto-fill: full case on the shelf', 'Enough facings to hold a full case of each item. Needs case pack sizes.', 30],
  ['Auto-fill: value to premium price order', 'Lay products out left to right from value to premium. Needs prices.', 30],
  ['Per-store setup and real store data', 'Real aisle counts, names and measurements for each store.', 30],
  ['Store view with Done tracking', 'Each store opens the endcap, sets it, and marks it done (could include a photo of the finished set).', 30],
  ['Custom web address', 'A short address for the site instead of the GitHub one.', 60],
  ['Main page redesign', 'Pick from the main-screen ideas (15 to 17).', 60],
  ['Motion "Studio" look', 'The motion-rich restyle preview. Wait until the endcap is finished.', 60],
  ['Store photos from LBoss', 'Show the LBoss product photos on the site (they need a secure link first).', 30],
  ['Monthly check and layout rules for endcaps', 'Rules for what goes where, and a monthly check against the form.', 60],
  ['Shelves by sales', 'How many shelves each category or theme gets is worked out from its share of the sales, for each store: a quarter of the sales gets a quarter of the shelves. You can still change the numbers.', 30],
  ['Google Drive connection', 'The Google Drive API lets the website use your Google Drive for you: find and read files, save new ones, make folders and share them, so you don\'t do it by hand. It can only do what you allow, and you can take that away any time. It could save a backup of every layout and planogram each night, keep the PDF of each sent endcap, show finished-endcap photos that stores drop in a folder, keep a print folder for each store, take in store and product photos, and fill a Google Sheet with what is on each shelf. Start with the nightly backup. It can run from the Google script that already sends the endcap emails.', 30],
  ['Sign in with Google (OAuth)', 'OAuth lets staff press "Sign in with Google" instead of typing a password here. Google checks who they are and the website never sees their Google password. Only people on the staff list would get in. With extra permission it could also send email from the person who is signed in, or let them pick a file from their Google Drive, but emails and imports already work without it, so start with sign-in only. Needs a Google Cloud project first.', 30],
  ['More plant-based options in the coolers', 'Give plant-based items more space in the cooler planograms, and list more of them.', 30],
  ['Monthly sales of every item', 'A new page in Products with every item and its sales bars for each month. Search egg and all eggs are added up in one chart, so you see how eggs are doing together, with each egg item below. The demo is built and can go live any time.', 30],
  ['Measuring page for real product sizes', 'Print the page, stand an item on it and read its width, height and depth in centimetres, or take a photo and send it. The real sizes then replace the estimates, so shelves hold what really fits.', 14],
  ['Move to our own LFM server', 'The website and its database run on the company\'s own server, at our own address. The pages stay the same. Someone in IT then looks after updates, security and backups, and when the server is off the website is off for all stores.', 14],
  ['Sales straight from Odoo', 'Odoo sends the sales of each store every night, so the sales card, Shelves by sales and Auto-fill always use new numbers and nobody uploads a file. Needs all six stores\' sales in Odoo first.', 14],
  ['Change categories on the website', 'Change the category or subcategory of an item in the products list, and it is saved in the monthly sales file in Google Drive too. Today it only goes one way: from the file to the website.', 7],
  ['Sales heat map for each store', 'A Heat map button on the store map colours every shelf section, from light (sells the least) to dark red (sells the most). It uses the sales of the last 2 months for each foot of shelf, so a long shelf doesn\'t look better just for being long. Point at a section to see its sales and best sellers, or click it to open the shelf. The numbers come from the monthly sales file. It can\'t show where shoppers walk, or profit, and sections with no products placed stay grey. The demo is built and can go live any time.', 7],
  ['Cooler endcaps: rank drinks by items sold', 'Auto-fill puts the items with the highest sales $ first, so on a cooler endcap 12-packs and big juice jugs come before single cans. Near the cashiers people grab singles, so there the items that sell the most pieces would go first.', 30],
  ['Pitt Meadows Dairy & drinks cooler: a planogram to raise sales', 'Put the cooler in an order that helps shoppers buy more. Suggested order, left to right if shoppers come from the meat side: chilled drinks, yogurt, cheese and dips, eggs, butter and sour cream, cream and creamers, then milk and plant-based milk. If they come from the checkout side, turn the order around. How many sections each one gets comes from the store\'s sales. Still to answer: do shoppers reach this cooler from the meat side or the checkout side?'],
];
// The measuring page to print, under its idea.
const MEASURE = '<div class="id-pics"><a href="print/measuring-page.pdf" target="_blank" rel="noopener"><img src="img/measuring-page.webp" alt="A bag of coffee standing on the measuring page">Open the page to print</a></div>';
const seed = () => START.map(([title, note, d], i) => ({ id: 'i' + (i + 1), title, note, remind: d ? inDays(d) : '', done: false, added: localDay() }));

export function ideas() {
  const S = state();
  let changed = !S.ideas;
  if (changed) S.ideas = seed();
  // Lists saved before these ideas existed get each one once. The mark keeps it away after someone deletes it.
  for (const [mark, id] of [['ideaShelves', 'i13'], ['ideaDrive', 'i14'], ['ideaGoogle', 'i15'], ['ideaPlant', 'i16'], ['ideaMonths', 'i17'], ['ideaMeasure', 'i18'], ['ideaServer', 'i19'], ['ideaOdoo', 'i20'], ['ideaCategories', 'i21'], ['ideaHeat', 'i22'], ['ideaEndUnits', 'i23'], ['ideaPittCooler', 'i24']]) {
    if (S.settings[mark]) continue;
    if (!S.ideas.some(x => x.id === id)) S.ideas.push(seed().find(x => x.id === id));
    S.settings[mark] = changed = true;
  }
  if (!S.settings.heatLive) { // it is on the store map since 2027-01-01
    const x = S.ideas.find(x => x.id === 'i22');
    if (x) x.done = true;
    S.settings.heatLive = changed = true;
  }
  if (changed) persist();
  return S.ideas;
}
export const dueCount = () => ideas().filter(x => !x.done && x.remind && x.remind <= localDay()).length;

// Pictures under an idea. They may show sales figures, so they sit locked in layouts/photos/<set>/ like the store photos;
// the key comes with a link and is saved on the idea (x.pics = "<set>.<key>"). A picture with `video` opens that video.
async function showPics(box, code) {
  try {
    const { pics } = (await loadPics(code))[0], urls = await Promise.all(pics.map(p => picUrl(code, p.file)));
    box.innerHTML = pics.map((p, i) => `<button data-pic="${i}" title="Open it bigger"><img src="${urls[i]}" alt=""><span>${esc(p.label)}</span></button>`).join('');
    $$('[data-pic]', box).forEach((b, i) => b.addEventListener('click', async () => {
      const { label, video } = pics[i];
      let url = urls[i];
      if (video) try { b.disabled = true; url = await picUrl(code, video, 'video/mp4'); } catch (e) { toast('The video could not be loaded. Try again.', 'ac'); return; } finally { b.disabled = false; }
      if (!b.isConnected) return;
      dialog(`<div class="lay-h"><h2>${esc(label)}</h2><button class="pill flat sm" data-x aria-label="Close">${icon('x')}</button></div>${video ? `<video class="lay-pic-big" src="${url}" controls autoplay muted playsinline></video>` : `<img class="lay-pic-big" src="${url}" alt="${esc(label)}">`}`, (d, close) => { d.classList.add('lay-pic-dlg'); $('[data-x]', d).addEventListener('click', close); });
    }));
  } catch (e) { box.innerHTML = '<span class="mut">The pictures could not be loaded. Reload the page to try again.</span>'; }
}

export function ideasScreen(node, route = {}) {
  node.innerHTML = topbar([['Home page', '#/'], ['Future ideas']], '') + `
  <div class="card ideas">
    <div class="id-head"><div><h2>Future ideas</h2><div class="mut">Things we agreed to bring in later. Set a date and it comes back to remind you.</div></div></div>
    <form class="id-add"><label class="t">New idea<input class="field" data-t autocomplete="off" maxlength="200"></label><label>Remind me on<input class="field" type="date" data-d></label><button class="pill ac">${icon('plus')} Add</button></form>
    <div class="id-list"></div>
  </div>`;
  bindNav(node, nav);
  $('[data-d]', node).value = inDays(30);
  const save = () => { persist(); };
  const draw = () => {
    const L = ideas(), t = localDay();
    const due = L.filter(x => !x.done && x.remind && x.remind <= t);
    const later = L.filter(x => !x.done && !(x.remind && x.remind <= t)).sort((a, b) => (a.remind || '9').localeCompare(b.remind || '9'));
    const done = L.filter(x => x.done);
    const row = x => `<div class="id-row${x.done ? ' done' : ''}" data-id="${esc(x.id)}">
      <label class="id-ck" title="${x.done ? 'Not done yet' : 'Mark as brought in'}"><input type="checkbox" data-done ${x.done ? 'checked' : ''}></label>
      <div class="id-tx"><b contenteditable="true" spellcheck="false" data-ed="title">${esc(x.title)}</b><div class="mut" contenteditable="true" spellcheck="false" data-ed="note" data-ph="Add a note">${esc(x.note || '')}</div>${x.pics ? '<div class="id-pics"></div>' : x.id === 'i18' ? MEASURE : ''}</div>
      ${x.done ? '' : `<label class="id-rm" title="Remind me on">${icon('history')}<input type="date" data-rem aria-label="Remind me on" value="${esc(x.remind || '')}"></label>`}
      <button class="hx" data-del title="Delete" aria-label="Delete ${esc(x.title)}">${icon('x')}</button></div>`;
    const group = (h, xs, cls = '') => xs.length ? `<div class="id-g ${cls}"><div class="id-gh">${h}<span class="tag">${xs.length}</span></div>${xs.map(row).join('')}</div>` : '';
    $('.id-list', node).innerHTML = group(`${icon('history')} Due now`, due, 'due') + group('Later', later) + group('Brought in', done, 'dn') || '<div class="mut">No ideas yet. Type one above and pick a date. On that day it shows as due on the home page.</div>';
    $$('.id-row', node).forEach(r => {
      const x = L.find(i => i.id === r.dataset.id);
      if (x.pics) showPics($('.id-pics', r), x.pics);
      $('[data-done]', r).addEventListener('change', e => { x.done = e.target.checked; save(); draw(); });
      const rem = $('[data-rem]', r); if (rem) rem.addEventListener('change', () => { x.remind = rem.value; save(); draw(); });
      $('[data-del]', r).addEventListener('click', () => { L.splice(L.indexOf(x), 1); save(); draw(); toast('Idea deleted'); });
      $$('[data-ed]', r).forEach(ed => {
        ed.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ed.blur(); } });
        ed.addEventListener('blur', () => { const v = ed.textContent.trim(); if (ed.dataset.ed === 'title' && !v) { ed.textContent = x.title; return; } if (v !== (x[ed.dataset.ed] || '')) { x[ed.dataset.ed] = v; save(); } });
      });
    });
  };
  const add = () => {
    const t = $('[data-t]', node).value.trim(); if (!t) return;
    ideas().unshift({ id: 'i' + Date.now(), title: t, note: '', remind: $('[data-d]', node).value || '', done: false, added: localDay() });
    $('[data-t]', node).value = ''; save(); draw();
  };
  $('.id-add', node).addEventListener('submit', e => { e.preventDefault(); add(); });
  draw();
  if (route.pics) loadPics(route.pics).then(([{ idea }]) => {
    const x = ideas().find(i => i.id === idea);
    if (!x) { toast('The idea these pictures belong to was deleted', 'ac'); return; }
    if (x.pics !== route.pics) { x.pics = route.pics; save(); draw(); }
    $(`[data-id="${idea}"]`, node).scrollIntoView({ block: 'center' });
    toast('The pictures are in');
  }).catch(() => toast('That link does not hold pictures', 'ac'));
  else for (const [set, id] of [['ideas1', 'i13'], ['ideas2', 'i17'], ['ideas3', 'i14'], ['ideas4', 'i15'], ['ideas5', 'i19'], ['ideas6', 'i20'], ['ideas7', 'i22']]) {
    const x = ideas().find(i => i.id === id);
    if (x && !x.pics) ownCode(set).then(code => { if (code) { x.pics = code; save(); draw(); } });
  }
  const typing = () => { const a = document.activeElement, x = a.dataset.ed && ideas().find(i => i.id === a.closest('.id-row').dataset.id); return !!x && a.textContent.trim() !== (x[a.dataset.ed] || ''); };
  const fresh = () => !!$('[data-t]', node).value.trim();
  return {
    dirty: () => fresh() || typing(),
    guard(go) {
      if (typing()) document.activeElement.blur(); // saves it
      if (!fresh()) return true;
      askSave('your new idea', add, () => { $('[data-t]', node).value = ''; }, go);
      return false;
    },
  };
}
