-- Planogram: shared storage for all stores.
-- Run once in Supabase: SQL Editor → New query → paste this → Run.
-- Then add each staff member's email to public.staff (see the bottom of this file)
-- and create their login under Authentication → Users → Add user.

-- Who may use the app. Only these emails can read or change layouts.
create table if not exists public.staff (
  email text primary key check (email = lower(email)),
  added_at timestamptz not null default now()
);

-- One row per document: 'endcap', and one per store ('store:s1' … 'store:s6').
create table if not exists public.planogram_docs (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text
);

alter table public.staff enable row level security;
alter table public.planogram_docs enable row level security;

-- Is the signed-in user on the staff list? The email comes from the verified login, not user metadata.
-- Kept in a private schema so it is not callable through the API.
create schema if not exists private;
create or replace function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff s
    where s.email = lower(coalesce((select auth.jwt() ->> 'email'), ''))
  );
$$;
revoke all on function private.is_staff() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_staff() to authenticated;

-- Each person sees only their own row on the staff list (enough for the site to know they are allowed);
-- only the dashboard can change it.
drop policy if exists "staff read staff" on public.staff;
drop policy if exists "staff read own row" on public.staff;
create policy "staff read own row" on public.staff
  for select to authenticated
  using (email = lower(coalesce((select auth.jwt() ->> 'email'), '')));

-- Staff can read and write every planogram document. Nobody else can.
drop policy if exists "staff read docs" on public.planogram_docs;
create policy "staff read docs" on public.planogram_docs
  for select to authenticated
  using ((select private.is_staff()));

drop policy if exists "staff add docs" on public.planogram_docs;
create policy "staff add docs" on public.planogram_docs
  for insert to authenticated
  with check ((select private.is_staff()));

drop policy if exists "staff change docs" on public.planogram_docs;
create policy "staff change docs" on public.planogram_docs
  for update to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

-- No delete policy: documents cannot be deleted from the app.

-- Let the API reach the tables (rows are still limited by the rules above).
revoke all on public.staff, public.planogram_docs from anon;
grant select on public.staff to authenticated;
grant select, insert, update on public.planogram_docs to authenticated;

-- Add staff here (lowercase emails), then run this part again whenever someone joins:
-- insert into public.staff (email) values ('you@example.com') on conflict do nothing;
