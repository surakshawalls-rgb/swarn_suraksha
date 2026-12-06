-- Read-only checks for the 9 AM / 1 PM rate notification. Run in Supabase SQL Editor. Changes nothing.

-- 1. Did the sync + alert run at 9 AM and 1 PM? (status: sent / partial / failed / skipped_unchanged / no_devices)
select id, created_at at time zone 'Asia/Kolkata' as ist_time, trigger_source, status,
       recipients, delivered, failed, pruned, title
from public.ss_rate_notifications
order by id desc
limit 15;

-- 2. Are phones registered? (0 active = nobody will receive anything)
select count(*) filter (where is_active) as active_devices, count(*) as total_devices,
       max(last_seen_at) as last_registration
from public.ss_push_devices;

-- 3. Is the scheduler calling the function twice a day? (needs pg_cron; schedule is in UTC: 9:00 IST = 03:30, 13:00 IST = 07:30)
select jobid, jobname, schedule, active from cron.job;
select jobid, status, return_message, start_time at time zone 'Asia/Kolkata' as ist_start
from cron.job_run_details
order by start_time desc
limit 10;