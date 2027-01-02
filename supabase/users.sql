-- User types (#/users): what each person on the staff list may open, and who the owner is.
-- Run once in Supabase after setup.sql and price-check.sql: SQL Editor → New query → paste this → Run. Running it again is safe.
-- FIRST put the owner's login email in the line below. Everyone already on the list keeps full access until the owner changes it.
-- Then deploy supabase/functions/users, which makes the logins.
begin;
select set_config('app.owner', 'PUT_THE_OWNERS_EMAIL_HERE', true);

-- access: a number per section. 0 or missing = no access, 1 = see, 2 = comment, 3 = edit. users 3 = may open the Users page. stores: null = all stores.
alter table public.staff
  add column if not exists name text not null default '',
  add column if not exists owner boolean not null default false,
  add column if not exists stores text[],
  add column if not exists access jsonb not null default '{"plans":3,"endcap":3,"prices":3,"items":1,"reports":1,"ideas":3}';
alter table public.staff alter column access set default '{}'; -- the people above keep everything, a new person starts with nothing

do $$
begin
  update public.staff set owner = true where email = lower(trim(current_setting('app.owner')));
  if not found then
    raise exception 'The email % is not on the staff list. Put the email you log in with at the top of this file. Nothing was changed.', current_setting('app.owner');
  end if;
end $$;

-- What the signed-in person may do, null when they are not on the list
create or replace function private.my_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('owner', s.owner, 'access', s.access, 'stores', s.stores)
  from public.staff s where s.email = lower(coalesce((select auth.jwt() ->> 'email'), ''));
$$;
create or replace function private.level(a jsonb, section text) returns int
language sql immutable set search_path = '' as $$
  select case when a is null then 0 when (a ->> 'owner')::boolean then 3 else coalesce((a -> 'access' ->> section)::int, 0) end;
$$;
create or replace function private.store_level(a jsonb, store text) returns int
language sql immutable set search_path = '' as $$
  select case when (a ->> 'owner')::boolean or jsonb_typeof(a -> 'stores') is distinct from 'array' or a -> 'stores' ? store then private.level(a, 'plans') else 0 end;
$$;
-- The level for one row of planogram_docs. A kind of row that is not named here is for the owner only.
create or replace function private.doc_level(a jsonb, id text) returns int
language sql immutable set search_path = '' as $$
  select case
    when a is null then 0
    when (a ->> 'owner')::boolean then 3
    when id like 'store:%' then private.store_level(a, split_part(id, ':', 2))
    when id = 'endcap' or id like 'archive:endcap:%' then private.level(a, 'endcap')
    when id like 'archive:%' then private.store_level(a, split_part(id, ':', 3))
    when id = 'ideas' then private.level(a, 'ideas')
    when id = 'settings' then case when greatest(private.level(a, 'plans'), private.level(a, 'endcap'), private.level(a, 'ideas')) = 3 then 3 else 1 end
    when id = 'feed:endcap' then least(private.level(a, 'endcap'), 1)
    -- sales: Products, Sales reports, and whoever edits planograms (Auto-fill and Suggestions need them)
    when id in ('feed:sales', 'feed:items') then case when private.level(a, 'items') > 0 or private.level(a, 'reports') > 0 or private.level(a, 'plans') = 3 then 1 else 0 end
    -- items added, removed or given a photo on the Products page
    when id like 'feed:item:%' then case when private.level(a, 'items') = 3 then 3 when private.level(a, 'items') > 0 or private.level(a, 'reports') > 0 or private.level(a, 'plans') = 3 then 1 else 0 end
    when id like 'outbox:%' then greatest(private.level(a, 'endcap'), case when private.level(a, 'plans') = 3 then 3 else 0 end)
    else 0 end;
$$;
revoke all on function private.my_access(), private.level(jsonb, text), private.store_level(jsonb, text), private.doc_level(jsonb, text) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.my_access(), private.level(jsonb, text), private.store_level(jsonb, text), private.doc_level(jsonb, text) to authenticated;

-- "restrictive": these come on top of the staff rules in setup.sql and price-check.sql, so running those again never opens anything
drop policy if exists "access read" on public.planogram_docs;
create policy "access read" on public.planogram_docs as restrictive for select to authenticated using (private.doc_level((select private.my_access()), id) >= 1);
drop policy if exists "access add" on public.planogram_docs;
create policy "access add" on public.planogram_docs as restrictive for insert to authenticated with check (private.doc_level((select private.my_access()), id) >= 3);
drop policy if exists "access change" on public.planogram_docs;
create policy "access change" on public.planogram_docs as restrictive for update to authenticated
  using (private.doc_level((select private.my_access()), id) >= 3) with check (private.doc_level((select private.my_access()), id) >= 3);

do $$
declare
  t text;
  need int;
begin
  foreach t in array array['price_items', 'price_comments', 'price_settings', 'price_checks', 'price_history'] loop
    continue when to_regclass('public.' || t) is null; -- price-check.sql was never run
    need := case t when 'price_comments' then 2 else 3 end;
    execute format('drop policy if exists "access read" on public.%I', t);
    execute format('create policy "access read" on public.%I as restrictive for select to authenticated using (private.level((select private.my_access()), ''prices'') >= 1)', t);
    execute format('drop policy if exists "access add" on public.%I', t);
    execute format('create policy "access add" on public.%I as restrictive for insert to authenticated with check (private.level((select private.my_access()), ''prices'') >= %s)', t, need);
    execute format('drop policy if exists "access change" on public.%I', t);
    execute format('create policy "access change" on public.%I as restrictive for update to authenticated using (private.level((select private.my_access()), ''prices'') >= %s)', t, need);
    execute format('drop policy if exists "access remove" on public.%I', t);
    execute format('create policy "access remove" on public.%I as restrictive for delete to authenticated using (private.level((select private.my_access()), ''prices'') >= %s)', t, need);
  end loop;
end $$;

-- The staff list: the owner, and whoever the owner gave the Users page, see everybody and change what the others may do.
-- Nobody can make an owner, or change the owner's row or their own row, on the website.
drop policy if exists "owner reads staff" on public.staff;
create policy "owner reads staff" on public.staff for select to authenticated using ((select private.level(private.my_access(), 'users')) >= 3);
drop policy if exists "owner changes staff" on public.staff;
create policy "owner changes staff" on public.staff for update to authenticated
  using ((select private.level(private.my_access(), 'users')) >= 3 and not owner and email <> lower((select auth.jwt() ->> 'email')))
  with check ((select private.level(private.my_access(), 'users')) >= 3 and not owner and email <> lower((select auth.jwt() ->> 'email')));
revoke insert, update, delete, truncate on public.staff from anon, authenticated;
grant update (name, access, stores) on public.staff to authenticated;
grant select, insert, update, delete on public.staff to service_role; -- for the function "users"
commit;

select email, name, owner, access, stores from public.staff order by owner desc, email;
