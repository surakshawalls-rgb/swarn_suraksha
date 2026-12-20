-- Read-only checks for the scheduled rate notification. Run in Supabase SQL Editor. Changes nothing.

-- Correlate the timer, provider switches and slot outcome without printing cron credentials.
-- A successful cron invocation alone does not imply that the HTTP request succeeded.
select j.active as timer_enabled, j.schedule as utc_schedule,
       p.enabled as provider_enabled,
       p.public_config->'automatic_refresh_enabled' as auto_refresh,
       r.start_time at time zone 'Asia/Kolkata' as last_invocation_ist,
       r.status as timer_status, s.slot_time, s.status as sync_status, s.error_code
from (select 1) anchor
left join cron.job j on j.jobname = 'ss-nebula-market-rate-sync'
left join public.metal_rate_sources p on p.provider_code = 'nebula'
left join lateral (
  select start_time, status from cron.job_run_details
  where jobid = j.jobid order by start_time desc limit 1
) r on true
left join public.ss_market_rate_schedule_slots s
  on s.provider_code = p.provider_code
 and r.start_time >= s.scheduled_at
 and r.start_time < s.scheduled_at + interval '15 minutes';

-- 1. Did the sync + alert run at 09:00, 12:00, 15:00 and 18:00 IST? (status: sent / partial / failed / skipped_unchanged / no_devices)
select id, created_at at time zone 'Asia/Kolkata' as ist_time, trigger_source, status,
       recipients, delivered, failed, pruned, title
from public.ss_rate_notifications
order by id desc
limit 15;

-- 2. Are phones registered? (0 active = nobody will receive anything)
select count(*) filter (where is_active) as active_devices, count(*) as total_devices,
       max(last_seen_at) as last_registration
from public.ss_push_devices;

-- 3. Is the scheduler calling the function four times daily? UTC cron: 30 3,6,9,12 * * *
select jobid, jobname, schedule, active from cron.job;
select jobid, status, return_message, start_time at time zone 'Asia/Kolkata' as ist_start
from cron.job_run_details
order by start_time desc
limit 10;
