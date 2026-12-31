// What looks wrong in the products list, for the "Needs fixing" page (js/fixlist.js). No DOM.
// Nothing is changed here: the list comes from LBoss, so an item is corrected there and then drops off by itself.
import { twinsOf } from './suggest.js';

export const WRONG = 'Wrong category', TWICE = 'Two PLUs', SHORT = 'Name cut short', NOSIZE = 'No pack size';
export const KINDS = [WRONG, TWICE, SHORT, NOSIZE];

// Words in the name that say where an item belongs: [has, but not, right when "category > subcategory" matches, where it should go].
// The first rule that fits an item decides. Only names that are hard to misread, so some wrong items are missed.
const RULES = [
  [/detergent|dish soap|bleach\b/, null, /^Household/, 'Household > Cleaners'],
  [/ice cream|gelato|\bsorbet|popsicle|frozen yogh?urt/, /cones?\b|cups \(|drink|cream of|assi/, /^Frozen/, 'Frozen > Dessert'],
  [/frozen .*(beans|peas|corn|vegetable|berries|fruit)/, null, /^Frozen/, 'Frozen > Vegetable & Fruit'],
  [/chocolate bar/, /baking|protein|kind |mid-day/, /^Snacks Sweet/, 'Snacks Sweet > Chocolate & Chocolate Bars'],
  [/(potato|tortilla) (chip|crisp)s?\b/, /chocolate|cookie/, /> Chips$/, 'Snacks Plain & Salty > Chips'],
  [/coca-cola|\bpepsi\b|ginger ale|cream soda|\bsprite\b|orangina|soda pop/, /gumm|candy|chocolate/, /Beverage|Juice/, 'Beverage > Carbonated Beverage'],
  [/sparkling wine|(kiwi|apple|orange|cranberry|grape|mango|berry) juice \([\d.]+ (ml|l)/, null, /Beverage|Juice/, 'Beverage > Non Carbonated Beverage'],
  [/\bhummus\b/, /chip|cracker|mix/, /^Chilled/, 'Chilled (Non-Dairy) > Dip, Spread & Sauce'],
  [/(plant-based|coconut|oat|almond|soy) .*yogh?urt/, /drink|bar|granola/, /^Chilled/, 'Chilled (Non-Dairy) > Dairy Alternatives'],
  [/yogh?urt/, /drink|soda|bar\b|granola|pretzel|raisin|covered|coated|candy|gum|chip|chocolate|cookie|biscuit|cereal|shampoo|frozen|flavou?r|dressing|starter|wafer|almond|cranberr/, /^Chilled/, 'Chilled Dairy > Yogurt & Yogurt Drinks'],
  [/\bsalted butter\b|\bunsalted butter\b/, /cookie|caramel|cracker|popcorn|peanut|almond|cashew|biscuit|shortbread|toffee/, /^Chilled Dairy > Butter/, 'Chilled Dairy > Butter'],
  [/boursin|gourmet cheese|cream cheese|(cheddar|mozzarella|feta|gouda|havarti) cheese \(/, /cracker|dip|chip|bagel|sauce|snack|dairy.?free|plant|vegan|frosting|cheezies|crouton/, /^Chilled/, 'Chilled Dairy > Cheese'],
  [/ (coffee|coffee beans) \(/, /iced|candy|filter/, /^Beverage/, 'Beverage > Coffee'],
  [/ tea \(/, /pie|milk tea/, /Beverage|Juice/, 'Beverage > Tea'],
  [/milk tea \(|energy drink \(/, null, /^Beverage|Juice/, 'Beverage > Non Carbonated Beverage'],
  [/ cereal \(/, /hot cereal/, /^Breakfast/, 'Breakfast > Cold Breakfast'],
  [/ (spaghetti|penne|fusilli|linguine|rigatoni|fettuccine|farfalle) \(|tortell(oni|ini)|ravioli/, /sauce/, /Pasta|^Frozen|^Chilled/, 'Pasta, Noodles & Grains > Pasta'],
  [/ rice \(/, /puffed|with rice|cracker|vinegar|seasoned/, /Grains|^Frozen/, 'Pasta, Noodles & Grains > Grains'],
  [/ cookies? \(/, /dough/, /^Snacks Sweet|^Baked|^Frozen/, 'Snacks Sweet > Cookies & Wafers & Cakes'],
  [/ (olive|canola|avocado|sunflower|coconut) oil \(/, / in |with|butter/, /^Oil/, 'Oil, Vinegar & Cooking Wine'],
  [/ (jam|marmalade) \(/, null, /Jam|^Chilled/, 'Breakfast > Jam & Spread'],
  [/ crackers? \(/, null, /^Snacks|^Baked/, 'Snacks Plain & Salty > Crackers & Crisp bread & Rusks'],
  [/ soup \(/, /mix|instant/, /Soup|Noodle|^Chilled|^Frozen/, 'Canned, Dried & Pickled > Canned/Tetra Soup, Broth & Stock'],
  [/ flour \(/, null, /^Baking|Nuts/, 'Baking > Flour & Meal'],
  [/ (refried|pinto|black|original) beans \(/, /oil|green|fried broad/, /Bean|^Frozen/, 'Canned, Dried & Pickled > Canned/Jarred Bean'],
  [/ (tuna|sardines|mackerel)\b/, /\bcats?\b|\bdog\b|soup|jerky/, /Seafood|^Frozen/, 'Canned, Dried & Pickled > Canned/Jarred Seafood & Meat'],
  [/(cat|dog) (food|treats?)\b/, null, /^Pet/, 'Pet > Pet Food'],
  [/ (bread|bagels|tortillas) \(/, /mix|crumb|stollen|crispy|snack/, /^Baked|^Frozen|Wraps/, 'Baked Goods'],
  [/ (almonds|cashews|pistachios|walnuts|pecans|peanuts)( \(|$)/, /chocolate|butter|with/, /Nuts/, 'Snacks Plain & Salty > Nuts & Seeds'],
  [/ mustard \(/, /pickled|preserved|potherb/, /^Condiment|^Chilled/, 'Condiment > Table Sauce'],
  [/ butter \(/, null, /Butter|^(?!Chilled Dairy)/, 'Chilled Dairy > Butter'],
  [/ (sour|half & half) cream \(/, null, /Milk & Cream|^(?!Chilled Dairy)/, 'Chilled Dairy > Milk & Cream'],
  [/ tea \(/, null, /^(?!Chilled Dairy)/, 'Beverage > Tea'],
  [/^(island farms|avalon|dairyland|natrel|birchwood dairy) .*milk \([\d.]+ (ml|l)/, null, /^Chilled/, 'Chilled Dairy > Milk & Cream'],
];

export function rightPlace(name, cat, sub) {
  const n = name.toLowerCase(), rule = RULES.find(([has, not]) => has.test(n) && !(not && not.test(n)));
  return rule && !rule[2].test(`${cat} > ${sub}`) ? rule[3] : null;
}

// [{ row, kind, say }] with the best sellers first inside each kind.
export function problems(rows) {
  const out = [], twins = twinsOf(rows), sold = r => r[4].reduce((t, u) => t + u, 0);
  rows.forEach(row => {
    const [plu, name, cat, sub] = row, add = (kind, say) => out.push({ row, kind, say });
    if (cat === 'Bottle Return') return;
    const place = rightPlace(name, cat, sub), others = twins(row);
    if (place) add(WRONG, `Should probably be ${place}`);
    else if (cat === 'Uncategorized') add(WRONG, 'Has no category yet');
    if (others.length) add(TWICE, `Same product as PLU ${others.map(r => r[0]).join(', ')}`);
    if (!/[a-z]/.test(name)) add(SHORT, 'Needs its full name and pack size'); // the till's own short name
    else if (!/\([^()]*\)\s*$/.test(name) && cat !== 'Bulk') add(NOSIZE, 'Add the pack size, like (500 g)');
  });
  return out.sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || (a.kind === TWICE && a.row[1].localeCompare(b.row[1])) || sold(b.row) - sold(a.row));
}
