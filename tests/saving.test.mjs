// Saving to the shared database, against a stand-in that gives keys back in its own order, as Postgres does.
import test from 'node:test';
import assert from 'node:assert/strict';

const byLength = v => Array.isArray(v) ? v.map(byLength) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map(k => [k, byLength(v[k])])) : v;
const db = {}, writes = [];
let loseAnswer = false;
const put = r => { db[r.id] = byLength(structuredClone(r.data)); };
const from = () => {
  const q = {
    select: () => q, not: () => q,
    then: ok => ok({ data: Object.entries(db).filter(([id]) => !/^(archive|outbox):/.test(id)).map(([id, data]) => ({ id, data: structuredClone(data) })), error: null }),
    async upsert(rows) { rows = [rows].flat(); rows.forEach(put); writes.push(rows.map(r => r.id)); return { error: null }; },
    async insert(r) {
      if (db[r.id]) return { error: { code: '23505', message: 'duplicate key' } };
      put(r);
      return { error: loseAnswer ? { message: 'network dropped' } : null };
    },
  };
  return q;
};
globalThis.window = { supabase: { createClient: () => ({ from }) } };
const { loadState, saveState, flush, queueMail } = await import('../js/storage.js');
const { localDay } = await import('../js/util.js');

const store = id => ({ id, name: id, aisles: [{ num: 1, name: '', sides: { A: [], B: [] } }], cooler: { doors: [] } });
const save = async s => { writes.length = 0; saveState(s); await flush(); return writes.flat(); };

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
