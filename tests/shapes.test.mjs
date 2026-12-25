import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RECT, cornersOf, shapeIn, outlinePoly, inside, changeCorner, turnShape, readShape, bulge, drawPoints, drawLen, thin, readDraws } from '../js/shapes.js';
import { newItem, readPlan, problems, turnPlan, turnItem, planText } from '../js/plan.js';

const B = { x: 100, y: 200, w: 1000, h: 400 };
const store = () => ({ id: 's3', name: 'Test', aisles: [], cooler: { doors: [] }, multideck: { sides: { A: [] } } });
const box = (plan, x, y, len, dep, name = '') => { const it = Object.assign(newItem(plan, 'box'), { x, y, len, dep, name, v: false }); plan.items.push(it); return it; };

test('a plain rectangle needs no shape, a changed one comes back the same', () => {
  assert.equal(shapeIn(cornersOf(undefined, B), B), undefined);
  const cut = changeCorner(cornersOf(undefined, B), 1, 'step', 120);
  assert.equal(cut.length, 6);
  cornersOf(shapeIn(cut, B), B).forEach((p, i) => assert.ok(Math.hypot(p.x - cut[i].x, p.y - cut[i].y) < .1));
});

test('corners can be rounded, slanted, stepped in and made square again', () => {
  const c = cornersOf(undefined, B), near = [1090, 210]; // just inside the top right corner
  assert.ok(inside(outlinePoly(c), ...near));
  for (const how of ['round', 'cut', 'step']) {
    const p = changeCorner(c, 1, how, 100);
    assert.ok(!inside(outlinePoly(p), ...near), how);
    assert.ok(inside(outlinePoly(p), 600, 400), how);
  }
  assert.deepEqual(changeCorner(changeCorner(c, 1, 'round', 100), 1, 'square', 100), c);
});

test('four quarter turns bring a shape back', () => {
  const s = shapeIn(changeCorner(cornersOf(undefined, B), 2, 'cut', 90), B);
  let t = s; for (let i = 0; i < 4; i++) t = turnShape(t);
  t.forEach((p, i) => assert.ok(Math.abs(p.x - s[i].x) < .001 && Math.abs(p.y - s[i].y) < .001));
});

test('floor cut away from an area is free, floor cut off the store is outside', () => {
  const plan = { w: 2000, d: 2000, items: [], notes: [] }, area = box(plan, 100, 100, 1000, 400), shelf = box(plan, 950, 120, 100, 50);
  assert.ok(problems(plan).overlap.size);
  area.shape = shapeIn(changeCorner(cornersOf(undefined, { x: 100, y: 100, w: 1000, h: 400 }), 1, 'step', 200), { x: 100, y: 100, w: 1000, h: 400 });
  assert.equal(problems(plan).overlap.size, 0);
  assert.equal(problems(plan).outside.size, 0);
  shelf.x = 1890; shelf.y = 10;
  plan.shape = shapeIn(changeCorner(cornersOf(undefined, { x: 0, y: 0, w: 2000, h: 2000 }), 1, 'step', 300), { x: 0, y: 0, w: 2000, h: 2000 });
  assert.equal(problems(plan).outside.size, 1);
});

test('a curve goes through its middle point, a thinned freehand line keeps its ends', () => {
  const p = bulge([0, 0], [400, 0]), l = drawPoints({ type: 'curve', p });
  assert.ok(Math.hypot(l[10][0] - p[1][0], l[10][1] - p[1][1]) < .01);
  assert.ok(drawLen({ type: 'curve', p }) > 400);
  const pen = Array.from({ length: 50 }, (_, i) => [i * 10, i < 25 ? 0 : (i - 25) * 10]), t = thin(pen, 5);
  assert.ok(t.length < 6); assert.deepEqual(t[0], pen[0]); assert.deepEqual(t.at(-1), pen.at(-1));
});

test('a saved layout keeps shapes and drawn lines, and drops broken ones', () => {
  const plan = { w: 2000, d: 1500, items: [], notes: [] };
  box(plan, 100, 100, 1000, 400, 'Working area').shape = [...RECT().slice(0, 3), { x: .5, y: 1 }, { x: 0, y: .5 }];
  plan.draws = [{ id: 'd9', kind: 'wall', type: 'line', p: [[0, 0], [300, 0]], dep: 15.24, name: 'New wall' }, { kind: 'wall', type: 'curve', p: [[0, 0]] }, { kind: 'moat', type: 'line', p: [[0, 0], [1, 1]] }];
  const back = readPlan(JSON.stringify(plan), store());
  assert.deepEqual(back.items[0].shape, plan.items[0].shape);
  assert.deepEqual(back.draws, [{ ...plan.draws[0], id: 'd1' }]);
  assert.equal(readShape([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1, y: 1 }]), undefined);
  assert.deepEqual(readDraws('nonsense', 100, 100), []);
  assert.match(planText('Test', back, 'ft'), /Working area.*outline/);
  assert.match(planText('Test', back, 'ft'), /Drawn 1 \(New wall\): straight wall, 9 ft 10/);
});

test('drawn lines and shapes turn with the whole layout', () => {
  const plan = { w: 2000, d: 1500, items: [], notes: [], draws: [{ id: 'd1', kind: 'shelf', type: 'line', p: [[100, 200], [500, 200]], dep: 60, name: '' }] };
  const it = box(plan, 100, 100, 1000, 400); it.shape = shapeIn(changeCorner(cornersOf(undefined, { x: 100, y: 100, w: 1000, h: 400 }), 0, 'cut', 100), { x: 100, y: 100, w: 1000, h: 400 });
  const was = structuredClone(plan);
  for (let i = 0; i < 4; i++) turnPlan(plan);
  assert.deepEqual(plan.draws[0].p.flat().map(Math.round), was.draws[0].p.flat());
  assert.ok(Math.abs(plan.w - 2000) < .01);
  const n = it.shape.length; turnItem(plan, it); assert.equal(it.shape.length, n);
});
