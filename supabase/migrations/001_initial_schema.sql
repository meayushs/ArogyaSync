-- ArogyaSync Phase 1: Complete MongoDB -> Supabase Postgres migration
-- Idempotent: safe to run repeatedly on an existing Supabase project.
-- Every user-owned table uses Row Level Security (RLS) scoped strictly to auth.uid() = user_id.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. User Profiles (replaces MongoDB `users` collection; extends existing public.profiles)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  age integer CHECK (age IS NULL OR (age BETWEEN 1 AND 120)),
  sex text CHECK (sex IS NULL OR sex IN ('female', 'male', 'other')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Safely expand sex constraint to include 'other' (matches app schema).
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_sex_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_sex_check CHECK (sex IS NULL OR sex IN ('female', 'male', 'other'));

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS height_cm numeric;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS weight_kg numeric;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS blood_group text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS conditions jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS medications jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS allergies jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS diet text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS settings jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS reminders jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

DROP POLICY IF EXISTS "Users read their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users create their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users update their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users delete their own profile" ON public.profiles;
CREATE POLICY "Users read their own profile" ON public.profiles FOR SELECT TO authenticated USING ((select auth.uid()) = id);
CREATE POLICY "Users create their own profile" ON public.profiles FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = id);
CREATE POLICY "Users update their own profile" ON public.profiles FOR UPDATE TO authenticated USING ((select auth.uid()) = id) WITH CHECK ((select auth.uid()) = id);
CREATE POLICY "Users delete their own profile" ON public.profiles FOR DELETE TO authenticated USING ((select auth.uid()) = id);

-- 2. Checkups / Vitals / Labs / Prescriptions (replaces MongoDB `checkups`)
CREATE TABLE IF NOT EXISTS public.checkups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL DEFAULT 'manual',
  kind text NOT NULL CHECK (kind IN ('vitals', 'lab', 'prescription')),
  title text,
  origin text,
  note text,
  raw_file_name text,
  panels jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS checkups_user_recorded_idx ON public.checkups (user_id, recorded_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS checkups_user_created_idx ON public.checkups (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS checkups_user_kind_idx ON public.checkups (user_id, kind);

ALTER TABLE public.checkups ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.checkups TO authenticated;
GRANT ALL ON public.checkups TO service_role;

DROP POLICY IF EXISTS "checkups_select_own" ON public.checkups;
DROP POLICY IF EXISTS "checkups_insert_own" ON public.checkups;
DROP POLICY IF EXISTS "checkups_update_own" ON public.checkups;
DROP POLICY IF EXISTS "checkups_delete_own" ON public.checkups;
CREATE POLICY "checkups_select_own" ON public.checkups FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "checkups_insert_own" ON public.checkups FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "checkups_update_own" ON public.checkups FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "checkups_delete_own" ON public.checkups FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

-- 3. AI Consultations (replaces MongoDB `ai_consultations`)
CREATE TABLE IF NOT EXISTS public.ai_consultations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  prompt text NOT NULL,
  response text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_consultations_user_created_idx ON public.ai_consultations (user_id, created_at DESC, id DESC);

ALTER TABLE public.ai_consultations ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_consultations TO authenticated;
GRANT ALL ON public.ai_consultations TO service_role;

DROP POLICY IF EXISTS "ai_consultations_select_own" ON public.ai_consultations;
DROP POLICY IF EXISTS "ai_consultations_insert_own" ON public.ai_consultations;
DROP POLICY IF EXISTS "ai_consultations_update_own" ON public.ai_consultations;
DROP POLICY IF EXISTS "ai_consultations_delete_own" ON public.ai_consultations;
CREATE POLICY "ai_consultations_select_own" ON public.ai_consultations FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "ai_consultations_insert_own" ON public.ai_consultations FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "ai_consultations_update_own" ON public.ai_consultations FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "ai_consultations_delete_own" ON public.ai_consultations FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

-- 4. Medications / Smart Pill Reminders (replaces MongoDB `medications`)
CREATE TABLE IF NOT EXISTS public.medications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  dosage text NOT NULL,
  dose_pattern text NOT NULL,
  meal_timing text NOT NULL,
  times jsonb NOT NULL DEFAULT '[]'::jsonb,
  start_date text NOT NULL,
  duration_days integer NOT NULL CHECK (duration_days BETWEEN 1 AND 365),
  notes text NOT NULL DEFAULT '',
  paused boolean NOT NULL DEFAULT false,
  sample boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS medications_user_start_idx ON public.medications (user_id, start_date, id);
CREATE INDEX IF NOT EXISTS medications_user_created_idx ON public.medications (user_id, created_at DESC);

ALTER TABLE public.medications ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.medications TO authenticated;
GRANT ALL ON public.medications TO service_role;

DROP POLICY IF EXISTS "medications_select_own" ON public.medications;
DROP POLICY IF EXISTS "medications_insert_own" ON public.medications;
DROP POLICY IF EXISTS "medications_update_own" ON public.medications;
DROP POLICY IF EXISTS "medications_delete_own" ON public.medications;
CREATE POLICY "medications_select_own" ON public.medications FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "medications_insert_own" ON public.medications FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "medications_update_own" ON public.medications FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "medications_delete_own" ON public.medications FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

-- 5. Medication Dose Logs (replaces MongoDB `medication_logs`)
-- Uses deterministic text PK (`doseId(userId, medicationId, date, time)`) for idempotent upserts.
CREATE TABLE IF NOT EXISTS public.medication_logs (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  medication_id uuid NOT NULL,
  date text NOT NULL,
  time text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'taken', 'skipped', 'snoozed')),
  snoozed_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS medication_logs_user_date_idx ON public.medication_logs (user_id, date, id);
CREATE INDEX IF NOT EXISTS medication_logs_user_created_idx ON public.medication_logs (user_id, created_at DESC);

ALTER TABLE public.medication_logs ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.medication_logs TO authenticated;
GRANT ALL ON public.medication_logs TO service_role;

DROP POLICY IF EXISTS "medication_logs_select_own" ON public.medication_logs;
DROP POLICY IF EXISTS "medication_logs_insert_own" ON public.medication_logs;
DROP POLICY IF EXISTS "medication_logs_update_own" ON public.medication_logs;
DROP POLICY IF EXISTS "medication_logs_delete_own" ON public.medication_logs;
CREATE POLICY "medication_logs_select_own" ON public.medication_logs FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "medication_logs_insert_own" ON public.medication_logs FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "medication_logs_update_own" ON public.medication_logs FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "medication_logs_delete_own" ON public.medication_logs FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

-- 6. Calorie Logs (replaces MongoDB `calorie_logs`)
CREATE TABLE IF NOT EXISTS public.calorie_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  meal_type text NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner', 'snacks')),
  source text NOT NULL CHECK (source IN ('manual', 'photo_ai')),
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  totals jsonb NOT NULL DEFAULT '{}'::jsonb,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS calorie_logs_user_recorded_idx ON public.calorie_logs (user_id, recorded_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS calorie_logs_user_date_idx ON public.calorie_logs (user_id, date DESC, id DESC);
CREATE INDEX IF NOT EXISTS calorie_logs_user_created_idx ON public.calorie_logs (user_id, created_at DESC);

ALTER TABLE public.calorie_logs ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.calorie_logs TO authenticated;
GRANT ALL ON public.calorie_logs TO service_role;

DROP POLICY IF EXISTS "calorie_logs_select_own" ON public.calorie_logs;
DROP POLICY IF EXISTS "calorie_logs_insert_own" ON public.calorie_logs;
DROP POLICY IF EXISTS "calorie_logs_update_own" ON public.calorie_logs;
DROP POLICY IF EXISTS "calorie_logs_delete_own" ON public.calorie_logs;
CREATE POLICY "calorie_logs_select_own" ON public.calorie_logs FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "calorie_logs_insert_own" ON public.calorie_logs FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "calorie_logs_update_own" ON public.calorie_logs FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "calorie_logs_delete_own" ON public.calorie_logs FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

-- 7. Server-only tables (RLS enabled, ZERO authenticated client access — service_role only)

CREATE TABLE IF NOT EXISTS public.health_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'google_health',
  access_token_sealed text NOT NULL,
  refresh_token_sealed text NOT NULL,
  expires_at timestamptz NOT NULL,
  scope text NOT NULL DEFAULT '',
  connected_at timestamptz NOT NULL DEFAULT now(),
  last_synced_at timestamptz,
  needs_reconnect boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.health_connections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.health_connections FROM anon, authenticated;
GRANT ALL ON public.health_connections TO service_role;

CREATE TABLE IF NOT EXISTS public.oauth_states (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS oauth_states_created_idx ON public.oauth_states (created_at);
ALTER TABLE public.oauth_states ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.oauth_states FROM anon, authenticated;
GRANT ALL ON public.oauth_states TO service_role;

CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'patient' CHECK (role IN ('patient', 'clinician', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_roles FROM anon, authenticated;
GRANT ALL ON public.user_roles TO service_role;

CREATE TABLE IF NOT EXISTS public.idempotency_keys (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  digest text NOT NULL,
  state text NOT NULL CHECK (state IN ('pending', 'done')),
  response jsonb,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idempotency_keys_expires_idx ON public.idempotency_keys (expires_at);
ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.idempotency_keys FROM anon, authenticated;
GRANT ALL ON public.idempotency_keys TO service_role;

CREATE TABLE IF NOT EXISTS public.request_metrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  route text NOT NULL,
  duration_ms integer NOT NULL,
  status integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS request_metrics_created_idx ON public.request_metrics (created_at DESC);
ALTER TABLE public.request_metrics ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.request_metrics FROM anon, authenticated;
GRANT ALL ON public.request_metrics TO service_role;

-- 8. Realtime publication for core user-facing tables (idempotent)
DO $$
DECLARE
  tbl text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY['checkups', 'calorie_logs', 'medications', 'medication_logs']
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
