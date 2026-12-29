// The cheese island and the bakery: a box on the layout that opens with four sides, each a stack of steps that get
// narrower toward the top. Records are made when an island is first opened:
//   st.islands[id of the box] = { sides: { A, B, C, D } }, A and B the long sides (A = top or left), C and D the ends.
//   Every side is one section, and every shelf in it has its own width (sh.w, cm). No DOM here.
import { bounds, lookOf, isOff } from './plan.js';

// GUESS, read off the store photos. From the bottom: how far each step stands back and how much its corners are cut,
// and the clear space above it (cm). base = from the floor to the lowest shelf. dry: this shelf takes dry items.
// well: the lowest shelf is an open well behind a low glass front, nearly as wide as the island.
export const STEPS = {
  cheese: { base: 38, takes: 'cooler', dep: 32, well: true, steps: [{ in: 0, cut: 6, h: 30 }, { in: 34, cut: 14, h: 24 }, { in: 44, cut: 9, h: 25 }, { in: 62, cut: 7, h: 30, dry: true }] },
  bakery: { base: 18, takes: 'dry', dep: 30, steps: [{ in: 0, cut: 0, h: 22 }, { in: 13, cut: 0, h: 22 }, { in: 24, cut: 0, h: 22 }, { in: 36, cut: 0, h: 22 }, { in: 48, cut: 0, h: 30 }] },
};
const newSide = (look, w) => [{ w, shelves: STEPS[look].steps.map(s => ({ h: s.h, w: Math.max(20, w - 2 * (s.in + s.cut)), blocks: [], est: 'photo', ...(s.dry ? { dry: true } : {}) })).reverse() }];
const lens = it => ({ A: it.len, B: it.len, C: it.dep, D: it.dep });
export const sideNames = it => (it.v ? { A: 'Left side', B: 'Right side', C: 'Top end', D: 'Bottom end' } : { A: 'Top side', B: 'Bottom side', C: 'Left end', D: 'Right end' });

// a small plan of the box with that side drawn thick
export const sideIcon = (it, q) => {
  const [w, h] = it.v ? [11, 16] : [18, 11], d = { t: `M1 1H${w - 1}`, b: `M1 ${h - 1}H${w - 1}`, l: `M1 1V${h - 1}`, r: `M${w - 1} 1V${h - 1}` }[(it.v ? { A: 'l', B: 'r', C: 't', D: 'b' } : { A: 't', B: 'b', C: 'l', D: 'r' })[q]];
  return `<svg width="${w}" height="${h}" viewBox="-1 -1 ${w + 2} ${h + 2}" aria-hidden="true"><rect x="1" y="1" width="${w - 2}" height="${h - 2}" opacity=".45"/><path d="${d}" stroke-width="3"/></svg>`;
};

// [{ id, title, look, it, rec, make }]: rec is null until the island is opened. make() returns the record, creates it
// if needed, and makes the shelves as wide as the box is now.
export function islandsOf(st) {
  if (!st.plan) return [];
  return st.plan.items.filter(it => it.kind === 'box' && STEPS[lookOf(it)] && !isOff(it)).map(it => {
    const look = lookOf(it), all = st.islands || {};
    return {
      id: it.id, title: it.name || (look === 'cheese' ? 'Cheese island' : 'Bakery'), look, it, rec: all[it.id] || null,
      make() {
        st.islands = st.islands || {};
        const rec = st.islands[it.id] = st.islands[it.id] || { sides: Object.fromEntries(Object.entries(lens(it)).map(([q, w]) => [q, newSide(look, w)])) };
        Object.entries(lens(it)).forEach(([q, w]) => rec.sides[q].forEach(s => { if (Math.abs(s.w - w) < .05) return; s.shelves.forEach(sh => { sh.w = Math.max(20, (sh.w || s.w) * w / s.w); }); s.w = w; }));
        // records from before the well was drawn have a short lowest shelf with less room above it
        if (STEPS[look].well) Object.values(rec.sides).flat().forEach(s => { const low = s.shelves[s.shelves.length - 1], { cut, h } = STEPS[look].steps[0]; low.w = Math.max(20, s.w - 2 * cut); if (low.est && low.h === 22) low.h = h; });
        return rec;
      },
    };
  });
}
// What to measure, as a comment on every island, also the frozen one. Put there once (st.toMeasure), so one that is removed stays away.
const SIDES = 'Sides at the floor:\n1 = \n2 = \n3 = \n4 = ', STEP = n => `${n}, from the bottom (length, depth, space above):\n${Array.from({ length: n[0] }, (_, i) => `${i + 1} = `).join('\n')}\nFloor to the lowest shelf = `;
const MEASURE = {
  freezer: `Measure the frozen island\n${SIDES}\nMiddle unit, length = \nUnits on each side = \nEnd unit, length = \nFreezer, depth inside = \nDry shelf 1 (depth, space above) = \nDry shelf 2 (depth, space above) = `,
  cheese: `Measure the cheese island\n${SIDES}\n${STEP('3 cooler steps')}\nDry shelf on top (length, depth) = `,
  bakery: `Measure the bakery\n${SIDES}\n${STEP('5 steps')}`,
};
export function measureNotes(st) {
  if (!st.plan || st.toMeasure) return false;
  [st.planDraft, st.plan].forEach(plan => plan && plan.items.forEach(it => {
    const text = (it.kind === 'box' || it.capD) && MEASURE[lookOf(it)];
    if (!text) return;
    const notes = plan.notes = plan.notes || [], b = bounds(it);
    notes.push({ id: 'n' + (Math.max(0, ...notes.map(n => +n.id.slice(1) || 0)) + 1), x: b.x + b.w, y: b.y, to: it.id, text });
  }));
  return st.toMeasure = true;
}
// Once: the cheese island and the bakery start switched off in every store, they are not in use yet. The store map turns them on.
export function islandsOff(st) {
  if (st.isleOff) return false;
  [st.planDraft, st.plan].forEach(plan => plan && plan.items.forEach(it => { if (it.kind === 'box' && STEPS[lookOf(it)]) it.idle = true; }));
  return st.isleOff = true;
}
export const findIsland = (st, id) => islandsOf(st).find(x => x.id === id);
export const islandSecs = st => islandsOf(st).filter(x => x.rec).flatMap(x => Object.values(x.rec.sides).flat());
