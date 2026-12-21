DROP POLICY IF EXISTS "Signed-in read settings" ON public.site_settings;
DROP POLICY IF EXISTS "Visitors read settings" ON public.site_settings;

CREATE POLICY "Admin reads settings" ON public.site_settings
  FOR SELECT
  TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::app_role)));