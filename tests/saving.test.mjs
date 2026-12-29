// Saving to the shared database, against a stand-in that gives keys back in its own order, as Postgres does.
import test from 'node:test';
import assert from 'node:assert/strict';

const byLength = v => Array.isArray(v) ? v.map(byLength) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map(k => [k, byLength(v[k])])) : v;
const db = {}, writes = [];
let loseAnswer = false, clock = 0;
const put = r => { db[r.id] = { data: byLength(structuredClone(r.data)), updated_at: 'v' + ++clock }; writes.push(r.id); };
const from = () => {
  let op = null, row, one = false;
  const tests = [r => !/^(archive|outbox):/.test(r.id)];
  const q = {
    select: () => q, not: () => q,
    insert: r => { op = 'insert'; row = r; return q; },
    upsert: r => { put(r); return Promise.resolve({ error: null }); },
    update: r => { op = 'update'; row = r; return q; },
    eq: (col, v) => { tests.push(r => r[col] === v); return q; },
    in: (col, vs) => { tests.push(r => vs.includes(r[col])); return q; },
    maybeSingle: () => { one = true; return q; },
    then: ok => {
      const hits = () => Object.entries(db).map(([id, d]) => ({ id, ...structuredClone(d) })).filter(r => tests.every(t => t(r)));
      if (op === 'insert' && db[row.id]) return ok({ data: null, error: { code: '23505', message: 'duplicate key' } });
      if (op === 'update' && !hits().length) return ok({ data: [], error: null });
      if (op) {
        put(row);
        return ok(loseAnswer ? { data: null, error: { message: 'network dropped' } } : { data: [{ updated_at: db[row.id].updated_at }], error: null });
      }
      return ok({ data: one ? hits()[0] || null : hits(), error: null });
    },
  };
  return q;
};
globalThis.window = { supabase: { createClient: () => ({ from }) } };
const { loadState, saveState, flush, queueMail, onStatus, clashes, keepMine, isStale, loadAdvice, saveAdvice, isAdvice } = await import('../js/storage.js');
const { localDay } = await import('../js/util.js');

const store = id => ({ id, name: id, aisles: [{ num: 1, name: '', sides: { A: [], B: [] } }], cooler: { doors: [] } });
const save = async s => { writes.length = 0; saveState(s); await flush(); return [...writes]; };

test('opening the site writes nothing, and a change writes only that store', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await save({ stores: [store('s1'), store('s2')], endcap: { title: 'E', items: [] }, settings: {} });
  const s = await loadState();
  assert.deepEqual(await save(s), []);
  s.stores[1].name = 'New name';
  assert.deepEqual(await save(s), ['store:s2']);
});
test('future ideas are saved and come back', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const s = await loadState();
  s.ideas = [{ id: 'i1', title: 'Try this', remind: '2027-01-04' }];
  assert.deepEqual(await save(s), ['ideas']);
  assert.deepEqual((await loadState()).ideas, s.ideas);
});
test('a newer save by someone else is not overwritten until the person says so', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let status; onStatus(x => { status = x; });
  const s = await loadState();
  assert.equal(await isStale(), false);
  put({ id: 'store:s1', data: { ...db['store:s1'].data, name: 'Theirs' } });
  assert.equal(await isStale(), true);
  s.stores[0].name = 'Mine'; s.stores[1].name = 'Also mine';
  assert.deepEqual(await save(s), ['store:s2']);
  assert.equal(status, 'clash');
  assert.deepEqual(clashes(), ['store:s1']);
  assert.equal(db['store:s1'].data.name, 'Theirs');
  await keepMine();
  assert.equal(db['store:s1'].data.name, 'Mine');
  assert.equal(status, 'saved');
});
test('a save whose answer got lost is not taken for someone else', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let status; onStatus(x => { status = x; });
  const s = await loadState();
  loseAnswer = true; s.stores[0].name = 'First'; await save(s);
  assert.equal(status, 'error');
  loseAnswer = false; s.stores[0].name = 'Second'; await save(s);
  assert.equal(status, 'saved');
  assert.equal(db['store:s1'].data.name, 'Second');
});
test('an email whose answer got lost is queued once', async () => {
  loseAnswer = true;
  await assert.rejects(queueMail('outbox:1', { status: 'queued' }));
  loseAnswer = false;
  await queueMail('outbox:1', { status: 'queued' });
  assert.equal(Object.keys(db).filter(k => k.startsWith('outbox:')).length, 1);
});
test('the evening is still today', () => {
  const was = process.env.TZ;
  process.env.TZ = 'America/Vancouver';
  assert.equal(localDay(new Date('2026-12-29T03:00:00Z')), '2026-12-28');
  if (was === undefined) delete process.env.TZ; else process.env.TZ = was;
});

test('sales advice: a good file is saved for all staff, any other file is refused', async () => {
  const good = { info: { total: 2, best: 1, stopShare: .1, slowShare: .1 }, rows: [{ g: 'stop', plu: '1', name: 'A', cat: '', sub: '', do: 'Take out', why: '', tone: 2, sales: 5, u: Array(12).fill(1), st: [0] }] };
  assert.equal(await loadAdvice(), null);
  await saveAdvice(good);
  assert.ok(isAdvice(await loadAdvice()));
  for (const bad of [null, {}, { items: [] }, { ...good, rows: [] }, { ...good, rows: [{ ...good.rows[0], sales: '<img>' }] }, { ...good, rows: [{ ...good.rows[0], tone: '"x' }] }]) await assert.rejects(saveAdvice(bad));
  delete db['feed:advice'];
});
