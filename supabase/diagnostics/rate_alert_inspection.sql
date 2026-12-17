-- Read-only checks for the scheduled rate notification. Run in Supabase SQL Editor. Changes nothing.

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