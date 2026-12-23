import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { AppShell } from "@/components/app/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { HealthProvider } from "@/lib/health/store";

// Every page under this layout needs a signed-in user. The session lives in the browser,
// so the check runs client-side only.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    const name = data.user.user_metadata["full_name"];
    return { user: { id: data.user.id, email: data.user.email ?? "", name: typeof name === "string" ? name : "" } };
  },
  component: SignedInLayout,
});

function SignedInLayout() {
  const { user } = Route.useRouteContext();
  return (
    <HealthProvider key={user.id} userId={user.id} email={user.email} fallbackName={user.name}>
      <AppShell>
        <Outlet />
      </AppShell>
    </HealthProvider>
  );
}
