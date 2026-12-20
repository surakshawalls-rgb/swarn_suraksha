begin;
alter table public.ss_spot_cache add column daily jsonb not null default '[]',
 add column history_after timestamptz not null default '-infinity';
-- Only one worker may spend the daily history allowance.
create function public.ss_claim_history() returns boolean language plpgsql security invoker set search_path='' as $$
begin
 update public.ss_spot_cache set history_after=clock_timestamp()+interval '24 hours'
 where id and history_after<=clock_timestamp();
 return found;
end $$;
revoke execute on function public.ss_claim_history() from public,anon,authenticated;
grant execute on function public.ss_claim_history() to service_role;
-- The existing public price endpoint records validated pairs via ss_record_spot.
select cron.schedule('ss-hourly-spot-inr','31 * * * *',$job$
 select net.http_get(url:='https://woikgebywlobpjlihzej.supabase.co/functions/v1/spot-prices',timeout_milliseconds:=15000);
$job$);
commit;
