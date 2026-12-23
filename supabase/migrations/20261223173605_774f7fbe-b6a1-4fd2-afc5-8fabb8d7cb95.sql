ALTER POLICY "Users read their own profile" ON public.profiles USING ((select auth.uid()) = id);
ALTER POLICY "Users create their own profile" ON public.profiles WITH CHECK ((select auth.uid()) = id);
ALTER POLICY "Users update their own profile" ON public.profiles USING ((select auth.uid()) = id) WITH CHECK ((select auth.uid()) = id);
ALTER POLICY "Users manage their own health entries" ON public.health_entries USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);