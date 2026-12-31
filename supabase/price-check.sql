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
