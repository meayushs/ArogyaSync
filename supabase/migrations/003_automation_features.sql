-- ArogyaSync Phase 4: 6 Automated Set-and-Forget Features
-- Idempotent: safe to run repeatedly on an existing Mumbai Supabase (ap-south-1) database.
-- Features: Auto-Escalation Dose Ladder, Atomic Stock/Refill Tracking, Meal-Anchored Triggers
-- & Timezone Auto-Shift, Adaptive Timing (Snooze Drift), Weekly Health Digest, Lab Trend Watcher.

-- 1. Profile automation preferences
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'Asia/Kolkata';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS digest_opt_in boolean NOT NULL DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS alert_channel text NOT NULL DEFAULT 'in_app';
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_alert_channel_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_alert_channel_check
  CHECK (alert_channel IN ('in_app', 'telegram', 'whatsapp', 'email', 'webhook'));
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS alert_target text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS drift_dismissals jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 2. Medication inventory tracking & meal-anchor fields
ALTER TABLE public.medications ADD COLUMN IF NOT EXISTS stock_count numeric;
ALTER TABLE public.medications DROP CONSTRAINT IF EXISTS medications_stock_count_check;
ALTER TABLE public.medications ADD CONSTRAINT medications_stock_count_check
  CHECK (stock_count IS NULL OR stock_count >= 0);
ALTER TABLE public.medications ADD COLUMN IF NOT EXISTS units_per_dose numeric NOT NULL DEFAULT 1;
ALTER TABLE public.medications DROP CONSTRAINT IF EXISTS medications_units_per_dose_check;
ALTER TABLE public.medications ADD CONSTRAINT medications_units_per_dose_check
  CHECK (units_per_dose > 0 AND units_per_dose <= 20);
ALTER TABLE public.medications ADD COLUMN IF NOT EXISTS low_stock_days integer NOT NULL DEFAULT 5;
ALTER TABLE public.medications DROP CONSTRAINT IF EXISTS medications_low_stock_days_check;
ALTER TABLE public.medications ADD CONSTRAINT medications_low_stock_days_check
  CHECK (low_stock_days BETWEEN 1 AND 30);
ALTER TABLE public.medications ADD COLUMN IF NOT EXISTS expiry_date text;
ALTER TABLE public.medications ADD COLUMN IF NOT EXISTS is_prn boolean NOT NULL DEFAULT false;
ALTER TABLE public.medications ADD COLUMN IF NOT EXISTS meal_anchor text;
ALTER TABLE public.medications DROP CONSTRAINT IF EXISTS medications_meal_anchor_check;
ALTER TABLE public.medications ADD CONSTRAINT medications_meal_anchor_check
  CHECK (meal_anchor IS NULL OR meal_anchor IN ('breakfast', 'lunch', 'dinner'));
ALTER TABLE public.medications ADD COLUMN IF NOT EXISTS meal_offset_minutes integer NOT NULL DEFAULT 20;
ALTER TABLE public.medications DROP CONSTRAINT IF EXISTS medications_meal_offset_check;
ALTER TABLE public.medications ADD CONSTRAINT medications_meal_offset_check
  CHECK (meal_offset_minutes BETWEEN 0 AND 120);

-- 3. Dose logs: exact taken timestamp (for Snooze Drift learning) + atomic stock flag
ALTER TABLE public.medication_logs ADD COLUMN IF NOT EXISTS taken_at timestamptz;
ALTER TABLE public.medication_logs ADD COLUMN IF NOT EXISTS stock_decremented boolean NOT NULL DEFAULT false;

-- 4. Atomic RPC for double-tap-safe stock decrement / restore on dose logging
CREATE OR REPLACE FUNCTION public.record_dose_with_stock(
  p_log_id text,
  p_user_id uuid,
  p_medication_id uuid,
  p_date text,
  p_time text,
  p_status text,
  p_snoozed_until timestamptz,
  p_taken_at timestamptz
)
RETURNS TABLE (
  log_id text,
  new_stock numeric,
  stock_decremented boolean,
  applied_delta numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_prev_dec boolean := false;
  v_units numeric := 1;
  v_stock numeric := NULL;
  v_next_dec boolean := false;
  v_delta numeric := 0;
  v_now timestamptz := now();
BEGIN
  -- Enforce caller ownership unless running via service_role (where auth.uid() is NULL).
  IF v_caller IS NOT NULL AND v_caller <> p_user_id THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  IF p_status NOT IN ('pending', 'taken', 'skipped', 'snoozed') THEN
    RAISE EXCEPTION 'invalid_status';
  END IF;

  SELECT m.stock_count, COALESCE(m.units_per_dose, 1)
    INTO v_stock, v_units
    FROM public.medications m
   WHERE m.id = p_medication_id
     AND m.user_id = p_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'medication_not_found';
  END IF;

  SELECT ml.stock_decremented
    INTO v_prev_dec
    FROM public.medication_logs ml
   WHERE ml.id = p_log_id
     AND ml.user_id = p_user_id
   FOR UPDATE;

  v_prev_dec := COALESCE(v_prev_dec, false);

  IF v_stock IS NOT NULL THEN
    IF p_status = 'taken' AND NOT v_prev_dec THEN
      v_delta := -LEAST(v_stock, v_units);
      v_stock := GREATEST(0, v_stock - v_units);
      v_next_dec := true;
    ELSIF p_status <> 'taken' AND v_prev_dec THEN
      v_delta := v_units;
      v_stock := v_stock + v_units;
      v_next_dec := false;
    ELSE
      v_next_dec := v_prev_dec;
    END IF;

    IF v_delta <> 0 THEN
      UPDATE public.medications
         SET stock_count = v_stock,
             updated_at = v_now
       WHERE id = p_medication_id
         AND user_id = p_user_id;
    END IF;
  END IF;

  INSERT INTO public.medication_logs (
    id, user_id, medication_id, date, time, status, snoozed_until, taken_at, stock_decremented, updated_at
  )
  VALUES (
    p_log_id,
    p_user_id,
    p_medication_id,
    p_date,
    p_time,
    p_status,
    p_snoozed_until,
    CASE WHEN p_status = 'taken' THEN COALESCE(p_taken_at, v_now) ELSE NULL END,
    v_next_dec,
    v_now
  )
  ON CONFLICT (id) DO UPDATE SET
    status = EXCLUDED.status,
    snoozed_until = EXCLUDED.snoozed_until,
    taken_at = CASE
      WHEN EXCLUDED.status = 'taken' THEN COALESCE(public.medication_logs.taken_at, EXCLUDED.taken_at, v_now)
      ELSE NULL
    END,
    stock_decremented = EXCLUDED.stock_decremented,
    updated_at = v_now
  WHERE public.medication_logs.user_id = p_user_id;

  RETURN QUERY SELECT p_log_id, v_stock, v_next_dec, v_delta;
END;
$$;

REVOKE ALL ON FUNCTION public.record_dose_with_stock(text, uuid, uuid, text, text, text, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_dose_with_stock(text, uuid, uuid, text, text, text, timestamptz, timestamptz) TO authenticated, service_role;

-- 5. Escalation delivery ledger (idempotent T+0 / T+15 / T+45 audit trail)
CREATE TABLE IF NOT EXISTS public.escalation_deliveries (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  medication_id uuid NOT NULL,
  scheduled_date text NOT NULL,
  scheduled_time text NOT NULL,
  tier integer NOT NULL CHECK (tier IN (0, 15, 45)),
  channel text NOT NULL,
  status text NOT NULL CHECK (status IN ('sent', 'skipped', 'failed')),
  reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS escalation_deliveries_user_date_idx
  ON public.escalation_deliveries (user_id, scheduled_date DESC);

ALTER TABLE public.escalation_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.escalation_deliveries FROM anon;
GRANT SELECT ON public.escalation_deliveries TO authenticated;
GRANT ALL ON public.escalation_deliveries TO service_role;

DROP POLICY IF EXISTS "escalation_deliveries_select_own" ON public.escalation_deliveries;
CREATE POLICY "escalation_deliveries_select_own" ON public.escalation_deliveries
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);

-- 6. Meal-anchored pill triggers (UNIQUE prevents duplicate triggers when logging 2 breakfasts)
CREATE TABLE IF NOT EXISTS public.meal_pill_triggers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  medication_id uuid NOT NULL REFERENCES public.medications(id) ON DELETE CASCADE,
  calorie_log_id uuid,
  meal_date text NOT NULL,
  meal_type text NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner')),
  fire_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'cancelled', 'taken')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, medication_id, meal_date, meal_type)
);
CREATE INDEX IF NOT EXISTS meal_pill_triggers_due_idx
  ON public.meal_pill_triggers (status, fire_at)
  WHERE status = 'queued';
CREATE INDEX IF NOT EXISTS meal_pill_triggers_user_date_idx
  ON public.meal_pill_triggers (user_id, meal_date DESC);

ALTER TABLE public.meal_pill_triggers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meal_pill_triggers FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.meal_pill_triggers TO authenticated;
GRANT ALL ON public.meal_pill_triggers TO service_role;

DROP POLICY IF EXISTS "meal_triggers_select_own" ON public.meal_pill_triggers;
DROP POLICY IF EXISTS "meal_triggers_insert_own" ON public.meal_pill_triggers;
DROP POLICY IF EXISTS "meal_triggers_update_own" ON public.meal_pill_triggers;
DROP POLICY IF EXISTS "meal_triggers_delete_own" ON public.meal_pill_triggers;
CREATE POLICY "meal_triggers_select_own" ON public.meal_pill_triggers
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "meal_triggers_insert_own" ON public.meal_pill_triggers
  FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "meal_triggers_update_own" ON public.meal_pill_triggers
  FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "meal_triggers_delete_own" ON public.meal_pill_triggers
  FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

-- 7. Automated Weekly Health Digest archive (UNIQUE prevents duplicate cron retries)
CREATE TABLE IF NOT EXISTS public.weekly_digests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  week_start text NOT NULL,
  week_end text NOT NULL,
  stats jsonb NOT NULL DEFAULT '{}'::jsonb,
  bullets jsonb NOT NULL DEFAULT '[]'::jsonb,
  source text NOT NULL DEFAULT 'deterministic' CHECK (source IN ('groq', 'deterministic')),
  delivered_channels jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, week_start)
);
CREATE INDEX IF NOT EXISTS weekly_digests_user_created_idx
  ON public.weekly_digests (user_id, week_start DESC);

ALTER TABLE public.weekly_digests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.weekly_digests FROM anon;
GRANT SELECT, DELETE ON public.weekly_digests TO authenticated;
GRANT ALL ON public.weekly_digests TO service_role;

DROP POLICY IF EXISTS "weekly_digests_select_own" ON public.weekly_digests;
DROP POLICY IF EXISTS "weekly_digests_delete_own" ON public.weekly_digests;
CREATE POLICY "weekly_digests_select_own" ON public.weekly_digests
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "weekly_digests_delete_own" ON public.weekly_digests
  FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

-- 8. Auto-Tracked Lab Trend Watcher snapshots (deduped per user via SHA-256 content_hash)
CREATE TABLE IF NOT EXISTS public.lab_report_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  content_hash text NOT NULL CHECK (char_length(content_hash) = 64),
  report_date text NOT NULL,
  title text NOT NULL DEFAULT 'Lab report',
  source_name text NOT NULL DEFAULT '',
  biomarkers jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, content_hash)
);
CREATE INDEX IF NOT EXISTS lab_report_snapshots_user_date_idx
  ON public.lab_report_snapshots (user_id, report_date DESC);

ALTER TABLE public.lab_report_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lab_report_snapshots FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lab_report_snapshots TO authenticated;
GRANT ALL ON public.lab_report_snapshots TO service_role;

DROP POLICY IF EXISTS "lab_snapshots_select_own" ON public.lab_report_snapshots;
DROP POLICY IF EXISTS "lab_snapshots_insert_own" ON public.lab_report_snapshots;
DROP POLICY IF EXISTS "lab_snapshots_update_own" ON public.lab_report_snapshots;
DROP POLICY IF EXISTS "lab_snapshots_delete_own" ON public.lab_report_snapshots;
CREATE POLICY "lab_snapshots_select_own" ON public.lab_report_snapshots
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "lab_snapshots_insert_own" ON public.lab_report_snapshots
  FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "lab_snapshots_update_own" ON public.lab_report_snapshots
  FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "lab_snapshots_delete_own" ON public.lab_report_snapshots
  FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

-- 9. Realtime publication for meal triggers & weekly digests
DO $$
DECLARE
  tbl text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY['meal_pill_triggers', 'weekly_digests', 'lab_report_snapshots']
    LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
      END IF;
    END LOOP;
  END IF;
END;
$$;
