begin;
alter table public.ss_spot_cache add column ohlc jsonb not null default '{}',
 add column ohlc_after timestamptz not null default '-infinity';
create function public.ss_claim_ohlc() returns boolean language plpgsql security invoker set search_path='' as $$
begin
 update public.ss_spot_cache set ohlc_after=clock_timestamp()+interval '119 minutes'
 where id and ohlc_after<=clock_timestamp();
 return found;
end $$;
revoke execute on function public.ss_claim_ohlc() from public,anon,authenticated;
grant execute on function public.ss_claim_ohlc() to service_role;
select cron.schedule('ss-spot-ohlc','35 */2 * * *',$job$
 select net.http_get(url:='https://woikgebywlobpjlihzej.supabase.co/functions/v1/spot-prices?summary=1',timeout_milliseconds:=30000);
$job$);
commit;
