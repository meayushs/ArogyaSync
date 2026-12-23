CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  age integer CHECK (age IS NULL OR (age BETWEEN 1 AND 120)),
  sex text CHECK (sex IS NULL OR sex IN ('female', 'male')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read their own profile" ON public.profiles FOR SELECT TO authenticated USING (auth.uid() = id);
CREATE POLICY "Users create their own profile" ON public.profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
CREATE POLICY "Users update their own profile" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

CREATE TABLE public.health_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  kind text NOT NULL CHECK (kind IN ('vitals', 'lab', 'prescription')),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX health_entries_user_recorded_idx ON public.health_entries (user_id, recorded_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.health_entries TO authenticated;
GRANT ALL ON public.health_entries TO service_role;
ALTER TABLE public.health_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage their own health entries" ON public.health_entries FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  meta jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  raw_age text := meta->>'age';
  raw_sex text := meta->>'sex';
  parsed_age integer;
BEGIN
  IF raw_age ~ '^[0-9]{1,3}$' AND raw_age::integer BETWEEN 1 AND 120 THEN
    parsed_age := raw_age::integer;
  END IF;
  INSERT INTO public.profiles (id, full_name, age, sex)
  VALUES (
    NEW.id,
    LEFT(COALESCE(meta->>'full_name', ''), 80),
    parsed_age,
    CASE WHEN raw_sex IN ('female', 'male') THEN raw_sex ELSE NULL END
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();