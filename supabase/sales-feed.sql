-- Lets the Google script (apps-script/SalesPush.gs) send the monthly sales into planogram_docs
-- row "feed:sales", which only signed-in staff can read. Run once in Supabase → SQL Editor,
-- after endcap-feed.sql. It uses the same secret, so only your script can do this.
create or replace function public.push_sales_feed(p_secret text, p_feed jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from private.feed_secret s where s.secret = p_secret) then
    raise exception 'wrong secret';
  end if;
  if jsonb_typeof(p_feed->'months') is distinct from 'array' or jsonb_typeof(p_feed->'rows') is distinct from 'array' then
    raise exception 'bad request';
  end if;
  insert into public.planogram_docs (id, data, updated_at, updated_by)
  values ('feed:sales', p_feed, now(), 'google script')
  on conflict (id) do update set data = excluded.data, updated_at = now(), updated_by = 'google script';
  return 'ok';
end;
$$;
revoke all on function public.push_sales_feed(text, jsonb) from public;
grant execute on function public.push_sales_feed(text, jsonb) to anon, authenticated;
