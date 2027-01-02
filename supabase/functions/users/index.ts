// Users page (#/users): makes a login, sets a new password or removes a person. Only the owner and whoever has the Users page may (supabase/users.sql).
// Deploy as the Supabase Edge Function "users" with "Verify JWT" OFF: it checks who is calling by itself, below. It needs no secrets of its own.
// Plain JavaScript on purpose, so tests/users.test.mjs can load this file as it is.
const SECTIONS = { plans: 3, endcap: 3, prices: 3, items: 1, reports: 1, ideas: 3, users: 3 }; // and the highest level of each
const fail = (status, error) => Object.assign(new Error(error), { status });

export async function work(env, ask, token, body) {
  const url = env('SUPABASE_URL'), key = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default || env('SUPABASE_SERVICE_ROLE_KEY');
  const call = async (method, path, data, as = key) => {
    const r = await ask(url + path, { method, headers: { apikey: key, Authorization: `Bearer ${as}`, 'Content-Type': 'application/json' }, body: data && JSON.stringify(data) });
    const t = await r.text();
    return { ok: r.ok, status: r.status, data: t ? JSON.parse(t) : null };
  };
  const must = r => { if (!r.ok) throw fail(r.status === 422 ? 400 : 502, r.data?.msg || r.data?.message || `The database said ${r.status}.`); return r.data; };
  const staff = async email => must(await call('GET', `/rest/v1/staff?select=email,owner,access&email=eq.${encodeURIComponent(email)}`))[0];
  const login = async email => {
    for (let page = 1; ; page++) {
      const { users } = must(await call('GET', `/auth/v1/admin/users?page=${page}&per_page=200`)), u = users.find(x => (x.email || '').toLowerCase() === email);
      if (u || users.length < 200) return u;
    }
  };

  const me = token && await call('GET', '/auth/v1/user', null, token);
  if (!me || !me.ok || !me.data.email) throw fail(401, 'Sign in again.');
  const boss = await staff(me.data.email.toLowerCase());
  if (!boss?.owner && !(boss?.access?.users >= 3)) throw fail(403, 'You have no access to Users.');

  const { act, password } = body || {}, email = String(body?.email || '').trim().toLowerCase();
  if (email.length > 200 || !/^[^\s@,()"]+@[^\s@,()"]+\.[^\s@,()"]+$/.test(email)) throw fail(400, 'That is not an email address.');
  const good = () => { if (typeof password !== 'string' || password.length < 8 || password.length > 72) throw fail(400, 'The password needs 8 to 72 characters.'); };
  const person = await staff(email);
  if (person?.owner) throw fail(400, "The owner can't be changed here.");

  if (act === 'add') {
    good();
    if (person) throw fail(409, 'This email is already on the list.');
    const access = Object.fromEntries(Object.entries(SECTIONS).map(([k, most]) => [k, Math.min(most, Math.max(0, Math.trunc(+body.access?.[k]) || 0))]));
    const stores = Array.isArray(body.stores) ? body.stores.filter(s => /^s\d+$/.test(s)) : null;
    const made = await call('POST', '/auth/v1/admin/users', { email, password, email_confirm: true });
    if (!made.ok) { // a login without a place on the list, from before or from a try that broke off: use it again
      const old = made.status === 422 && await login(email);
      if (!old) must(made);
      must(await call('PUT', `/auth/v1/admin/users/${old.id}`, { password, email_confirm: true }));
    }
    must(await call('POST', '/rest/v1/staff', { email, name: String(body.name || '').trim().slice(0, 80), access, stores }));
  } else if (act === 'password' || act === 'remove') {
    if (!person) throw fail(404, 'This person is not on the list.');
    if (act === 'password') good();
    else must(await call('DELETE', `/rest/v1/staff?email=eq.${encodeURIComponent(email)}`)); // from here on they see nothing
    const u = await login(email);
    if (act === 'remove') { if (u) must(await call('DELETE', `/auth/v1/admin/users/${u.id}`)); }
    else if (u) must(await call('PUT', `/auth/v1/admin/users/${u.id}`, { password }));
    else must(await call('POST', '/auth/v1/admin/users', { email, password, email_confirm: true })); // on the list, but never had a login
  } else throw fail(400, 'Unknown action.');
  return { ok: true };
}

if (globalThis.Deno) Deno.serve(async req => {
  const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Content-Type': 'application/json' };
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  try {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer /i, '');
    return new Response(JSON.stringify(await work(k => Deno.env.get(k), fetch, token, await req.json().catch(() => null))), { headers });
  } catch (e) {
    if (!e.status) console.error(e);
    return new Response(JSON.stringify({ error: e.status ? e.message : 'Something went wrong. Try again.' }), { status: e.status || 500, headers });
  }
});
