// Which sizes on a layout are still a guess. Every size is one until someone types it or says it is right: item.sure (and
// plan.sure for the store itself) keeps the confirmed values, so a size that changes later is a guess again. No DOM here.
import { isShelving, isBend, lookOf, runLen, hasDry, dryLen, dryDepth, dryGap } from './plan.js';

const FT = 30.48, RUN = ['len', 'n', 'secW'], DRY = { dryL: dryLen, dryD: dryDepth, dryH: dryGap, dryN: it => it.shelves - 1 }, same = (a, b) => Math.abs(a - b) < .6;
const valOf = (o, f) => f === 'W' ? o.w : f === 'D' ? o.d : f === 'len' ? runLen(o) : DRY[f] ? DRY[f](o) : o[f];
export const NAMES = { len: 'length', dep: 'depth', n: 'number of sections', secW: 'section width', shelves: 'shelves', shelfH: 'shelf gap', a: 'one end', b: 'other end', W: 'width', D: 'depth', dryL: 'dry on top length', dryD: 'dry on top depth', dryN: 'dry shelves', dryH: 'dry shelf gap' };

function fieldsOf(it) {
  if (it.kind === 'coldcap') return []; // from the maker's catalogue
  if (it.kind === 'entrance') return ['len'];
  if (isBend(it)) return ['len', 'dep', 'a', 'b', 'shelves', 'shelfH'];
  if (it.kind === 'corner') return ['len', 'dep', 'shelves'];
  if (!isShelving(it)) return ['len', 'dep'];
  return [...RUN, 'dep', ...(hasDry(it) ? it.shelves > 1 ? Object.keys(DRY) : ['dryN'] : ['shelves']), ...(it.kind === 'aisle' && lookOf(it) !== 'freezer' ? [] : ['shelfH'])]; // an aisle has its heights per shelf, on its own screen
}
// What was measured in the stores before sizes could be confirmed here.
function known(st, it) {
  const id = st && st.id;
  if (hasDry(it) && it.sure) return { dryN: it.sure.shelves - 1, dryH: it.sure.shelfH }; // checked before the dry shelves had their own sizes
  if (it.kind === 'aisle') return ['s3', 's4', 's5'].includes(id) && !isBend(it) && lookOf(it) !== 'freezer' ? { secW: 4 * FT } : {};
  if (id === 's4' && it.kind === 'cooler') return { secW: 2.5 * FT };
  if (id === 's3' && lookOf(it) === 'case') return { n: 9, secW: 4 * FT };
  if (id === 's3' && it.kind === 'cooler' && it.n === 3) return { n: 3, len: 8 * FT, dep: 2.25 * FT };
  return {};
}
// The names of the sizes that are still a guess. Two out of length, number and width give the third.
export function guesses(st, it) {
  const s = { ...known(st, it), ...it.sure }, ok = f => s[f] != null && same(s[f], valOf(it, f)), run = isShelving(it) && RUN.filter(ok).length > 1;
  return fieldsOf(it).filter(f => !ok(f) && !(run && RUN.includes(f)));
}
// The mark on the drawing: '' = nothing to measure, 'guess' = red, 'ok' = every size is checked, green.
export const markOf = (st, it) => !fieldsOf(it).length ? '' : guesses(st, it).length ? 'guess' : 'ok';
export const storeGuesses = plan => ['W', 'D'].filter(f => !plan.sure || plan.sure[f] == null || !same(plan.sure[f], valOf(plan, f)));
export const confirm = (o, ...fields) => { o.sure = { ...o.sure, ...Object.fromEntries(fields.map(f => [f, valOf(o, f)])) }; };
// The one confirmed size of a run, to keep when another one is typed.
export const kept = (st, it) => { const l = RUN.filter(f => !guesses(st, it).includes(f)); return l.length === 1 ? l[0] : undefined; };
