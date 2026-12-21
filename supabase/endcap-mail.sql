-- Lets the Google script (apps-script/EndcapPush.gs) pick up endcap emails that the site queued
-- (planogram_docs rows "outbox:<time>") and mark them sent. Run once in Supabase → SQL Editor,
-- after endcap-feed.sql. It uses the same secret, so only your script can do this.

-- Hands the script every queued email and marks it "sending", so nothing is sent twice.
create or replace function public.take_endcap_mail(p_secret text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  out jsonb;
begin
  if not exists (select 1 from private.feed_secret s where s.secret = p_secret) then
    raise exception 'wrong secret';
  end if;
  with q as (
    update public.planogram_docs d
       set data = jsonb_set(d.data, '{status}', '"sending"'), updated_at = now(), updated_by = 'google script'
     where d.id like 'outbox:%' and d.data->>'status' = 'queued'
    returning d.id, d.data
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'data', q.data)), '[]'::jsonb) into out from q;
  return out;
end;
$$;

-- Marks one email sent or failed. The picture is dropped then, to keep the database small.
create or replace function public.done_endcap_mail(p_secret text, p_id text, p_status text, p_note text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from private.feed_secret s where s.secret = p_secret) then
    raise exception 'wrong secret';
  end if;
  if p_id not like 'outbox:%' or p_status not in ('sent', 'failed') then
    raise exception 'bad request';
  end if;
  update public.planogram_docs
     set data = (data - 'image') || jsonb_build_object('status', p_status, 'note', p_note, 'done', now()),
         updated_at = now(), updated_by = 'google script'
   where id = p_id;
  return 'ok';
end;
$$;

revoke all on function public.take_endcap_mail(text) from public;
revoke all on function public.done_endcap_mail(text, text, text, text) from public;
grant execute on function public.take_endcap_mail(text) to anon, authenticated;
grant execute on function public.done_endcap_mail(text, text, text, text) to anon, authenticated;
