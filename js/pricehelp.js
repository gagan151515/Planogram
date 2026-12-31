// The question marks on Produce Live Price: how each number is worked out, in plain words.
// q('gap') gives the button for any HTML on the page (beside a button, never inside one). Clicks and closing are handled here, once.
import { el, esc } from './util.js';

export const HELP = {
  // price list
  tiles: ['What do these numbers mean?', `<p>Each item is in one group, found by comparing the LFM price with the lowest competitor price:</p><ul>
    <li><b>We're cheapest:</b> LFM is lower than every competitor.</li><li><b>Undercut:</b> at least one competitor is lower than LFM.</li><li><b>Tied:</b> LFM and the lowest competitor are the same.</li>
    <li><b>Not found:</b> no competitor price can be compared.</li><li><b>No LFM price:</b> our price is not typed in yet.</li></ul><p>Click a group to see only those items. Click it again to see all.</p>`],
  miss: ['Not found at', '<p>Shows only the items that have no price we can compare at the store you choose. Use it to find items that need a product link: press <b>Add</b> on the store price.</p>'],
  lb: ['Not sold by lb', '<p>Shows items that LFM or a store sells by the piece, bunch or pack, with the price turned into a price per lb.</p><p><b>Example:</b> $2.00 for a head that weighs 0.5 lb is $4.00 per lb.</p><p><b>est.</b> means an average weight was used. Items with no known weight are left out. To add one, click the item and type the weight of one.</p><p>This only changes what you see. Saved prices stay the same.</p>'],
  weight: ['Weight of one', '<p>How much one piece, bunch or pack weighs, in lb. It is used to turn a price for one into a price per lb: the price divided by the weight.</p>'],
  plan: ['Automatic check', '<p>Reads the competitor prices by itself on the days and time you choose, Vancouver time. Nobody needs to have the website open. Click the text to change it or turn it off.</p>'],
  run: ['Check prices', '<p>Reads today\'s prices from the five store websites, for the items in the list. With a search or filter on, only the items you see are checked. <b>Check now</b> on a row checks that one item.</p><p>Each check uses paid Scrape.do credits.</p><ul><li>It only reads products already matched to an item. To match a new one, press <b>Add</b> and paste the product link.</li><li>Products that are out of stock are not used.</li><li>If a store shows several prices, a price per lb is used first, then per kg or 100 g, then the pack or piece.</li></ul>'],
  ours: ['LFM price', '<p>Our own price. Type it here and it saves by itself. The unit under it, such as /lb or each, is what every store price in the row is turned into.</p>'],
  store: ['Store prices', `<p>The competitor's price, turned into the same unit as ours so they can be compared.</p><p><b>Example:</b> $10.00 for a 5 lb bag shows as $2.00/lb. $0.44 per 100 g shows as $2.00/lb.</p><ul>
    <li><b>Green:</b> the lowest competitor price in the row.</li><li><b>live:</b> read from the store's website in the last 7 days.</li><li><b>Grey:</b> older than 7 days, or from a store location we no longer check (old store).</li>
    <li><b>≈</b> a close match, not the exact same product.</li><li><b>est.</b> worked out with an average weight.</li></ul><p>Discounted prices are used as they are. Point at a price to see where it came from.</p>`],
  filter: ['Filter and sort', '<p>Shows only the rows that fit what you type, and puts them in order. It works right away and changes nothing for other people.</p><ul><li>You can filter several columns at once. A dark button marks a column with a filter.</li><li>A price filter uses the price as you see it in the column. Rows without a price stay out while From or To is filled in.</li><li>When sorting, rows without a price always come last.</li></ul><p><b>Clear filters</b> above the list shows everything again.</p>'],
  add: ['Add item', '<p><b>Needed:</b> the PLU, the name, fruit or vegetable, and how LFM sells it. Each PLU can be in the list once.</p><p><b>LFM price:</b> for one lb, one piece, one bunch or one pack, whichever you chose. You can also type it later on the list.</p><p><b>Weight or pack size:</b> used to compare with a store that sells it another way.</p><p><b>Example:</b> LFM sells it each and one weighs 0.5 lb. A store at $3.00 per lb then counts as $1.50 each.</p><p><b>Product pages:</b> a check only reads a store when the item has a link there. After adding, press <b>Check now</b> on its row. The automatic check includes it too.</p>'],
  gap: ['Gap vs lowest', '<p>How far the LFM price is from the lowest competitor price.</p><p><b>LFM price minus lowest competitor, divided by lowest competitor.</b></p><p><b>Example:</b> LFM $2.50 and lowest $2.00 is <b>+25%</b>, so we are more expensive. LFM $1.50 and lowest $2.00 is <b>-25%</b>, so we are cheaper.</p>'],
  flag: ['Flag', '<p><b>Cheapest:</b> LFM is lower than every competitor.<br><b>Undercut:</b> a competitor is lower than LFM.<br><b>Tied:</b> same as the lowest competitor.<br><b>Not found:</b> no competitor price to compare.<br><b>No LFM price:</b> our price is not typed in yet.</p>'],
  // summary and trends
  lead: ['Lowest price', '<p>Counts the items where LFM has the lowest price of all. Only items with an LFM price and at least one competitor price are counted.</p><p>Each item is compared with its lowest competitor. If just one competitor is lower, the item counts as "Competitor store is cheaper".</p><p>It uses the prices on the price list now, with discounts.</p>'],
  versus: ['Against each store', '<p>Compares LFM with one competitor at a time. The bar shows on how many items LFM is cheaper, the same, or the competitor is cheaper.</p><p>The percentage is a typical item. We work out the gap for every item, put them in order and take the one in the middle, so a few extreme prices do not change it much.</p><p>It uses the prices on the price list now, with discounts.</p>'],
  lists: ['The three lists', '<p><b>Price moves:</b> competitor prices that changed between a store\'s last two checks, biggest change first. $2.00 to $3.00 is up 50%. It fills in after the second check. A change of product or store location is not counted.</p><p><b>Competitor cheaper:</b> items where a competitor is lower than LFM, biggest gap first. Close matches (≈) are left out.</p><p><b>All:</b> every item. Click one to see its graph.</p>'],
  sale: ['With and without discounts', '<p><b>With discounts:</b> what a shopper pays that day, including sales.</p><p><b>Without discounts:</b> the store\'s regular price, the "was" price on its website.</p><p><b>Example:</b> a store shows $1.50, was $2.00. With discounts the graph shows $1.50. Without, it shows $2.00.</p><p>If a store has a sale but does not show the regular price, that point is left out. The LFM line is the same in both.</p>'],
  step: ['Each check, weekly or monthly', '<p><b>Each check:</b> one point for every day prices were read.</p><p><b>Weekly:</b> the average of all checks in that week, Monday to Sunday.</p><p><b>Monthly:</b> the average of all checks in that month.</p><p><b>Example:</b> a store was $2.00, $2.00, $3.00 and $3.00 in one month. The monthly point is $2.50.</p><p>With one check a week, Weekly shows the same prices as Each check. The current week or month can still change.</p>'],
  graph: ['The graph', '<p>One line for LFM and one for each competitor, all in the unit LFM sells the item in. It starts with the first price check at the new store locations. Older prices are not used.</p><ul><li>Point at the graph, or tap it, to see every price on that date.</li><li>Click a store above the graph to hide or show its line.</li><li>A <b>dashed line</b> means the store\'s item was matched to a different product, so that step is not a real price change.</li><li>The LFM price stays the same until someone changes it in the price list.</li></ul>'],
};
export const q = id => `<button type="button" class="bt-q pr-q" data-q="${id}" aria-haspopup="dialog" aria-label="Help: ${esc(HELP[id][0])}" title="How does this work?">?</button>`;

let box = null, was = null; // was: the question mark whose text was open when the mouse went down, since that press already closes it
if (globalThis.document?.addEventListener) {
  document.addEventListener('pointerdown', () => { was = box?.matches(':popover-open') ? box.from : null; }, true);
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-q]'), again = b && was === b; was = null;
    if (!b) return;
    e.preventDefault(); e.stopPropagation(); // in a column title: does not sort
    if (!box) { document.body.append(box = el('<div class="pr-why" popover role="dialog" tabindex="-1"></div>')); box.addEventListener('keydown', e => { if (e.key === 'Escape') e.stopPropagation(); }); addEventListener('scroll', e => { if (!box.contains(e.target)) box.hidePopover(); }, true); }
    if (again) { box.hidePopover(); return; }
    const [title, text] = HELP[b.dataset.q], r = b.getBoundingClientRect();
    box.from = b; box.setAttribute('aria-label', title); box.innerHTML = `<h3>${title}</h3>${typeof text === 'function' ? text() : text}`;
    box.showPopover(); box.scrollTop = 0;
    const below = innerHeight - r.bottom - 14, h = box.offsetHeight;
    box.style.left = `${Math.max(8, Math.min(r.left - 12, innerWidth - box.offsetWidth - 8))}px`;
    box.style.top = `${h <= below ? r.bottom + 6 : Math.max(8, r.top - h - 6)}px`;
    box.focus({ preventScroll: true });
  }, true);
}
