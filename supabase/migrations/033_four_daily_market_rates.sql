-- Keep the existing job credentials, RPC permissions and atomic slot claims.
do $migration$
declare
  job_id bigint;
  definition text := pg_get_functiondef('public.ss_begin_scheduled_market_rate_sync()'::regprocedure);
  old_window text := substring(definition from 'ELSIF v_local_now[^;]+;');
  new_windows text;
begin
  select jobid into strict job_id from cron.job
    where jobname = 'ss-nebula-market-rate-sync' and active
      and schedule in ('30 3,7 * * *','30 3,6,9,12 * * *');
  if current_setting('cron.timezone') not in ('GMT','UTC') then
    raise exception 'Expected UTC cron';
  end if;
  if old_window like '%13:00:00%13:15:00%13:00:00%' then
    select string_agg(replace(old_window, '13:', h || ':'), E'\n    ' order by h)
      into new_windows from unnest(array['12','15','18']) as t(h);
    execute replace(definition, old_window, new_windows);
  elsif old_window is null or definition not like '%12:15:00%15:15:00%18:15:00%' then
    raise exception 'Unexpected scheduler definition';
  end if;
  alter table public.ss_market_rate_schedule_slots
    drop constraint ss_market_schedule_valid_time,
    add constraint ss_market_schedule_valid_time check (
      slot_time in ('09:00','12:00','15:00','18:00')
      or (schedule_date < date '2026-12-18' and slot_time = '13:00')
    );
  perform cron.alter_job(job_id, schedule := '30 3,6,9,12 * * *');
end;
$migration$;
