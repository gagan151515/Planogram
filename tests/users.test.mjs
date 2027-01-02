// The function that makes logins (supabase/functions/users), against a pretend Supabase. And: the website's rules are the database's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setAccess, can, canStore, canSave, seesSales, typeOf, setTypes, TYPES, LEVELS } from '../js/access.js';

const src = readFileSync(new URL('../supabase/functions/users/index.ts', import.meta.url), 'utf8');
const { work } = await import('data:text/javascript,' + encodeURIComponent(src));
const env = k => ({ SUPABASE_URL: 'http://db', SUPABASE_SERVICE_ROLE_KEY: 'key' })[k];

function world() {
  const staff = [{ email: 'boss@x.co', owner: true, access: {} }, { email: 'ann@x.co', owner: false, access: { plans: 3 } }, { email: 'help@x.co', owner: false, access: { users: 3 } }];
  const logins = staff.map((s, i) => ({ id: 'u' + i, email: s.email }));
  const ask = async (url, { method, headers, body }) => {
    const u = new URL(url), b = body && JSON.parse(body), R = (s, d) => new Response(d === undefined ? null : JSON.stringify(d), { status: s }), who = (u.searchParams.get('email') || '').slice(3);
    if (u.pathname === '/auth/v1/user') { const l = logins.find(x => 'Bearer ' + x.email === headers.Authorization); return l ? R(200, l) : R(401, {}); }
    assert.equal(headers.Authorization, 'Bearer key');
    if (u.pathname === '/rest/v1/staff') {
      if (method === 'GET') return R(200, staff.filter(s => s.email === who));
      if (method === 'POST') { staff.push(b); return R(201); }
      staff.splice(staff.findIndex(s => s.email === who), 1); return R(204);
    }
    const id = u.pathname.split('/')[5];
    if (method === 'GET') return R(200, { users: logins });
    if (method === 'POST') { if (logins.some(l => l.email === b.email)) return R(422, { msg: 'already registered' }); logins.push({ id: 'n', ...b }); return R(200, {}); }
    const l = logins.find(x => x.id === id);
    if (method === 'DELETE') logins.splice(logins.indexOf(l), 1); else Object.assign(l, b);
    return R(200, {});
  };
  return { staff, logins, go: (as, body) => work(env, ask, as, body) };
}
const person = { act: 'add', email: ' New@X.co ', name: 'New', password: 'long-enough', access: { plans: 9, items: 3, owner: 1 }, stores: ['s1', 'x'] };

test('only the owner, and who has the Users page, makes logins', async () => {
  for (const as of ['', 'nobody@x.co', 'ann@x.co']) { const w = world(); await assert.rejects(w.go(as, person)); assert.equal(w.staff.length, 3); }
  for (const as of ['boss@x.co', 'help@x.co']) {
    const w = world(); await w.go(as, person);
    const p = w.staff.at(-1);
    assert.deepEqual([p.email, p.owner, p.access.plans, p.access.items, p.access.reports, p.stores], ['new@x.co', undefined, 3, 1, 0, ['s1']]);
    assert.equal(w.logins.at(-1).password, 'long-enough');
  }
});
test('bad input, doubles and the owner are refused; a login without a place on the list is used again', async () => {
  const w = world(), no = b => assert.rejects(w.go('boss@x.co', { ...person, ...b }));
  await no({ password: 'short' }); await no({ email: 'a,b@x.co' }); await no({ email: 'ann@x.co' }); await no({ act: 'x' });
  await no({ act: 'remove', email: 'boss@x.co' }); await no({ act: 'password', email: 'boss@x.co' });
  w.logins.push({ id: 'old', email: 'new@x.co' }); await w.go('boss@x.co', person);
  assert.equal(w.logins.length, 4); assert.equal(w.logins[3].password, 'long-enough');
});
test('a new password and removing someone', async () => {
  const w = world();
  await w.go('boss@x.co', { act: 'password', email: 'ann@x.co', password: 'another-one' }); assert.equal(w.logins[1].password, 'another-one');
  await w.go('boss@x.co', { act: 'remove', email: 'ann@x.co' });
  assert.ok(!w.staff.some(s => s.email === 'ann@x.co') && !w.logins.some(s => s.email === 'ann@x.co'));
});
test('what each type may open', () => {
  setAccess({ owner: false, access: TYPES['Store manager'], stores: ['s2'] });
  assert.deepEqual([can('plans'), can('plans', 3), canStore('s2'), canStore('s3'), canSave('store:s2'), canSave('settings'), seesSales(), can('users')], [true, false, true, false, false, false, false, false]);
  setAccess({ owner: false, access: TYPES.Planner, stores: ['s1'] });
  assert.deepEqual([canSave('store:s1'), canSave('store:s2'), canSave('endcap'), canSave('ideas'), canSave('settings'), seesSales()], [true, false, true, false, true, true]);
  setAccess({}); // before users.sql: everybody as it was, but no Users page
  assert.ok(['plans', 'endcap', 'prices', 'ideas'].every(s => can(s, 3)) && canStore('s6', 3) && !can('users'));
  setAccess({ owner: true, access: {}, stores: null }); assert.ok(can('users', 3) && canStore('s1', 3));
  assert.equal(typeOf({ items: 1, reports: 1, plans: 0 }), 'Grocery team'); assert.equal(typeOf({ plans: 1, items: 1 }), 'Own choice');
  assert.ok(Object.values(TYPES).every(t => Object.entries(t).every(([k, v]) => LEVELS[k].includes(v))));
});
test('own user types', () => {
  setTypes([{ name: 'Cashier', access: { items: 1 } }, { name: 'Helper', access: { items: 1, users: 3 } }, { name: 'Buyer', access: { prices: 2, reports: 1 } }]);
  assert.deepEqual([{ items: 1 }, { items: 1, users: 3 }, { prices: 2, reports: 1, users: 3 }, { prices: 3, reports: 1 }].map(typeOf), ['Cashier', 'Helper', 'Buyer', 'Own choice']);
});
