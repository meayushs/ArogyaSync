import { Outlet, createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { LoaderCircle } from "lucide-react";
import { Suspense, lazy, useState } from "react";
import { CareDueNotice } from "@/components/app/CareDueNotice";
import { AppShell } from "@/components/app/AppShell";
import { OfflineStatusBadge } from "@/components/app/OfflineStatusBadge";
import { HealthProvider, useHealth } from "@/lib/health/store";
import { CareProvider } from "@/lib/health/care-store";
import { DEMO_EMAIL, DEMO_USER_ID, exitDemoMode, isDemoActive } from "@/lib/health/demo";
import { managingBannerLabel } from "@/lib/health/family";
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
    <div role="status" className="auth-canvas relative isolate flex min-h-dvh w-full items-center justify-center">
      <div aria-hidden="true" className="auth-wave pointer-events-none absolute inset-0 -z-10 overflow-hidden" />
      <LoaderCircle aria-hidden size={24} className="animate-spin text-primary motion-reduce:animate-none" />
      <span className="sr-only">Loading ArogyaSync…</span>
    </div>
  );
}

// Every page under this layout needs a signed-in user — OR an isolated session-scoped Demo Mode sandbox.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    if (isDemoActive()) {
      return {
        user: {
          id: DEMO_USER_ID,
          email: DEMO_EMAIL,
          name: "Aarav Deshmukh (Demo)",
          isDemo: true as const,
        },
      };
    }
    const user = await signedInUser();
    if (!user) throw redirect({ to: "/auth" });
    return { user: { ...user, isDemo: false as const } };
  },
  component: SignedInLayout,
});

function SignedInLayout() {
  const { user } = Route.useRouteContext();
  return (
    <HealthProvider
      key={user.id}
      userId={user.id}
      email={user.email}
      fallbackName={user.name}
      isDemo={user.isDemo}
    >
      <AuthenticatedGate
        isDemo={user.isDemo}
        onboardingCompleted={"onboardingCompleted" in user ? user.onboardingCompleted : undefined}
        legalConsentVersion={"legalConsentVersion" in user ? user.legalConsentVersion : undefined}
      />
    </HealthProvider>
  );
}

function DemoBanner() {
  const navigate = useNavigate();
  return (
    <div
      role="status"
      className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary/25 bg-accent/55 px-4 py-2.5 text-xs text-foreground"
    >
      <span>
        <strong>Demo Mode</strong> — isolated sample household record. Changes stay in this browser
        session only and never touch real accounts or public QR links.
      </span>
      <button
        type="button"
        onClick={() => {
          exitDemoMode();
          void navigate({ to: "/auth", replace: true });
        }}
        className="min-h-9 shrink-0 rounded-full border border-border bg-card px-3 font-medium text-foreground transition-colors hover:bg-secondary max-md:min-h-11"
      >
        Exit demo
      </button>
    </div>
  );
}

function NonSelfProfileBanner() {
  const { activeProfile, familyProfiles, switchProfile } = useHealth();
  const label = managingBannerLabel(activeProfile);
  if (!label) return null;
  const selfProfile = familyProfiles.find((p) => p.isDefault);
  return (
    <div
      role="status"
      data-managing-banner
      className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zone-borderline/45 bg-zone-borderline-tint px-4 py-2.5 text-xs text-foreground"
    >
      <span className="font-medium">
        {label} — new readings, reports, meals, reminders, and AI notes will be saved to this
        profile.
      </span>
      {selfProfile && (
        <button
          type="button"
          onClick={() => switchProfile(selfProfile.id)}
          className="min-h-8 shrink-0 rounded-full border border-border bg-card px-3 font-medium text-foreground transition-colors hover:bg-secondary max-md:min-h-11"
        >
          Switch to Self
        </button>
      )}
    </div>
  );
}

function AuthenticatedGate({
  isDemo,
  onboardingCompleted,
  legalConsentVersion,
}: {
  isDemo: boolean;
  onboardingCompleted: boolean | undefined;
  legalConsentVersion: string | undefined;
}) {
  const { ready } = useHealth();
  // One-time legal acceptance gate for legacy accounts without legal_consent_version === "1.0".
  const [needsLegal, setNeedsLegal] = useState(() =>
    isDemo ? false : shouldShowLegalConsentGate({ legal_consent_version: legalConsentVersion }),
  );
  // Account-backed gate from Supabase user_metadata: false locks to onboarding across devices;
  // true or undefined (existing/legacy accounts) bypasses directly to Overview.
  const [needsOnboarding, setNeedsOnboarding] = useState(() =>
    isDemo ? false : shouldShowOnboarding({ onboarding_completed: onboardingCompleted }),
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
      <AppShell
        banner={
          <>
            {isDemo && <DemoBanner />}
            <NonSelfProfileBanner />
            <div className="mb-3 flex justify-end empty:hidden">
              <OfflineStatusBadge />
            </div>
            <CareDueNotice />
          </>
        }
      >
        <Outlet />
      </AppShell>
    </CareProvider>
  );
}
