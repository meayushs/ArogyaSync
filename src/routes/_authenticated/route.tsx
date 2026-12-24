import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { AppShell } from "@/components/app/AppShell";
import { HealthProvider } from "@/lib/health/store";
import { signedInUser } from "@/lib/session-user";

// Every page under this layout needs a signed-in user. The session lives in the browser,
// so the check runs client-side only. It is confirmed with Supabase once per identity:
// asking again on every page switch held the old page on screen for about a second.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const user = await signedInUser();
    if (!user) throw redirect({ to: "/auth" });
    return { user };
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
