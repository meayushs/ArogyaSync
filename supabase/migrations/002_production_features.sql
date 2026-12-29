-- ArogyaSync Phase 3: Emergency QR Health Card, Caregiver Live Sync & Doctor PDF Verification Snapshots
-- Idempotent: safe to run repeatedly on an existing Supabase Postgres database.
-- All tables enforce strict Row Level Security (RLS). Public emergency reads go ONLY through
-- Cloudflare Worker server routes using service_role and strictly filtered to user-consented fields.

-- 1. Emergency QR Health Card (1 row per user; owner controls token & consented fields)
CREATE TABLE IF NOT EXISTS public.emergency_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE CHECK (char_length(token) BETWEEN 24 AND 128),
  revoked boolean NOT NULL DEFAULT false,
  revoked_at timestamptz,
  consent jsonb NOT NULL DEFAULT '{"bloodGroup":true,"allergies":true,"medications":true,"sosContact":true}'::jsonb,
  sos_name text NOT NULL DEFAULT '' CHECK (char_length(sos_name) <= 80),
  sos_relation text NOT NULL DEFAULT '' CHECK (char_length(sos_relation) <= 40),
  sos_phone text NOT NULL DEFAULT '' CHECK (char_length(sos_phone) <= 24),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS emergency_cards_active_token_idx
  ON public.emergency_cards (token)
  WHERE revoked = false;
CREATE INDEX IF NOT EXISTS emergency_cards_user_idx
  ON public.emergency_cards (user_id);

ALTER TABLE public.emergency_cards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.emergency_cards FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.emergency_cards TO authenticated;
GRANT ALL ON public.emergency_cards TO service_role;

DROP POLICY IF EXISTS "emergency_cards_select_own" ON public.emergency_cards;
DROP POLICY IF EXISTS "emergency_cards_insert_own" ON public.emergency_cards;
DROP POLICY IF EXISTS "emergency_cards_update_own" ON public.emergency_cards;
DROP POLICY IF EXISTS "emergency_cards_delete_own" ON public.emergency_cards;
CREATE POLICY "emergency_cards_select_own" ON public.emergency_cards
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "emergency_cards_insert_own" ON public.emergency_cards
  FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "emergency_cards_update_own" ON public.emergency_cards
  FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "emergency_cards_delete_own" ON public.emergency_cards
  FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

-- 2. Doctor Visit PDF verification snapshots (minimal metadata & SHA-256 digest only — never raw PHI)
CREATE TABLE IF NOT EXISTS public.doctor_summary_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE CHECK (char_length(token) BETWEEN 24 AND 128),
  period_start text NOT NULL,
  period_end text NOT NULL,
  digest text NOT NULL CHECK (char_length(digest) = 64),
  summary_meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  revoked boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '90 days'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS doctor_snapshots_active_token_idx
  ON public.doctor_summary_snapshots (token)
  WHERE revoked = false;
CREATE INDEX IF NOT EXISTS doctor_snapshots_user_created_idx
  ON public.doctor_summary_snapshots (user_id, created_at DESC);

ALTER TABLE public.doctor_summary_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.doctor_summary_snapshots FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.doctor_summary_snapshots TO authenticated;
GRANT ALL ON public.doctor_summary_snapshots TO service_role;

DROP POLICY IF EXISTS "doctor_snapshots_select_own" ON public.doctor_summary_snapshots;
DROP POLICY IF EXISTS "doctor_snapshots_insert_own" ON public.doctor_summary_snapshots;
DROP POLICY IF EXISTS "doctor_snapshots_update_own" ON public.doctor_summary_snapshots;
DROP POLICY IF EXISTS "doctor_snapshots_delete_own" ON public.doctor_summary_snapshots;
CREATE POLICY "doctor_snapshots_select_own" ON public.doctor_summary_snapshots
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "doctor_snapshots_insert_own" ON public.doctor_summary_snapshots
  FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "doctor_snapshots_update_own" ON public.doctor_summary_snapshots
  FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "doctor_snapshots_delete_own" ON public.doctor_summary_snapshots
  FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

-- 3. Caregiver Pairing Links (one-time pair code claimed via verified server function)
CREATE TABLE IF NOT EXISTS public.caregiver_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  caregiver_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  pair_code text UNIQUE CHECK (pair_code IS NULL OR pair_code ~ '^[A-Z0-9]{6,10}$'),
  code_expires_at timestamptz,
  patient_label text NOT NULL DEFAULT '' CHECK (char_length(patient_label) <= 60),
  caregiver_label text NOT NULL DEFAULT '' CHECK (char_length(caregiver_label) <= 60),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'revoked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS caregiver_links_patient_idx
  ON public.caregiver_links (patient_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS caregiver_links_caregiver_idx
  ON public.caregiver_links (caregiver_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS caregiver_links_pending_code_idx
  ON public.caregiver_links (pair_code)
  WHERE status = 'pending' AND pair_code IS NOT NULL;

ALTER TABLE public.caregiver_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.caregiver_links FROM anon;
-- Reads and unpairing are allowed to participants; creation/code claiming/activation run via service_role server functions
-- so users can never enumerate pair codes, hijack caregiver_id, or spoof active links directly.
GRANT SELECT, DELETE ON public.caregiver_links TO authenticated;
GRANT ALL ON public.caregiver_links TO service_role;

DROP POLICY IF EXISTS "caregiver_links_select_participant" ON public.caregiver_links;
DROP POLICY IF EXISTS "caregiver_links_insert_patient" ON public.caregiver_links;
DROP POLICY IF EXISTS "caregiver_links_update_participant" ON public.caregiver_links;
DROP POLICY IF EXISTS "caregiver_links_delete_participant" ON public.caregiver_links;
CREATE POLICY "caregiver_links_select_participant" ON public.caregiver_links
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = patient_id OR (select auth.uid()) = caregiver_id);
CREATE POLICY "caregiver_links_delete_participant" ON public.caregiver_links
  FOR DELETE TO authenticated
  USING ((select auth.uid()) = patient_id OR (select auth.uid()) = caregiver_id);

-- 4. Caregiver Missed/Skipped Dose Alerts (deterministic ID prevents duplicates on race/retry)
CREATE TABLE IF NOT EXISTS public.caregiver_alerts (
  id text PRIMARY KEY,
  link_id uuid NOT NULL REFERENCES public.caregiver_links(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  caregiver_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  patient_label text NOT NULL DEFAULT '',
  medication_name text NOT NULL CHECK (char_length(medication_name) <= 80),
  scheduled_date text NOT NULL,
  scheduled_time text NOT NULL,
  alert_type text NOT NULL CHECK (alert_type IN ('missed', 'skipped')),
  acknowledged boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS caregiver_alerts_caregiver_idx
  ON public.caregiver_alerts (caregiver_id, acknowledged, created_at DESC);
CREATE INDEX IF NOT EXISTS caregiver_alerts_patient_idx
  ON public.caregiver_alerts (patient_id, created_at DESC);

ALTER TABLE public.caregiver_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.caregiver_alerts FROM anon;
-- Inserts happen strictly via service_role server function after verifying active caregiver_links.
GRANT SELECT, UPDATE, DELETE ON public.caregiver_alerts TO authenticated;
GRANT ALL ON public.caregiver_alerts TO service_role;

DROP POLICY IF EXISTS "caregiver_alerts_select_participant" ON public.caregiver_alerts;
DROP POLICY IF EXISTS "caregiver_alerts_update_caregiver" ON public.caregiver_alerts;
DROP POLICY IF EXISTS "caregiver_alerts_delete_participant" ON public.caregiver_alerts;
CREATE POLICY "caregiver_alerts_select_participant" ON public.caregiver_alerts
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = caregiver_id OR (select auth.uid()) = patient_id);
CREATE POLICY "caregiver_alerts_update_caregiver" ON public.caregiver_alerts
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = caregiver_id)
  WITH CHECK ((select auth.uid()) = caregiver_id);
CREATE POLICY "caregiver_alerts_delete_participant" ON public.caregiver_alerts
  FOR DELETE TO authenticated
  USING ((select auth.uid()) = caregiver_id OR (select auth.uid()) = patient_id);

-- 5. Add caregiver tables to Supabase Realtime publication (idempotent)
DO $$
DECLARE
  tbl text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY['caregiver_links', 'caregiver_alerts']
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
