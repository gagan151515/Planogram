// The products list (js/items.js, sent once a day by the Google script) as products for the planograms:
// which category goes in which fixture, a brand, a shelf size worked out from the pack size, and a drawn pack
// for items without a photo. No DOM here.
import { estimateDims } from './formsheet.js';
import { factsOf } from './products.js';
import { GOODS } from './plan.js';

export const COOLER = ['Chilled Dairy', 'Chilled (Non-Dairy)'];
const FROZEN = ['Frozen'];
// What each part of the store offers in its product list. Dry shelves (DRY) take every category that isn't cold,
// so a new category in the list shows up there.
export const FITS = {
  cooler: COOLER,
  frozen: FROZEN,
  produce: ['Produce'], // GUESS at its name: the products list has no fruit and vegetables yet
  cold: [...COOLER, ...FROZEN], // one wall with both chilled and frozen doors
  drinks: ['Beverage', ...COOLER], // a cooler endcap: of Beverage only the DRINKS
};
// Drinks that don't need a cooler but are sold cold too. GUESS at which: not coffee, tea and purees.
const DRINKS = { 'Carbonated Beverage': 'Pop & soda', 'Non Carbonated Beverage': 'Juice & other drinks', Water: 'Water' };
export const DRINK_CATS = Object.entries(DRINKS).map(([sub, label]) => ({ key: `Beverage|${sub}`, label, has: p => p.cat === 'Beverage' && p.sub === sub }));
const LAST = [...COOLER, 'Frozen', 'Uncategorized']; // after the dry categories on an aisle
export const HIDE = /^Bottle Return$/;

// Categories the planner used before the products list was connected, in the list's own words.
export const FROM_OLD = {
  pasta: 'Pasta, Noodles & Grains', canned: 'Canned, Dried & Pickled', sauces: 'Condiment', oils: 'Oil, Vinegar & Cooking Wine',
  breakfast: 'Breakfast', snacks: 'Snacks Plain & Salty', sweets: 'Snacks Sweet', drinks: 'Beverage',
};
const ICONS = {
  'Pasta, Noodles & Grains': 'wheat', 'Canned, Dried & Pickled': 'soup', Condiment: 'flame', 'Oil, Vinegar & Cooking Wine': 'droplet',
  Breakfast: 'croissant', 'Snacks Plain & Salty': 'popcorn', 'Snacks Sweet': 'cookie', Beverage: 'cup-soda', Frozen: 'snowflake', 'Chilled Dairy': 'snowflake', 'Chilled (Non-Dairy)': 'snowflake',
};

export const fits = (p, scope) => (scope === 'drinks' && p.cat === 'Beverage' ? Object.hasOwn(DRINKS, p.sub) : scope === 'dry' ? !FITS.cold.includes(p.cat) : !FITS[scope] || FITS[scope].includes(p.cat));
export const SCOPE_NAME = { cooler: 'cooler items', drinks: 'cooler items and drinks', frozen: 'freezer items', cold: 'cooler and freezer items', dry: 'dry items', produce: 'produce items' };

// A store carries an item if it sold any in the last 2 months. An item that isn't in the products list has no sales anywhere.
export const carried = (p, store) => !!p.units && p.units[store] > 0;
export const carriedAny = p => !!p.units && p.units.some(n => n > 0);

// The category of a product on a shelf, in the words of the choices over the product list. fine: its subcategory on a dry shelf too.
const subName = (sub, cat) => (sub === 'Beverage' && cat !== sub ? 'Chilled drinks' : sub);
// For where the whole name doesn't fit.
const SHORT = { 'Milk & Cream': 'Milk', 'Yogurt & Yogurt Drinks': 'Yogurt', 'Dip, Spread & Sauce': 'Dips', 'Dairy Alternatives': 'Dairy alt.', 'Meat Alternatives & Tofu': 'Tofu', 'Pasta & Noodles & Wraps': 'Noodles', 'Prepared Meal': 'Meals', 'Other Chilled Dairy': 'Other dairy', 'Chilled drinks': 'Drinks', 'Vegetable & Fruit': 'Veg & fruit', 'Baked Goods & Waffles': 'Waffles', 'Canned, Dried & Pickled': 'Canned', 'Pasta, Noodles & Grains': 'Pasta', 'Oil, Vinegar & Cooking Wine': 'Oil', 'Snacks Plain & Salty': 'Salty', 'Snacks Sweet': 'Sweets' };
export const short = n => SHORT[n] || n;
export const kindOf = (p, fine) => ((fine || FITS.cold.includes(p.cat)) && p.sub ? subName(p.sub, p.cat) : p.cat);

// What can be picked for a fixture: a cooler or a fridge never holds dry items, and only those can be for produce.
export const goodsFor = kind => Object.entries(GOODS).filter(([g]) => g !== (kind === 'aisle' ? 'produce' : 'dry'));

// Which part of the store a fixture is. kind: aisle, cooler, multideck, end or coldcap. A freezer is one by its look
// or its name, a cooler door also by its temperature. zones: the temperature of each door.
// goods: picked by hand on the shelf or its layout, and wins over all of that.
export function scopeOf({ kind, look = '', name = '', zones = [], goods }) {
  if (Object.hasOwn(GOODS, goods || '')) return goods;
  if (kind === 'coldcap') return 'drinks';
  if (look === 'freezer' || kind !== 'end' && look !== 'shelves' && /freezer|frozen/i.test(name)) return 'frozen';
  if ((kind === 'cooler' || kind === 'multideck') && /produce/i.test(name)) return 'produce';
  if (kind !== 'cooler') return kind === 'multideck' ? 'cooler' : 'dry';
  const iced = zones.filter(z => z === 'Frozen').length;
  return !iced ? 'cooler' : iced === zones.length ? 'frozen' : 'cold';
}

// The choices above the product list. A cooler or freezer shows its subcategories straight away; an aisle shows the main
// categories, and the subcategories of the one that is picked. [{ key, label, icon, n, has(p) }]
export function choices(products, scope, cat) {
  const list = products.filter(p => fits(p, scope)), count = (key, of) => { const m = new Map(); of.forEach(p => { const k = key(p); if (k) m.set(k, (m.get(k) || 0) + 1); }); return [...m]; };
  const subs = (of, c) => count(p => p.sub, of.filter(p => p.cat === c)).sort((a, b) => /^Other/.test(a[0]) - /^Other/.test(b[0]) || b[1] - a[1])
    .map(([s, n]) => ({ key: `${c}|${s}`, label: scope === 'drinks' && c === 'Beverage' ? DRINKS[s] : subName(s, c), icon: '', n, has: p => p.cat === c && p.sub === s }));
  const main = (c, n) => ({ key: c, label: c, icon: ICONS[c] || 'shopping-bag', n, has: p => p.cat === c });
  const all = { key: 'all', label: scope ? `All ${SCOPE_NAME[scope]}` : 'All', icon: FITS[scope] ? 'snowflake' : 'shopping-bag', n: list.length, has: () => true };
  if (['cooler', 'frozen', 'cold', 'drinks'].includes(scope)) return [all, ...FITS[scope].flatMap(c => subs(list, c))];
  const mains = count(p => p.cat, list).sort((a, b) => LAST.indexOf(a[0]) - LAST.indexOf(b[0]) || b[1] - a[1]).map(([c, n]) => main(c, n));
  const open = mains.findIndex(m => cat === m.key || String(cat).startsWith(m.key + '|'));
  if (open >= 0) { const s = subs(list, mains[open].key); if (s.length > 1) mains.splice(open + 1, 0, ...s.map(x => ({ ...x, sub: true }))); }
  return [all, ...mains];
}

// ---------- brand ----------
// The list has no brand column: take the words that many names start with ("Island Farms", "Silk").
export function brandsOf(names) {
  const next = new Map(); // start of a name -> how many names have it, and the words that follow
  const words = s => s.replace(/\s*\(.*$/, '').split(' ');
  names.forEach(n => { const w = words(n); for (let k = 1; k <= Math.min(4, w.length); k++) { const key = w.slice(0, k).join(' ').toLowerCase(); const e = next.get(key) || { n: 0, after: new Set() }; e.n++; if (w[k]) e.after.add(w[k].toLowerCase()); next.set(key, e); } });
  return name => {
    const w = words(name);
    let k = 1;
    while (k < Math.min(4, w.length - 1)) {
      const at = next.get(w.slice(0, k).join(' ').toLowerCase()), on = next.get(w.slice(0, k + 1).join(' ').toLowerCase());
      if (!at || !on) break; // a name that is not in the list
      const joins = /^(&|and|of|the|de|la)$/i, small = joins.test(w[k]) || joins.test(w[k - 1]);
      // go on while (nearly) every name that starts like this has the same next word
      if (small || (at.n > 2 && on.n / at.n >= .75) || (on.n > 3 && at.after.size <= at.n * .2)) k++; else break;
    }
    return w.slice(0, k).join(' ');
  };
}

// ---------- size on the shelf ----------
// For items that are not in data/goods.json. GUESS, all of it: worked out from the pack size and the kind of product, until someone types the real size.
const cm = v => Math.round(v * 10) / 10;
export function packOf(name, cat = '', sub = '') {
  const t = (name.match(/\(([^()]*)\)\s*$/) || ['', ''])[1].toLowerCase(), n = name.toLowerCase();
  const m = t.match(/([\d.]+)\s*(kg|g|ml|l|lb|oz)\b/), ct = +(t.match(/(\d+)\s*(?:ct|pk|pack)\b/) || [])[1] || 1;
  const each = m ? +m[1] * { kg: 1000, l: 1000, g: 1, ml: 1, lb: 454, oz: 28.4 }[m[2]] : 0; // g or ml of one piece
  const liquid = !!m && /^(ml|l)$/.test(m[2]), cold = COOLER.includes(cat);
  const out = (kind, w, h) => ({ kind, w: cm(Math.min(40, Math.max(4, w))), h: cm(Math.min(38, Math.max(3, h))) });
  const block = g => { const w = Math.cbrt((g || 300) / .275); return out('block', w, w * .55); };
  const flat = g => { const w = Math.cbrt((g || 300) * 1.4 / .275); return out('pouch', w, w * 1.1); };
  const tub = g => { const w = Math.cbrt((g || 450) * 1.95); return out('tub', w, w * .85); };
  const bottle = v => { const w = Math.cbrt((v || 500) / 1.66); return out('bottle', w, w * 3.1); };
  const cans = () => { const across = ct > 1 ? Math.min(6, Math.ceil(ct / 2)) : 1; return out('can', 6.6 * across, each && each < 300 ? 11 : each > 400 ? 16 : 12.2); };
  const carton = v => {
    if (ct > 1) return out('block', 5 * Math.min(4, Math.ceil(ct / 2)), v > 300 ? 15 : 12);
    if (v >= 3000) return out('jug', 15.5, 26);
    if (/\bjug\b/.test(n) && v >= 1500) return out('jug', 11, 25);
    if (v >= 1400) return out('carton', 9.6, 24.5);
    if (v >= 900) return out('carton', 7.2, 23.5);
    return v >= 350 ? out('carton', 7.2, 14.5) : out('carton', 5.7, 12);
  };
  if (cold) {
    if (sub === 'Eggs') return out('eggs', ct <= 6 ? 15.5 : ct <= 10 ? 25 : 30, ct > 18 ? 12 : 7);
    if (/\bbutter\b/.test(n) && !/butter ?milk|peanut|almond/.test(n)) return block(each);
    if (/yogh?urt|sour cream|cottage|quark|hummus|\bdip\b|tzatziki|kefir|yop\b/.test(n) || /^(Yogurt|Dip)/.test(sub)) {
      if (ct > 1 && each <= 200) return out('cups', 6.5 * Math.min(4, Math.ceil(ct / 2)), 7);
      if (/drink|kefir|yop\b|smoothie|lassi|ayran/.test(n) && liquid || liquid && each >= 900) return each >= 900 ? carton(each) : bottle(each);
      return tub(each);
    }
    if (/^(Milk|Dairy Alt|Juice|Other Chilled Dairy)/.test(sub) && liquid) return carton(each);
    if (sub === 'Beverage') return liquid && (each <= 360 || ct > 1) ? cans() : each >= 1400 ? carton(each) : bottle(each);
    if (sub === 'Dressing') return bottle(each);
    if (sub === 'Cheese') return /shred|grated|slice|string|curd|bocconcini/.test(n) ? flat(each * ct) : block(each * ct);
    if (/tofu/.test(n)) return block(each * ct);
    if (liquid) return bottle(each);
    return flat(each * ct);
  }
  if (cat === 'Frozen' && liquid && ct === 1) return each >= 250 ? tub(each) : flat(each); // ice cream, popsicles
  if (cat === 'Beverage' && liquid && each <= 360) return cans();
  if (ct > 1) { const d = estimateDims(`${each * ct} ${liquid ? 'ml' : 'g'}`, 1); return out('block', each ? d.w : 14, each ? d.h : 14); }
  if (cat === 'Canned, Dried & Pickled' && liquid && each <= 900) { const w = Math.cbrt((each || 400) / .98); return out('can', w, w * 1.4); }
  const d = estimateDims(m ? `${m[1]} ${m[2]}` : '', null);
  return out(liquid ? 'bottle' : /^Snacks/.test(cat) || cat === 'Frozen' ? 'pouch' : 'block', d.w, d.h);
}

// The size to use: from data/goods.json, else worked out. d = depth, front to back. est: not the measured size of this pack.
export function sizeOf(plu, name, cat, sub) {
  const pack = packOf(name, cat, sub), f = factsOf(plu);
  return f && f.w ? { ...pack, w: f.w, h: f.h, d: f.d, est: f.how !== 'r' } : { ...pack, est: true };
}
// How many units one facing holds: stacked, and one behind the other on a shelf this deep. null if the depth isn't known.
export const unitsDeep = (p, depth) => (p.d && depth ? Math.max(1, Math.floor((depth + .01) / p.d)) : null);

// ---------- rows of the list -> products ----------
export const goodId = plu => 'u' + plu;
// avg: the sales $ of an item in an average store, over the stores that sold it (rows: units in r[4], sales $ in r[5]).
export const avgOf = (units, money) => { const on = units.flatMap((u, i) => (u > 0 ? [money ? money[i] : u] : [])); return on.length ? on.reduce((a, b) => a + b, 0) / on.length : 0; };
// known: id -> product already offered on planograms, by PLU (they keep their id, photo and size).
export function toProducts(items, known = () => null) {
  const rows = items.filter(r => r[0] && r[1] && !HIDE.test(r[2])), brand = brandsOf(rows.map(r => r[1])), alike = {};
  rows.forEach(r => { const avg = avgOf(r[4], r[5]); if (avg > 0) (alike[r[2] + '|' + r[3]] ||= []).push(avg); });
  Object.values(alike).forEach(l => l.sort((a, b) => a - b));
  return rows.map(([plu, name, cat, sub, units, money]) => {
    const old = known(plu), avg = avgOf(units, money), near = alike[cat + '|' + sub] || [];
    const sales = { units, avg, top: near.length - near.lastIndexOf(avg) <= Math.ceil(near.length / 10) }; // top: in the best 10% of its subcategory, at least one. These get 2 facings
    if (old) return { id: old.id, cat, sub, ...sales, plu };
    return { id: goodId(plu), plu, name, brand: brand(name), cat, sub, ...sales, ...sizeOf(plu, name, cat, sub) };
  });
}

// ---------- drawn pack ----------
const INK = ['#8A2A2A', '#2F5D50', '#2B4C7E', '#8A5A14', '#5B3E77', '#1F6F78', '#A2432A', '#4B6A2B', '#7A2E57', '#3E4A5C'];
const xml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function wrap(text, room, most) {
  const lines = [''];
  text.split(/\s+/).forEach(w => { const l = lines[lines.length - 1]; if (!l) lines[lines.length - 1] = w; else if ((l + ' ' + w).length <= room) lines[lines.length - 1] += ' ' + w; else lines.push(w); });
  if (lines.length > most) { lines.length = most; lines[most - 1] = lines[most - 1].slice(0, Math.max(1, room - 1)) + '…'; }
  return lines;
}
// A plain pack in the brand's colour with its name on it, at the product's own proportions.
export function drawPack(p) {
  const W = p.w * 10, H = p.h * 10, brand = p.brand || '';
  const ink = INK[[...brand].reduce((t, c) => (t * 31 + c.charCodeAt(0)) >>> 0, 7) % INK.length];
  const size = (p.name.match(/\(([^()]*)\)\s*$/) || ['', ''])[1];
  const what = p.name.replace(/\s*\([^()]*\)\s*$/, '').slice(brand.length).trim();
  const line = 'stroke="#00000033" stroke-width="1.5"', white = '#FBF8F1';
  let art, top = 0, bottom = H, x0 = 0, x1 = W; // where the label goes
  if (p.kind === 'carton') { top = Math.min(H * .2, W * .45); art = `<path d="M1 ${top}L${W * .14} ${top * .35}V2H${W * .86}V${top * .35}L${W - 1} ${top}V${H - 1}H1Z" fill="${white}" ${line}/><path d="M1 ${top}H${W - 1}" ${line}/>`; }
  else if (p.kind === 'jug') { top = H * .24; art = `<rect x="${W * .3}" y="1" width="${W * .3}" height="${H * .08}" rx="3" fill="${ink}"/><path d="M${W * .33} ${H * .08}H${W * .57}L${W * .9} ${H * .16}Q${W - 1} ${H * .19} ${W - 1} ${H * .28}V${H - 8}Q${W - 1} ${H - 1} ${W - 8} ${H - 1}H8Q1 ${H - 1} 1 ${H - 8}V${H * .26}Q1 ${H * .19} ${W * .1} ${H * .16}Z" fill="${white}" ${line}/><rect x="${W * .72}" y="${H * .19}" width="${W * .14}" height="${H * .2}" rx="${W * .06}" fill="#00000022"/>`; x1 = W; top = H * .42; }
  else if (p.kind === 'bottle') { top = H * .36; art = `<rect x="${W * .33}" y="1" width="${W * .34}" height="${H * .07}" rx="2" fill="${ink}"/><path d="M${W * .36} ${H * .07}H${W * .64}V${H * .16}Q${W - 1} ${H * .24} ${W - 1} ${H * .34}V${H - 8}Q${W - 1} ${H - 1} ${W - 8} ${H - 1}H8Q1 ${H - 1} 1 ${H - 8}V${H * .34}Q1 ${H * .24} ${W * .36} ${H * .16}Z" fill="${white}" ${line}/>`; bottom = H * .92; }
  else if (p.kind === 'tub' || p.kind === 'cups') { top = H * .16; const n = p.kind === 'cups' ? Math.max(1, Math.round(p.w / 6.5)) : 1, w = W / n; art = Array.from({ length: n }, (_, i) => `<path d="M${i * w + 3} ${H * .1}H${(i + 1) * w - 3}L${(i + 1) * w - w * .09} ${H - 1}H${i * w + w * .09}Z" fill="${white}" ${line}/><rect x="${i * w + 1}" y="1" width="${w - 2}" height="${H * .13}" rx="3" fill="${ink}"/>`).join(''); x0 = W * .07; x1 = W * .93; }
  else if (p.kind === 'can') { const n = Math.max(1, Math.round(p.w / 6.6)), w = p.w > 12 ? W / n : W, c = p.w > 12 ? n : 1; top = H * .07; bottom = H * .95; art = Array.from({ length: c }, (_, i) => `<rect x="${i * w + 1}" y="1" width="${w - 2}" height="${H - 2}" rx="${w * .1}" fill="#C9CCD0" ${line}/><rect x="${i * w + 1}" y="${H * .06}" width="${w - 2}" height="${H * .89}" fill="${white}"/>`).join(''); }
  else if (p.kind === 'eggs') { const n = Math.max(2, Math.round(p.w / 5)), w = W / n; top = H * .3; art = `<path d="M1 ${H * .3}${Array.from({ length: n }, () => `q${w / 2} ${-H * .55} ${w - 2 / n} 0`).join('')}V${H - 1}H1Z" fill="${white}" ${line}/>`; }
  else if (p.kind === 'pouch') { top = H * .08; art = `<path d="M1 1H${W - 1}V${H - 1}H1Z" fill="${white}" ${line}/><path d="M1 ${H * .07}H${W - 1}" stroke="${ink}" stroke-width="${H * .03}" stroke-dasharray="3 2"/>`; }
  else art = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" fill="${white}" ${line}/>`;
  // label: a band with the brand, then what it is, then the pack size
  const lw = x1 - x0, lh = bottom - top, mid = (x0 + x1) / 2;
  let fs = Math.max(7, Math.min(13, lw / 7, lh / 4)), step, rows, name, band, text;
  for (;; fs -= .5) { // smaller letters until the whole name fits
    const room = Math.max(4, Math.floor((lw - 6) / (fs * .56)));
    step = fs * 1.12; rows = Math.max(1, Math.floor((lh - 4) / step));
    name = brand && what ? wrap(brand, room, rows > 3 ? 2 : 1) : []; band = name.length * step + (name.length ? 4 : 0);
    text = wrap(what || p.name, room, Math.max(1, rows - name.length - (size && rows - name.length > 1 ? 1 : 0)));
    if (fs <= 6 || !/…$/.test(text[text.length - 1] + (name[name.length - 1] || ''))) break;
  }
  const say = (t, y, fill, bold) => `<text x="${mid}" y="${y}" font-size="${fs}" fill="${fill}" ${bold ? 'font-weight="700"' : ''} ${t.length * fs * .56 > lw - 4 ? `textLength="${lw - 5}" lengthAdjust="spacingAndGlyphs"` : ''}>${xml(t)}</text>`;
  const tx = [];
  if (band) tx.push(`<rect x="${x0 + 1}" y="${top}" width="${lw - 2}" height="${band}" fill="${ink}"/>`);
  name.forEach((t, i) => tx.push(say(t, top + 1 + (i + .85) * step, '#fff', 1)));
  text.forEach((t, i) => tx.push(say(t, top + band + 1 + (i + .9) * step, '#2b2320')));
  if (size && rows - name.length > 1) tx.push(say(size, Math.min(bottom - 3, H - 4), ink, 1));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W * 2}" height="${H * 2}" font-family="Helvetica,Arial,sans-serif" text-anchor="middle">${art}${tx.join('')}</svg>`;
}
