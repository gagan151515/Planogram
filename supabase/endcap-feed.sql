-- Lets the Google script (apps-script/EndcapPush.gs) send the Weekly Specials Form's End Cap rows
-- into planogram_docs row "feed:endcap", which signed-in staff read. Run once in Supabase → SQL Editor.
-- Replace PASTE_A_LONG_SECRET with the same secret as in the script. Only someone with the secret can send.
create schema if not exists private;
create table if not exists private.feed_secret (secret text primary key);
alter table private.feed_secret enable row level security; -- no policy: only the functions below read it
delete from private.feed_secret;
insert into private.feed_secret (secret) values ('PASTE_A_LONG_SECRET');

create or replace function public.push_endcap_feed(p_secret text, p_feed jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from private.feed_secret s where s.secret = p_secret) then
    raise exception 'wrong secret';
  end if;
  insert into public.planogram_docs (id, data, updated_at, updated_by)
  values ('feed:endcap', p_feed, now(), 'google script')
  on conflict (id) do update set data = excluded.data, updated_at = now(), updated_by = 'google script';
  return 'ok';
end;
$$;
revoke all on function public.push_endcap_feed(text, jsonb) from public;
grant execute on function public.push_endcap_feed(text, jsonb) to anon, authenticated;
