-- ArogyaSync Migration 004: Family Profiles & Consented RLS, Private Report Storage & OCR Provenance,
-- Timeline Markers (Medication/Habit Events), and WhatsApp Two-Way Logging (Server-Only).
-- Additive & idempotent: migrations 001-003 remain completely untouched.

CREATE SCHEMA IF NOT EXISTS private;

-- ============================================================================
-- 1. Family / Care Profiles & Explicit Consent Memberships
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.health_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  relationship text NOT NULL DEFAULT 'self'
    CHECK (relationship IN ('self', 'mother', 'father', 'spouse', 'child', 'other')),
  is_default boolean NOT NULL DEFAULT false,
  age integer CHECK (age IS NULL OR (age BETWEEN 1 AND 120)),
  sex text CHECK (sex IS NULL OR sex IN ('female', 'male', 'other')),
  height_cm numeric,
  weight_kg numeric,
  blood_group text,
  conditions jsonb NOT NULL DEFAULT '[]'::jsonb,
  medications jsonb NOT NULL DEFAULT '[]'::jsonb,
  allergies jsonb NOT NULL DEFAULT '[]'::jsonb,
  diet text,
  avatar text,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  reminders jsonb NOT NULL DEFAULT '{}'::jsonb,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  digest_opt_in boolean NOT NULL DEFAULT false,
  alert_channel text NOT NULL DEFAULT 'in_app'
    CHECK (alert_channel IN ('in_app', 'telegram', 'whatsapp', 'email', 'webhook')),
  alert_target text NOT NULL DEFAULT '',
  drift_dismissals jsonb NOT NULL DEFAULT '{}'::jsonb,
  consent_confirmed_at timestamptz NOT NULL DEFAULT now(),
  consent_method text NOT NULL DEFAULT 'self_account'
    CHECK (consent_method IN ('self_account', 'guardian_attestation', 'written_verbal_attestation')),
  consent_scope jsonb NOT NULL DEFAULT '{"records":true,"medications":true,"nutrition":true,"ai":true,"emergencyQr":true}'::jsonb,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS health_profiles_one_default_per_owner_idx
  ON public.health_profiles (owner_user_id)
  WHERE is_default = true;
CREATE INDEX IF NOT EXISTS health_profiles_owner_idx
  ON public.health_profiles (owner_user_id, is_default DESC, created_at ASC);

CREATE TABLE IF NOT EXISTS public.profile_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.health_profiles(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'manager' CHECK (role IN ('owner', 'manager')),
  consent_scope jsonb NOT NULL DEFAULT '{"records":true,"medications":true,"nutrition":true,"ai":true}'::jsonb,
  consented_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (profile_id, user_id)
);

CREATE INDEX IF NOT EXISTS profile_memberships_user_idx
  ON public.profile_memberships (user_id, profile_id)
  WHERE revoked_at IS NULL;

-- Non-recursive SECURITY DEFINER helper per Supabase RLS guidance.
CREATE OR REPLACE FUNCTION private.can_access_profile(p_profile_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.health_profiles hp
    WHERE hp.id = p_profile_id
      AND hp.revoked_at IS NULL
      AND (
        hp.owner_user_id = (SELECT auth.uid())
        OR EXISTS (
          SELECT 1
          FROM public.profile_memberships pm
          WHERE pm.profile_id = hp.id
            AND pm.user_id = (SELECT auth.uid())
            AND pm.revoked_at IS NULL
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION private.can_access_profile(uuid) FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_access_profile(uuid) TO authenticated, service_role;

ALTER TABLE public.health_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.health_profiles FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.health_profiles TO authenticated;
GRANT ALL ON public.health_profiles TO service_role;

DROP POLICY IF EXISTS "health_profiles_select" ON public.health_profiles;
DROP POLICY IF EXISTS "health_profiles_insert" ON public.health_profiles;
DROP POLICY IF EXISTS "health_profiles_update" ON public.health_profiles;
DROP POLICY IF EXISTS "health_profiles_delete" ON public.health_profiles;
CREATE POLICY "health_profiles_select" ON public.health_profiles
  FOR SELECT TO authenticated
  USING (
    owner_user_id = (SELECT auth.uid())
    OR (
      revoked_at IS NULL
      AND EXISTS (
        SELECT 1 FROM public.profile_memberships pm
        WHERE pm.profile_id = health_profiles.id
          AND pm.user_id = (SELECT auth.uid())
          AND pm.revoked_at IS NULL
      )
    )
  );
CREATE POLICY "health_profiles_insert" ON public.health_profiles
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = (SELECT auth.uid()));
CREATE POLICY "health_profiles_update" ON public.health_profiles
  FOR UPDATE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()))
  WITH CHECK (owner_user_id = (SELECT auth.uid()));
CREATE POLICY "health_profiles_delete" ON public.health_profiles
  FOR DELETE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()) AND is_default = false);

ALTER TABLE public.profile_memberships ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profile_memberships FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profile_memberships TO authenticated;
GRANT ALL ON public.profile_memberships TO service_role;

DROP POLICY IF EXISTS "profile_memberships_select" ON public.profile_memberships;
DROP POLICY IF EXISTS "profile_memberships_manage_owner" ON public.profile_memberships;
CREATE POLICY "profile_memberships_select" ON public.profile_memberships
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.health_profiles hp
      WHERE hp.id = profile_memberships.profile_id
        AND hp.owner_user_id = (SELECT auth.uid())
    )
  );
CREATE POLICY "profile_memberships_manage_owner" ON public.profile_memberships
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.health_profiles hp
      WHERE hp.id = profile_memberships.profile_id
        AND hp.owner_user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.health_profiles hp
      WHERE hp.id = profile_memberships.profile_id
        AND hp.owner_user_id = (SELECT auth.uid())
    )
  );

-- ============================================================================
-- 2. Backfill Default "Self" Profile & Add profile_id + OCR Provenance Columns
-- ============================================================================

INSERT INTO public.health_profiles (
  owner_user_id, full_name, relationship, is_default, age, sex, height_cm, weight_kg,
  blood_group, conditions, medications, allergies, diet, avatar, settings, reminders,
  timezone, digest_opt_in, alert_channel, alert_target, drift_dismissals,
  consent_confirmed_at, consent_method
)
SELECT
  p.id, COALESCE(p.full_name, ''), 'self', true, p.age, p.sex, p.height_cm, p.weight_kg,
  p.blood_group, COALESCE(p.conditions, '[]'::jsonb), COALESCE(p.medications, '[]'::jsonb),
  COALESCE(p.allergies, '[]'::jsonb), p.diet, p.avatar, COALESCE(p.settings, '{}'::jsonb),
  COALESCE(p.reminders, '{}'::jsonb), COALESCE(p.timezone, 'Asia/Kolkata'),
  COALESCE(p.digest_opt_in, false), COALESCE(p.alert_channel, 'in_app'),
  COALESCE(p.alert_target, ''), COALESCE(p.drift_dismissals, '{}'::jsonb),
  COALESCE(p.created_at, now()), 'self_account'
FROM public.profiles p
WHERE NOT EXISTS (
  SELECT 1 FROM public.health_profiles hp
  WHERE hp.owner_user_id = p.id AND hp.is_default = true
);

-- Ensure any auth user with records but no public.profiles row also receives a default Self profile.
INSERT INTO public.health_profiles (owner_user_id, full_name, relationship, is_default, consent_method)
SELECT u.id, COALESCE(u.raw_user_meta_data->>'full_name', ''), 'self', true, 'self_account'
FROM auth.users u
WHERE NOT EXISTS (
  SELECT 1 FROM public.health_profiles hp
  WHERE hp.owner_user_id = u.id AND hp.is_default = true
);

INSERT INTO public.profile_memberships (profile_id, user_id, role, consented_at)
SELECT hp.id, hp.owner_user_id, 'owner', hp.consent_confirmed_at
FROM public.health_profiles hp
WHERE hp.is_default = true
ON CONFLICT (profile_id, user_id) DO NOTHING;

-- OCR provenance columns on checkups & lab_report_snapshots
ALTER TABLE public.checkups ADD COLUMN IF NOT EXISTS profile_id uuid REFERENCES public.health_profiles(id) ON DELETE CASCADE;
ALTER TABLE public.checkups ADD COLUMN IF NOT EXISTS report_storage_path text;
ALTER TABLE public.checkups ADD COLUMN IF NOT EXISTS report_page_count integer;
ALTER TABLE public.checkups ADD COLUMN IF NOT EXISTS ocr_boxes jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.lab_report_snapshots ADD COLUMN IF NOT EXISTS profile_id uuid REFERENCES public.health_profiles(id) ON DELETE CASCADE;
ALTER TABLE public.lab_report_snapshots ADD COLUMN IF NOT EXISTS report_storage_path text;
ALTER TABLE public.lab_report_snapshots ADD COLUMN IF NOT EXISTS report_page_count integer;
ALTER TABLE public.lab_report_snapshots ADD COLUMN IF NOT EXISTS ocr_boxes jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.ai_consultations ADD COLUMN IF NOT EXISTS profile_id uuid REFERENCES public.health_profiles(id) ON DELETE CASCADE;
ALTER TABLE public.medications ADD COLUMN IF NOT EXISTS profile_id uuid REFERENCES public.health_profiles(id) ON DELETE CASCADE;
ALTER TABLE public.medication_logs ADD COLUMN IF NOT EXISTS profile_id uuid REFERENCES public.health_profiles(id) ON DELETE CASCADE;
ALTER TABLE public.calorie_logs ADD COLUMN IF NOT EXISTS profile_id uuid REFERENCES public.health_profiles(id) ON DELETE CASCADE;
ALTER TABLE public.meal_pill_triggers ADD COLUMN IF NOT EXISTS profile_id uuid REFERENCES public.health_profiles(id) ON DELETE CASCADE;
ALTER TABLE public.weekly_digests ADD COLUMN IF NOT EXISTS profile_id uuid REFERENCES public.health_profiles(id) ON DELETE CASCADE;
ALTER TABLE public.escalation_deliveries ADD COLUMN IF NOT EXISTS profile_id uuid REFERENCES public.health_profiles(id) ON DELETE CASCADE;
ALTER TABLE public.emergency_cards ADD COLUMN IF NOT EXISTS profile_id uuid REFERENCES public.health_profiles(id) ON DELETE CASCADE;
ALTER TABLE public.doctor_summary_snapshots ADD COLUMN IF NOT EXISTS profile_id uuid REFERENCES public.health_profiles(id) ON DELETE CASCADE;
ALTER TABLE public.caregiver_links ADD COLUMN IF NOT EXISTS profile_id uuid REFERENCES public.health_profiles(id) ON DELETE CASCADE;
ALTER TABLE public.caregiver_alerts ADD COLUMN IF NOT EXISTS profile_id uuid REFERENCES public.health_profiles(id) ON DELETE CASCADE;

-- Backfill every existing row to its owner's default Self profile.
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'checkups', 'ai_consultations', 'medications', 'medication_logs', 'calorie_logs',
    'lab_report_snapshots', 'meal_pill_triggers', 'weekly_digests', 'escalation_deliveries',
    'emergency_cards', 'doctor_summary_snapshots'
  ]
  LOOP
    EXECUTE format(
      'UPDATE public.%I t SET profile_id = hp.id FROM public.health_profiles hp WHERE t.profile_id IS NULL AND hp.owner_user_id = t.user_id AND hp.is_default = true',
      tbl
    );
  END LOOP;

  UPDATE public.caregiver_links cl
     SET profile_id = hp.id
    FROM public.health_profiles hp
   WHERE cl.profile_id IS NULL
     AND hp.owner_user_id = cl.patient_id
     AND hp.is_default = true;

  UPDATE public.caregiver_alerts ca
     SET profile_id = hp.id
    FROM public.health_profiles hp
   WHERE ca.profile_id IS NULL
     AND hp.owner_user_id = ca.patient_id
     AND hp.is_default = true;
END;
$$;

-- Enforce NOT NULL once backfilled cleanly.
DO $$
DECLARE
  tbl text;
  null_count bigint;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'checkups', 'ai_consultations', 'medications', 'medication_logs', 'calorie_logs',
    'lab_report_snapshots', 'meal_pill_triggers', 'weekly_digests', 'escalation_deliveries',
    'emergency_cards', 'doctor_summary_snapshots', 'caregiver_links', 'caregiver_alerts'
  ]
  LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE profile_id IS NULL', tbl) INTO null_count;
    IF null_count = 0 THEN
      EXECUTE format('ALTER TABLE public.%I ALTER COLUMN profile_id SET NOT NULL', tbl);
    END IF;
  END LOOP;
END;
$$;

-- Allow one isolated Emergency QR card per family profile (instead of 1 per auth account).
ALTER TABLE public.emergency_cards DROP CONSTRAINT IF EXISTS emergency_cards_user_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS emergency_cards_profile_unique_idx
  ON public.emergency_cards (profile_id);

-- Per-profile indexes
CREATE INDEX IF NOT EXISTS checkups_profile_recorded_idx ON public.checkups (profile_id, recorded_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS ai_consultations_profile_created_idx ON public.ai_consultations (profile_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS medications_profile_start_idx ON public.medications (profile_id, start_date, id);
CREATE INDEX IF NOT EXISTS medication_logs_profile_date_idx ON public.medication_logs (profile_id, date, id);
CREATE INDEX IF NOT EXISTS calorie_logs_profile_recorded_idx ON public.calorie_logs (profile_id, recorded_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS lab_report_snapshots_profile_date_idx ON public.lab_report_snapshots (profile_id, report_date DESC);

-- ============================================================================
-- 3. Profile-Scoped Consented RLS Policies (Revoking Consent Blocks Access Immediately)
-- ============================================================================

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'checkups', 'ai_consultations', 'medications', 'medication_logs', 'calorie_logs',
    'lab_report_snapshots', 'meal_pill_triggers', 'doctor_summary_snapshots', 'emergency_cards'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_select_own', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_insert_own', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_update_own', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_delete_own', tbl);
  END LOOP;
END;
$$;

-- Also drop shorthand policy names created in migration 003.
DROP POLICY IF EXISTS "meal_triggers_select_own" ON public.meal_pill_triggers;
DROP POLICY IF EXISTS "meal_triggers_insert_own" ON public.meal_pill_triggers;
DROP POLICY IF EXISTS "meal_triggers_update_own" ON public.meal_pill_triggers;
DROP POLICY IF EXISTS "meal_triggers_delete_own" ON public.meal_pill_triggers;
DROP POLICY IF EXISTS "doctor_snapshots_select_own" ON public.doctor_summary_snapshots;
DROP POLICY IF EXISTS "doctor_snapshots_insert_own" ON public.doctor_summary_snapshots;
DROP POLICY IF EXISTS "doctor_snapshots_update_own" ON public.doctor_summary_snapshots;
DROP POLICY IF EXISTS "doctor_snapshots_delete_own" ON public.doctor_summary_snapshots;
DROP POLICY IF EXISTS "lab_snapshots_select_own" ON public.lab_report_snapshots;
DROP POLICY IF EXISTS "lab_snapshots_insert_own" ON public.lab_report_snapshots;
DROP POLICY IF EXISTS "lab_snapshots_update_own" ON public.lab_report_snapshots;
DROP POLICY IF EXISTS "lab_snapshots_delete_own" ON public.lab_report_snapshots;

-- Recreate strict profile-scoped RLS policies.
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'checkups', 'ai_consultations', 'medications', 'medication_logs', 'calorie_logs',
    'lab_report_snapshots', 'meal_pill_triggers', 'doctor_summary_snapshots', 'emergency_cards'
  ]
  LOOP
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (private.can_access_profile(profile_id))',
      tbl || '_profile_select', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (private.can_access_profile(profile_id) AND user_id = (SELECT auth.uid()))',
      tbl || '_profile_insert', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (private.can_access_profile(profile_id)) WITH CHECK (private.can_access_profile(profile_id))',
      tbl || '_profile_update', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (private.can_access_profile(profile_id))',
      tbl || '_profile_delete', tbl
    );
  END LOOP;
END;
$$;

DROP POLICY IF EXISTS "weekly_digests_select_own" ON public.weekly_digests;
DROP POLICY IF EXISTS "weekly_digests_delete_own" ON public.weekly_digests;
DROP POLICY IF EXISTS "weekly_digests_profile_select" ON public.weekly_digests;
DROP POLICY IF EXISTS "weekly_digests_profile_delete" ON public.weekly_digests;
CREATE POLICY "weekly_digests_profile_select" ON public.weekly_digests
  FOR SELECT TO authenticated USING (private.can_access_profile(profile_id));
CREATE POLICY "weekly_digests_profile_delete" ON public.weekly_digests
  FOR DELETE TO authenticated USING (private.can_access_profile(profile_id));

DROP POLICY IF EXISTS "escalation_deliveries_select_own" ON public.escalation_deliveries;
DROP POLICY IF EXISTS "escalation_deliveries_profile_select" ON public.escalation_deliveries;
CREATE POLICY "escalation_deliveries_profile_select" ON public.escalation_deliveries
  FOR SELECT TO authenticated USING (private.can_access_profile(profile_id));

-- Atomic dose + stock RPC supporting family profile_id (preserves v1 RPC untouched).
CREATE OR REPLACE FUNCTION public.record_dose_with_stock_v2(
  p_log_id text,
  p_user_id uuid,
  p_profile_id uuid,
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
SET search_path = public, private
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
  IF v_caller IS NOT NULL AND NOT private.can_access_profile(p_profile_id) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  IF p_status NOT IN ('pending', 'taken', 'skipped', 'snoozed') THEN
    RAISE EXCEPTION 'invalid_status';
  END IF;

  SELECT m.stock_count, COALESCE(m.units_per_dose, 1)
    INTO v_stock, v_units
    FROM public.medications m
   WHERE m.id = p_medication_id
     AND m.profile_id = p_profile_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'medication_not_found';
  END IF;

  SELECT ml.stock_decremented
    INTO v_prev_dec
    FROM public.medication_logs ml
   WHERE ml.id = p_log_id
     AND ml.profile_id = p_profile_id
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
         AND profile_id = p_profile_id;
    END IF;
  END IF;

  INSERT INTO public.medication_logs (
    id, user_id, profile_id, medication_id, date, time, status, snoozed_until, taken_at, stock_decremented, updated_at
  )
  VALUES (
    p_log_id,
    p_user_id,
    p_profile_id,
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
  WHERE public.medication_logs.profile_id = p_profile_id;

  RETURN QUERY SELECT p_log_id, v_stock, v_next_dec, v_delta;
END;
$$;

REVOKE ALL ON FUNCTION public.record_dose_with_stock_v2(text, uuid, uuid, uuid, text, text, text, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_dose_with_stock_v2(text, uuid, uuid, uuid, text, text, text, timestamptz, timestamptz) TO authenticated, service_role;

-- ============================================================================
-- 4. Private Storage Bucket for Uploaded Lab Reports (Signed URLs Only)
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'lab-reports',
      'lab-reports',
      false,
      10485760,
      ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
    )
    ON CONFLICT (id) DO UPDATE SET
      public = false,
      file_size_limit = 10485760,
      allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
    DROP POLICY IF EXISTS "lab_reports_select_consented" ON storage.objects;
    DROP POLICY IF EXISTS "lab_reports_insert_consented" ON storage.objects;
    DROP POLICY IF EXISTS "lab_reports_update_consented" ON storage.objects;
    DROP POLICY IF EXISTS "lab_reports_delete_consented" ON storage.objects;

    CREATE POLICY "lab_reports_select_consented" ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id = 'lab-reports'
        AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        AND private.can_access_profile(((storage.foldername(name))[1])::uuid)
      );

    CREATE POLICY "lab_reports_insert_consented" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'lab-reports'
        AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        AND private.can_access_profile(((storage.foldername(name))[1])::uuid)
      );

    CREATE POLICY "lab_reports_update_consented" ON storage.objects
      FOR UPDATE TO authenticated
      USING (
        bucket_id = 'lab-reports'
        AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        AND private.can_access_profile(((storage.foldername(name))[1])::uuid)
      );

    CREATE POLICY "lab_reports_delete_consented" ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id = 'lab-reports'
        AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        AND private.can_access_profile(((storage.foldername(name))[1])::uuid)
      );
  END IF;
END;
$$;

-- ============================================================================
-- 5. Timeline Events (Medicine Start/Stop/Dose Change & Tracked Habits)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.timeline_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.health_profiles(id) ON DELETE CASCADE,
  medication_id uuid REFERENCES public.medications(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('medication_start', 'medication_stop', 'dose_change', 'habit')),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 80),
  detail text NOT NULL DEFAULT '' CHECK (char_length(detail) <= 160),
  event_date text NOT NULL CHECK (event_date ~ '^\d{4}-\d{2}-\d{2}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS timeline_events_profile_date_idx
  ON public.timeline_events (profile_id, event_date DESC, created_at DESC);

ALTER TABLE public.timeline_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.timeline_events FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.timeline_events TO authenticated;
GRANT ALL ON public.timeline_events TO service_role;

DROP POLICY IF EXISTS "timeline_events_profile_select" ON public.timeline_events;
DROP POLICY IF EXISTS "timeline_events_profile_insert" ON public.timeline_events;
DROP POLICY IF EXISTS "timeline_events_profile_update" ON public.timeline_events;
DROP POLICY IF EXISTS "timeline_events_profile_delete" ON public.timeline_events;
CREATE POLICY "timeline_events_profile_select" ON public.timeline_events
  FOR SELECT TO authenticated USING (private.can_access_profile(profile_id));
CREATE POLICY "timeline_events_profile_insert" ON public.timeline_events
  FOR INSERT TO authenticated WITH CHECK (private.can_access_profile(profile_id) AND user_id = (SELECT auth.uid()));
CREATE POLICY "timeline_events_profile_update" ON public.timeline_events
  FOR UPDATE TO authenticated USING (private.can_access_profile(profile_id)) WITH CHECK (private.can_access_profile(profile_id));
CREATE POLICY "timeline_events_profile_delete" ON public.timeline_events
  FOR DELETE TO authenticated USING (private.can_access_profile(profile_id));

-- ============================================================================
-- 6. WhatsApp Two-Way Logging (Server-Only; ZERO Client Access)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.whatsapp_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.health_profiles(id) ON DELETE CASCADE,
  phone_e164 text NOT NULL CHECK (phone_e164 ~ '^\+[1-9]\d{7,14}$'),
  verification_code_hash text,
  code_expires_at timestamptz,
  verified_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_links_active_phone_idx
  ON public.whatsapp_links (phone_e164)
  WHERE verified_at IS NOT NULL AND revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS whatsapp_links_user_idx
  ON public.whatsapp_links (user_id, created_at DESC);

ALTER TABLE public.whatsapp_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.whatsapp_links FROM anon, authenticated;
GRANT ALL ON public.whatsapp_links TO service_role;

CREATE TABLE IF NOT EXISTS public.whatsapp_processed_messages (
  wamid text PRIMARY KEY,
  received_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.whatsapp_processed_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.whatsapp_processed_messages FROM anon, authenticated;
GRANT ALL ON public.whatsapp_processed_messages TO service_role;

CREATE TABLE IF NOT EXISTS public.whatsapp_pending_confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.health_profiles(id) ON DELETE CASCADE,
  phone_e164 text NOT NULL,
  intent_type text NOT NULL CHECK (intent_type IN ('vitals', 'dose')),
  payload jsonb NOT NULL,
  summary_text text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'cancelled', 'expired')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS whatsapp_pending_phone_status_idx
  ON public.whatsapp_pending_confirmations (phone_e164, status, expires_at DESC);

ALTER TABLE public.whatsapp_pending_confirmations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.whatsapp_pending_confirmations FROM anon, authenticated;
GRANT ALL ON public.whatsapp_pending_confirmations TO service_role;

-- ============================================================================
-- 7. Realtime Publication
-- ============================================================================

DO $$
DECLARE
  tbl text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY['health_profiles', 'timeline_events']
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
      END IF;
    END LOOP;
  END IF;
END;
$$;
