import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { CareDueNotice } from "@/components/app/CareDueNotice";
import { AppShell } from "@/components/app/AppShell";
import { LegalConsentGate } from "@/components/app/LegalConsentGate";
import { ProfileOnboarding } from "@/components/app/ProfileOnboarding";
import { HealthProvider, useHealth } from "@/lib/health/store";
import { CareProvider } from "@/lib/health/care-store";
import { shouldShowLegalConsentGate } from "@/lib/legal";
import { shouldShowOnboarding } from "@/lib/onboarding";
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
      <AuthenticatedGate
        onboardingCompleted={user.onboardingCompleted}
        legalConsentVersion={user.legalConsentVersion}
      />
    </HealthProvider>
  );
}

function AuthenticatedGate({
  onboardingCompleted,
  legalConsentVersion,
}: {
  onboardingCompleted: boolean | undefined;
  legalConsentVersion: string | undefined;
}) {
  const { ready } = useHealth();
  // One-time legal acceptance gate for legacy accounts without legal_consent_version === "1.0".
  const [needsLegal, setNeedsLegal] = useState(() =>
    shouldShowLegalConsentGate({ legal_consent_version: legalConsentVersion }),
  );
  // Account-backed gate from Supabase user_metadata: false locks to onboarding across devices;
  // true or undefined (existing/legacy accounts) bypasses directly to Overview.
  const [needsOnboarding, setNeedsOnboarding] = useState(() =>
    shouldShowOnboarding({ onboarding_completed: onboardingCompleted }),
  );

  if (needsLegal) {
    return <LegalConsentGate onAccepted={() => setNeedsLegal(false)} />;
  }

  if (needsOnboarding) {
    if (!ready) {
      return (
        <div className="auth-canvas relative isolate flex min-h-dvh w-full items-center justify-center">
          <div aria-hidden="true" className="auth-wave pointer-events-none absolute inset-0 -z-10 overflow-hidden" />
          <LoaderCircle size={24} className="animate-spin text-primary motion-reduce:animate-none" />
        </div>
      );
    }
    return <ProfileOnboarding onComplete={() => setNeedsOnboarding(false)} />;
  }

  return (
    <CareProvider>
      <AppShell>
        <CareDueNotice />
        <Outlet />
      </AppShell>
    </CareProvider>
  );
}
