-- Price check (#/prices): produce prices next to five nearby stores. Apart from planogram_docs on purpose:
-- nothing in the planograms reads these tables.
-- Run once in Supabase after setup.sql: SQL Editor → New query → paste this → Run. Running it again is safe.
-- Then deploy supabase/functions/price-check (Verify JWT off) and save the secret SCRAPE_DO_TOKEN.
-- Prices are never in this repository: the starting list is loaded on the page itself, once, by a signed-in person.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create table if not exists public.price_items (
  plu text primary key,
  data jsonb not null,
  updated_at timestamptz not null default clock_timestamp()
);
create table if not exists public.price_comments (
  id uuid primary key,
  plu text not null references public.price_items,
  field text not null,
  text text not null check (length(text) <= 2000),
  by_email text not null default lower(coalesce(auth.jwt() ->> 'email', '')),
  at timestamptz not null default now()
);
create index if not exists price_comments_plu on public.price_comments (plu);
-- 'plan' = the weekly check, 'template' = the Excel workbook the download is built from
create table if not exists public.price_settings (
  id text primary key,
  data jsonb not null
);
create table if not exists public.price_checks (
  id bigint generated always as identity primary key,
  plus text[] not null,
  stores text[] not null check (cardinality(stores) > 0 and stores <@ array['ss', 'wm', 'tt', 'ps', 'so']),
  by_email text not null default lower(coalesce(auth.jwt() ->> 'email', '')),
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  status text not null default 'running' check (status in ('running', 'done', 'stopped', 'error')),
  message text,
  done int not null default 0,
  total int not null default 0,
  locked_until timestamptz,
  state jsonb
);
-- For a database that already ran the earlier version of this file, with four stores
alter table public.price_checks drop constraint if exists price_checks_stores_check;
alter table public.price_checks add constraint price_checks_stores_check check (cardinality(stores) > 0 and stores <@ array['ss', 'wm', 'tt', 'ps', 'so']);
-- One check at a time, whoever starts it
create unique index if not exists price_checks_one on public.price_checks ((true)) where status = 'running';

alter table public.price_items enable row level security;
alter table public.price_comments enable row level security;
alter table public.price_settings enable row level security;
alter table public.price_checks enable row level security;

-- Staff only, everywhere
drop policy if exists "staff prices" on public.price_items;
create policy "staff prices" on public.price_items for all to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));
drop policy if exists "staff comments" on public.price_comments;
create policy "staff comments" on public.price_comments for all to authenticated using ((select private.is_staff()))
  with check ((select private.is_staff()) and by_email = lower(coalesce((select auth.jwt() ->> 'email'), '')));
drop policy if exists "staff settings" on public.price_settings;
create policy "staff settings" on public.price_settings for all to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));
drop policy if exists "staff see checks" on public.price_checks;
create policy "staff see checks" on public.price_checks for select to authenticated using ((select private.is_staff()));
drop policy if exists "staff start checks" on public.price_checks;
create policy "staff start checks" on public.price_checks for insert to authenticated with check ((select private.is_staff()));
drop policy if exists "staff stop checks" on public.price_checks;
create policy "staff stop checks" on public.price_checks for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()) and status = 'stopped');

revoke all on public.price_items, public.price_comments, public.price_settings, public.price_checks from anon, authenticated;
grant select, insert, update on public.price_items, public.price_settings to authenticated;
grant select, insert, delete on public.price_comments to authenticated;
grant select, insert (plus, stores), update (status) on public.price_checks to authenticated;
grant all on public.price_items, public.price_comments, public.price_settings, public.price_checks to service_role;

-- Saves changes to items: [{ plu, patch, log }]. Only the stores in a patch are replaced, so two people (or a person and a check)
-- can work on one item. Who did it comes from the sign-in. Keeps the last 30 changes by people and the last 20 by checks.
create or replace function public.price_save(changes jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c jsonb;
  who text := lower(auth.jwt() ->> 'email');
begin
  for c in select value from jsonb_array_elements(changes) loop
    update public.price_items i
    set updated_at = clock_timestamp(),
        data = i.data || ((c -> 'patch') - 'stores' - 'log' - 'plu') || jsonb_build_object(
          'stores', coalesce(i.data -> 'stores', '{}') || coalesce(c -> 'patch' -> 'stores', '{}'),
          'log', (
            select coalesce(jsonb_agg(k.e order by k.n), '[]') from (
              select a.e, a.n, coalesce(a.e ->> 'via', '') = 'check' as auto, row_number() over (partition by coalesce(a.e ->> 'via', '') = 'check' order by a.n) as r
              from (
                select case when who is null then x.value else x.value || jsonb_build_object('by', who) end as e, x.ordinality as n
                from jsonb_array_elements(coalesce(c -> 'log', '[]')) with ordinality x
                union all
                select y.value, 1000 + y.ordinality from jsonb_array_elements(coalesce(i.data -> 'log', '[]')) with ordinality y
              ) a
            ) k where k.r <= case when k.auto then 20 else 30 end
          ))
    where i.plu = c ->> 'plu';
    if not found then raise exception 'Item % is not in the list, or you are not on the staff list.', c ->> 'plu'; end if;
  end loop;
end;
$$;
revoke all on function public.price_save(jsonb) from public, anon;
grant execute on function public.price_save(jsonb) to authenticated, service_role;

-- ==== past prices, for the graph in Summary and trends ====
-- One price per item, store ('ours' = LFM) and day. The database fills it by itself whenever a price is saved, by a check or by hand.
create table if not exists public.price_history (
  plu text not null references public.price_items on delete cascade,
  k text not null,
  d date not null,
  data jsonb not null,
  primary key (plu, k, d)
);
alter table public.price_history enable row level security;
drop policy if exists "staff history" on public.price_history;
create policy "staff history" on public.price_history for select to authenticated using ((select private.is_staff()));
revoke all on public.price_history from anon, authenticated;
grant select on public.price_history to authenticated;
grant all on public.price_history to service_role;

create or replace function private.price_remember()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
  today date := (now() at time zone 'America/Vancouver')::date;
begin
  for s in select key as k, value as v from jsonb_each(coalesce(new.data -> 'stores', '{}')) loop
    continue when jsonb_typeof(s.v) <> 'object' or coalesce(s.v ->> 'date', '') !~ '^\d{4}-\d\d-\d\d$';
    continue when tg_op = 'UPDATE' and old.data -> 'stores' -> s.k is not distinct from s.v;
    if s.v ->> 'price' is null then
      delete from public.price_history h where h.plu = new.plu and h.k = s.k and h.d = (s.v ->> 'date')::date;
    else
      insert into public.price_history (plu, k, d, data)
      values (new.plu, s.k, (s.v ->> 'date')::date, jsonb_strip_nulls(jsonb_build_object('price', s.v -> 'price', 'size', s.v -> 'size', 'unit', s.v -> 'unit',
        'product', s.v -> 'product', 'url', s.v -> 'url', 'listed', s.v -> 'listed', 'sale', s.v -> 'sale', 'store', s.v -> 'storeShown')))
      on conflict (plu, k, d) do update set data = excluded.data;
    end if;
  end loop;
  if tg_op = 'INSERT' or new.data -> 'ours' is distinct from old.data -> 'ours' then
    insert into public.price_history (plu, k, d, data) values (new.plu, 'ours', today, jsonb_build_object('price', new.data -> 'ours'))
    on conflict (plu, k, d) do update set data = excluded.data;
  end if;
  return null;
end;
$$;
revoke all on function private.price_remember() from public, anon, authenticated;
drop trigger if exists price_remember on public.price_items;
create trigger price_remember after insert or update on public.price_items for each row execute function private.price_remember();

-- The prices that are on the page now are the first ones it keeps
insert into public.price_history (plu, k, d, data)
select i.plu, s.key, (s.value ->> 'date')::date, jsonb_strip_nulls(jsonb_build_object('price', s.value -> 'price', 'size', s.value -> 'size', 'unit', s.value -> 'unit',
  'product', s.value -> 'product', 'url', s.value -> 'url', 'listed', s.value -> 'listed', 'sale', s.value -> 'sale', 'store', s.value -> 'storeShown'))
from public.price_items i, jsonb_each(coalesce(i.data -> 'stores', '{}')) s
where jsonb_typeof(s.value) = 'object' and s.value ->> 'price' is not null and coalesce(s.value ->> 'date', '') ~ '^\d{4}-\d\d-\d\d$'
on conflict do nothing;
insert into public.price_history (plu, k, d, data)
select i.plu, 'ours', coalesce(nullif(i.data ->> 'oursDate', '')::date, date '2026-12-15'), jsonb_build_object('price', i.data -> 'ours')
from public.price_items i where i.data ->> 'ours' is not null and not exists (select 1 from public.price_history h where h.plu = i.plu and h.k = 'ours');

-- Each store's last two prices of every item, in one answer: { plu: { store: [older, newer] } }
create or replace function public.price_recent()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(p.plu, p.stores), '{}') from (
    select t.plu, jsonb_object_agg(t.k, t.list) as stores from (
      select r.plu, r.k, jsonb_agg(r.data || jsonb_build_object('d', r.d) order by r.d) as list
      from (select h.*, row_number() over (partition by h.plu, h.k order by h.d desc) as n from public.price_history h where h.k <> 'ours') r
      where r.n <= 2 group by r.plu, r.k
    ) t group by t.plu
  ) p;
$$;
revoke all on function public.price_recent() from public, anon;
grant execute on function public.price_recent() to authenticated;
-- ==== end of past prices ====

-- Every minute: start the weekly check when it is due (Vancouver time), and call the function while a check is running.
create or replace function private.price_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  here timestamp := now() at time zone 'America/Vancouver';
  p jsonb := (select data from public.price_settings where id = 'plan');
begin
  update public.price_checks set status = 'error', message = 'The check took too long and was ended. Prices read before that are saved.', state = null, ended_at = now()
    where status = 'running' and created_at < now() - interval '2 hours';
  if (p ->> 'on')::boolean
    and p -> 'days' @> to_jsonb(extract(dow from here)::int)
    and here >= here::date + (p ->> 'time')::time and here < here::date + (p ->> 'time')::time + interval '3 hours'
    and exists (select 1 from public.price_items)
    and not exists (select 1 from public.price_checks where by_email = 'schedule' and (created_at at time zone 'America/Vancouver')::date = here::date)
  then
    insert into public.price_checks (plus, stores, by_email)
    select array(select plu from public.price_items), array(select jsonb_array_elements_text(p -> 'stores')), 'schedule'
    on conflict do nothing; -- someone's check is running: tried again next minute
  end if;
  if exists (select 1 from public.price_checks where status = 'running' and (locked_until is null or locked_until < now())) then
    perform net.http_post(url := 'https://hojyzutsmhscztuwxmdv.supabase.co/functions/v1/price-check', body := '{}'::jsonb);
  end if;
end;
$$;
revoke all on function private.price_tick() from public, anon, authenticated;
select cron.schedule('price-check', '* * * * *', 'select private.price_tick()');
