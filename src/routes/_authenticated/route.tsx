import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { LoaderCircle } from "lucide-react";
import { Suspense, lazy, useState } from "react";
import { CareDueNotice } from "@/components/app/CareDueNotice";
import { AppShell } from "@/components/app/AppShell";
import { HealthProvider, useHealth } from "@/lib/health/store";
import { CareProvider } from "@/lib/health/care-store";
import { shouldShowLegalConsentGate } from "@/lib/legal";
import { shouldShowOnboarding } from "@/lib/onboarding";
import { signedInUser } from "@/lib/session-user";

// Lazy-load one-time gates so returning users never download onboarding or consent-gate code.
const LegalConsentGate = lazy(() =>
  import("@/components/app/LegalConsentGate").then((m) => ({ default: m.LegalConsentGate })),
);
const ProfileOnboarding = lazy(() =>
  import("@/components/app/ProfileOnboarding").then((m) => ({ default: m.ProfileOnboarding })),
);

function GateFallback() {
  return (
    <div className="auth-canvas relative isolate flex min-h-dvh w-full items-center justify-center">
      <div aria-hidden="true" className="auth-wave pointer-events-none absolute inset-0 -z-10 overflow-hidden" />
      <LoaderCircle size={24} className="animate-spin text-primary motion-reduce:animate-none" />
    </div>
  );
}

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
    return (
      <Suspense fallback={<GateFallback />}>
        <LegalConsentGate onAccepted={() => setNeedsLegal(false)} />
      </Suspense>
    );
  }

  if (needsOnboarding) {
    if (!ready) return <GateFallback />;
    return (
      <Suspense fallback={<GateFallback />}>
        <ProfileOnboarding onComplete={() => setNeedsOnboarding(false)} />
      </Suspense>
    );
  }

  return (
    <CareProvider>
      <AppShell banner={<CareDueNotice />}>
        <Outlet />
      </AppShell>
    </CareProvider>
  );
}
