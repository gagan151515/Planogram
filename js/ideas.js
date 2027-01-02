import { icon } from './icons.js';
// Future ideas: things we agreed to bring in later, so they aren't forgotten.
// Each idea can have a "remind me" date; when it comes, the card turns red.
// Saved with the rest of the planogram data (shared).
import { state, persist } from './data.js';
import { esc, $, $$, toast, dialog, localDay } from './util.js';
import { loadPics, picUrl, ownCode } from './sitepics.js';
import { can, EDIT } from './access.js';
import { topbar, bindNav, askSave } from './ui.js';
import { nav } from './app.js';
import { COLS, colOf, place } from './board.js';

const inDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return localDay(d); };
const fmtDay = day => { const d = new Date(day + 'T12:00'); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(day.slice(0, 4) === localDay().slice(0, 4) ? {} : { year: 'numeric' }) }); };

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
  ['User types: who can see what', 'A Users page that only the owner sees. Press Add a person, type their email and a first password, pick their type, and they can log in right away. Planner: planograms and endcaps to work on, products and sales reports to look at. Grocery team: products and sales reports. Produce team: only Produce Live Price. Store manager: looks at the planograms of their own store, without sales and without changing anything. Any line can be changed for one person. People who log in today keep full access until they are changed. Needs a one-time setup in Supabase. The figures in the pictures are made up.', 7],
];
// Pictures anyone may see (made-up figures), by idea. The others are locked, see showPics.
const OPEN = {
  i25: [['users-7-add.webp', 'Video: add a person', 'users-add.mp4'], ['users-1-owner.webp', 'Owner'], ['users-2-planner.webp', 'Planner'], ['users-3-grocery-team.webp', 'Grocery team'], ['users-4-produce-team.webp', 'Produce team'], ['users-5-store-manager-map.webp', 'Store manager'], ['users-6-store-manager-shelf.webp', 'Store manager, one aisle']]
    .map(([file, label, video]) => ({ file, label, video })),
};
// The measuring page to print, under its idea.
const MEASURE = '<div class="id-pics"><a href="print/measuring-page.pdf" target="_blank" rel="noopener"><img src="img/measuring-page.webp" alt="A bag of coffee standing on the measuring page">Open the page to print</a></div>';
const seed = () => START.map(([title, note, d], i) => ({ id: 'i' + (i + 1), title, note, remind: d ? inDays(d) : '', done: false, added: localDay() }));

export function ideas() {
  const S = state();
  let changed = !S.ideas;
  if (changed) S.ideas = seed();
  // Lists saved before these ideas existed get each one once. The mark keeps it away after someone deletes it.
  for (const [mark, id] of [['ideaShelves', 'i13'], ['ideaDrive', 'i14'], ['ideaGoogle', 'i15'], ['ideaPlant', 'i16'], ['ideaMonths', 'i17'], ['ideaMeasure', 'i18'], ['ideaServer', 'i19'], ['ideaOdoo', 'i20'], ['ideaCategories', 'i21'], ['ideaHeat', 'i22'], ['ideaEndUnits', 'i23'], ['ideaPittCooler', 'i24'], ['ideaUsers', 'i25']]) {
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

// How many ideas are due, for the menu (js/rail.js).
export const dueCount = () => ideas().filter(x => !x.done && x.remind && x.remind <= localDay()).length;

// Pictures under an idea. They may show sales figures, so they sit locked in layouts/photos/<set>/ like the store photos;
// the key comes with a link and is saved on the idea (x.pics = "<set>.<key>"). A picture with `video` opens that video.
async function showPics(box, code, open) {
  const at = (file, type) => open ? `img/ideas/${file}` : picUrl(code, file, type);
  try {
    const pics = open || (await loadPics(code))[0].pics, urls = await Promise.all(pics.map(p => at(p.file)));
    box.innerHTML = pics.map((p, i) => `<button data-pic="${i}" title="Open it bigger"><img src="${urls[i]}" alt=""><span>${esc(p.label)}</span></button>`).join('');
    $$('[data-pic]', box).forEach((b, i) => b.addEventListener('click', async () => {
      const { label, video } = pics[i];
      let url = urls[i];
      if (video) try { b.disabled = true; url = await at(video, 'video/mp4'); } catch (e) { toast('The video could not be loaded. Try again.', 'ac'); return; } finally { b.disabled = false; }
      if (!b.isConnected) return;
      dialog(`<div class="lay-h"><h2>${esc(label)}</h2><button class="pill flat sm" data-x aria-label="Close">${icon('x')}</button></div>${video ? `<video class="lay-pic-big" src="${url}" controls autoplay muted playsinline></video>` : `<img class="lay-pic-big" src="${url}" alt="${esc(label)}">`}`, (d, close) => { d.classList.add('lay-pic-dlg'); $('[data-x]', d).addEventListener('click', close); });
    }));
  } catch (e) { box.innerHTML = '<span class="mut">The pictures could not be loaded. Reload the page to try again.</span>'; }
}

const left = x => Math.round((new Date(x.remind + 'T12:00') - new Date(localDay() + 'T12:00')) / 864e5);
const soon = x => !x.done && !!x.remind && left(x) <= 7;
function when(x) {
  if (x.done) return `${icon('check')} ${x.doneOn ? fmtDay(x.doneOn) : 'Done'}`;
  if (!x.remind) return '';
  const n = left(x);
  return n <= 0 ? 'Due now' : n <= 7 ? `Due in ${n} day${n > 1 ? 's' : ''}, ${fmtDay(x.remind)}` : fmtDay(x.remind);
}

// A board with four columns. Drag a card to another column or to another place, or open it and pick the column there.
export function ideasScreen(node, route = {}) {
  node.innerHTML = topbar([['Home page', '#/'], ['Future ideas']], '') + `
  <div class="ib">
    <div class="ib-h"><h1>What comes next</h1>
      <form class="ib-add">${icon('flask-conical')}<input data-t autocomplete="off" maxlength="200" placeholder="Write a new idea" aria-label="New idea"><label>Remind me on <input type="date" data-d></label><button class="pill ac">Add</button></form></div>
    <div class="ib-b">${COLS.map(([k, name]) => `<section class="ib-col ${k}" data-col="${k}" aria-label="${name}"><h2><i></i>${name}<small></small></h2><div class="ib-l"></div></section>`).join('')}</div>
  </div>`;
  bindNav(node, nav);
  $('[data-d]', node).value = inDays(30);
  const save = () => { persist(); };
  const find = id => ideas().find(x => x.id === id);
  const face = x => `<b>${esc(x.title)}</b>${x.note ? `<p>${esc(x.note)}</p>` : ''}${when(x) ? `<small>${when(x)}</small>` : ''}`;
  const draw = () => {
    const L = ideas(), t = localDay();
    $$('.ib-col', node).forEach(c => { // the cards are not <button>s: Firefox can't drag those
      const xs = L.filter(x => colOf(x, t) === c.dataset.col);
      $('small', c).textContent = xs.length;
      $('.ib-l', c).innerHTML = xs.map(x => `<div class="ib-c${soon(x) ? ' hot' : ''}" role="button" tabindex="0" draggable="true" data-id="${esc(x.id)}">${face(x)}</div>`).join('');
    });
  };

  // While a card is dragged it already sits where it would land.
  const board = $('.ib-b', node);
  let drag = null;
  board.addEventListener('dragstart', e => {
    drag = e.target.closest('.ib-c');
    if (!drag) return;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', drag.dataset.id);
    requestAnimationFrame(() => drag && drag.classList.add('drag')); // after the browser took its picture of the card
  });
  board.addEventListener('dragover', e => {
    const col = e.target.closest('.ib-col');
    if (!drag || !col) return;
    e.preventDefault();
    const below = $$('.ib-c', col).find(c => c !== drag && e.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2) || null, list = $('.ib-l', col);
    if (drag.parentNode !== list || (drag.nextElementSibling !== below)) list.insertBefore(drag, below);
    $$('.ib-col', board).forEach(c => c.classList.toggle('on', c === col));
  });
  board.addEventListener('drop', e => {
    const col = e.target.closest('.ib-col');
    if (!drag || !col) return;
    e.preventDefault();
    const x = find(drag.dataset.id), next = drag.nextElementSibling;
    if (x) { place(ideas(), x, col.dataset.col, next && find(next.dataset.id), localDay()); save(); }
  });
  board.addEventListener('dragend', () => { drag = null; $$('.ib-col', board).forEach(c => c.classList.remove('on')); draw(); });

  const open = x => dialog(`<div class="lay-h"><h2>Idea</h2><button class="pill flat sm" data-x aria-label="Close">${icon('x')}</button></div>
    <label class="t">Name<input class="field" data-ed="title" maxlength="200" value="${esc(x.title)}"></label>
    <label class="t">Note<textarea class="field" data-ed="note" rows="6">${esc(x.note || '')}</textarea></label>
    <div class="ib-two"><label class="t">Column<select class="field" data-to>${COLS.map(([k, name]) => `<option value="${k}"${colOf(x, localDay()) === k ? ' selected' : ''}>${name}</option>`).join('')}</select></label>
    <label class="t">Remind me on<input class="field" type="date" data-rem value="${esc(x.remind || '')}"></label></div>
    ${x.pics || OPEN[x.id] ? '<div class="id-pics"></div>' : x.id === 'i18' ? MEASURE : ''}
    <div class="ib-ft"><button class="pill danger" data-del>${icon('trash-2')} Delete</button><button class="pill ac" data-x>Done</button></div>`, (d, close) => {
    d.classList.add('ib-dlg');
    if (!can('ideas', EDIT)) { $$('input,textarea,select', d).forEach(f => { f.disabled = true; }); $('[data-del]', d).hidden = true; }
    if (x.pics || OPEN[x.id]) showPics($('.id-pics', d), x.pics, OPEN[x.id]);
    $$('[data-x]', d).forEach(b => b.addEventListener('click', close));
    $$('[data-ed]', d).forEach(ed => ed.addEventListener('input', () => {
      const v = ed.value.trim(), card = $(`[data-id="${CSS.escape(x.id)}"]`, node);
      if (!v && ed.dataset.ed === 'title') return; // an idea keeps its last name
      x[ed.dataset.ed] = v; save();
      if (card) card.innerHTML = face(x);
    }));
    $('[data-to]', d).addEventListener('change', e => { place(ideas(), x, e.target.value, undefined, localDay()); save(); draw(); });
    $('[data-rem]', d).addEventListener('change', e => { x.remind = e.target.value; save(); draw(); $('[data-to]', d).value = colOf(x, localDay()); });
    $('[data-del]', d).addEventListener('click', () => { const L = ideas(); L.splice(L.indexOf(x), 1); save(); draw(); close(); toast('Idea deleted'); });
  });
  board.addEventListener('click', e => { const c = e.target.closest('.ib-c'), x = c && find(c.dataset.id); if (x) open(x); });
  board.addEventListener('keydown', e => { if (e.target.matches('.ib-c') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.target.click(); } });

  const add = () => {
    const t = $('[data-t]', node).value.trim(); if (!t) return;
    const x = { id: 'i' + Date.now(), title: t, note: '', remind: $('[data-d]', node).value || '', done: false, added: localDay() };
    ideas().unshift(x);
    $('[data-t]', node).value = ''; save(); draw();
    toast(`Added to ${COLS.find(c => c[0] === colOf(x, localDay()))[1]} ✓`);
  };
  $('.ib-add', node).addEventListener('submit', e => { e.preventDefault(); add(); });
  draw();
  if (route.pics) loadPics(route.pics).then(([{ idea }]) => {
    const x = find(idea);
    if (!x) { toast('The idea these pictures belong to was deleted', 'ac'); return; }
    if (x.pics !== route.pics) { x.pics = route.pics; save(); draw(); }
    open(x);
    toast('The pictures are in');
  }).catch(() => toast('That link does not hold pictures', 'ac'));
  else for (const [set, id] of [['ideas1', 'i13'], ['ideas2', 'i17'], ['ideas3', 'i14'], ['ideas4', 'i15'], ['ideas5', 'i19'], ['ideas6', 'i20'], ['ideas7', 'i22']]) {
    const x = find(id);
    if (x && !x.pics) ownCode(set).then(code => { if (code) { x.pics = code; save(); } });
  }
  const fresh = () => !!$('[data-t]', node).value.trim();
  return {
    dirty: fresh,
    guard(go) {
      if (!fresh()) return true;
      askSave('your new idea', add, () => { $('[data-t]', node).value = ''; }, go);
      return false;
    },
  };
}
