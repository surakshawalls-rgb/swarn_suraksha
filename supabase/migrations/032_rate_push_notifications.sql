-- 032_rate_push_notifications.sql
-- Customer "gold & silver rates updated" push notifications (Android / Firebase Cloud Messaging).
--
-- Additive: creates two new tables and three functions. It does not touch any existing table.
-- Devices opt in from the app with NO account (same as the public /personal rates page), so registration
-- is a narrow anon-callable RPC; the tables themselves are never readable or writable by app users.
--
-- Apply after 031_girvi_topups.sql. Not yet applied to the hosted database.

BEGIN;

-- ---------------------------------------------------------------------------------------------
-- Registered devices
-- ---------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ss_push_devices (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  fcm_token     text        NOT NULL,
  platform      text        NOT NULL DEFAULT 'android',
  app_version   text,
  is_active     boolean     NOT NULL DEFAULT true,
  failure_count integer     NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ss_push_devices_platform_chk CHECK (platform = 'android'),
  CONSTRAINT ss_push_devices_token_len_chk CHECK (char_length(fcm_token) BETWEEN 100 AND 4096),
  CONSTRAINT ss_push_devices_token_chars_chk CHECK (fcm_token ~ '^[A-Za-z0-9_:.-]+$')
);

CREATE UNIQUE INDEX IF NOT EXISTS ss_push_devices_token_key ON public.ss_push_devices (fcm_token);
CREATE INDEX IF NOT EXISTS ss_push_devices_active_idx ON public.ss_push_devices (id) WHERE is_active;

ALTER TABLE public.ss_push_devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ss_push_devices FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ss_push_devices TO service_role;

-- ---------------------------------------------------------------------------------------------
-- One row per rate-alert attempt. Unique sync_run_id guarantees a sync run can never notify twice.
-- ---------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ss_rate_notifications (
  id            bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sync_run_id   bigint      UNIQUE,
  trigger_source text       NOT NULL,
  status        text        NOT NULL,
  rates         jsonb       NOT NULL,
  title         text        NOT NULL,
  body          text        NOT NULL,
  recipients    integer     NOT NULL DEFAULT 0,
  delivered     integer     NOT NULL DEFAULT 0,
  failed        integer     NOT NULL DEFAULT 0,
  pruned        integer     NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  completed_at  timestamptz,
  CONSTRAINT ss_rate_notifications_trigger_chk CHECK (trigger_source IN ('scheduled_sync', 'manual')),
  CONSTRAINT ss_rate_notifications_status_chk CHECK (status IN ('sending', 'sent', 'partial', 'failed', 'skipped_unchanged', 'no_devices'))
);

CREATE INDEX IF NOT EXISTS ss_rate_notifications_last_sent_idx
  ON public.ss_rate_notifications (id DESC) WHERE status IN ('sent', 'partial');

ALTER TABLE public.ss_rate_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ss_rate_notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.ss_rate_notifications TO service_role;

-- ---------------------------------------------------------------------------------------------
-- Opt in: called by the app (signed in or not) after Android hands it an FCM token.
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ss_register_push_device(
  p_token       text,
  p_platform    text DEFAULT 'android',
  p_app_version text DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_token IS NULL OR char_length(p_token) NOT BETWEEN 100 AND 4096 OR p_token !~ '^[A-Za-z0-9_:.-]+$' THEN
    RAISE EXCEPTION 'Invalid device token' USING ERRCODE = '22023';
  END IF;
  IF p_platform IS DISTINCT FROM 'android' THEN
    RAISE EXCEPTION 'Unsupported platform' USING ERRCODE = '22023';
  END IF;

  -- Abuse guard: this function is callable without an account.
  IF (SELECT count(*) FROM public.ss_push_devices WHERE is_active) >= 50000 THEN
    RAISE EXCEPTION 'Device limit reached' USING ERRCODE = '54000';
  END IF;

  INSERT INTO public.ss_push_devices (fcm_token, platform, app_version)
  VALUES (p_token, 'android', left(p_app_version, 32))
  ON CONFLICT (fcm_token) DO UPDATE
    SET is_active     = true,
        failure_count = 0,
        last_seen_at  = now(),
        app_version   = COALESCE(excluded.app_version, public.ss_push_devices.app_version);
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- Opt out: the token itself is the proof of ownership.
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ss_unregister_push_device(p_token text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.ss_push_devices WHERE fcm_token = p_token;
$$;

-- ---------------------------------------------------------------------------------------------
-- Delivery bookkeeping, service role only (called by the Edge Function after each send).
--   p_ok     delivered: failure counter reset
--   p_failed rejected for that token: one strike; five strikes in a row deactivate the device
--   p_gone   FCM says the token is dead (app uninstalled): delete
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ss_push_record_results(
  p_ok     text[] DEFAULT '{}',
  p_failed text[] DEFAULT '{}',
  p_gone   text[] DEFAULT '{}'
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_gone IS NOT NULL AND cardinality(p_gone) > 0 THEN
    DELETE FROM public.ss_push_devices WHERE fcm_token = ANY (p_gone);
  END IF;
  IF p_ok IS NOT NULL AND cardinality(p_ok) > 0 THEN
    UPDATE public.ss_push_devices SET failure_count = 0
    WHERE fcm_token = ANY (p_ok) AND failure_count > 0;
  END IF;
  IF p_failed IS NOT NULL AND cardinality(p_failed) > 0 THEN
    UPDATE public.ss_push_devices
    SET failure_count = failure_count + 1,
        is_active     = (failure_count + 1) < 5
    WHERE fcm_token = ANY (p_failed);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.ss_register_push_device(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ss_unregister_push_device(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ss_push_record_results(text[], text[], text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ss_register_push_device(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ss_unregister_push_device(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ss_push_record_results(text[], text[], text[]) TO service_role;

COMMIT;