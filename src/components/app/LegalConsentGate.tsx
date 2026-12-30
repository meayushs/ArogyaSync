import { motion, useReducedMotion } from "framer-motion";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { ThemeToggle } from "@/components/craft/ThemeToggle";
import { supabase } from "@/integrations/supabase/client";
import { LEGAL_CONSENT_VERSION, canSubmitAuthWithConsent } from "@/lib/legal";
import { forgetSignedInUser } from "@/lib/session-user";
import { cn } from "@/lib/utils";
import { BrandLogo } from "./BrandLogo";
import { LegalConsentCheckboxes } from "./LegalConsentCheckboxes";
import { btnPrimary, ic } from "./styles";

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * One-time cross-device legal acceptance gate shown ONLY to existing/legacy accounts
 * whose Supabase `user_metadata.legal_consent_version !== "1.0"`.
 * Persists acceptance directly on the Supabase account so it never appears again.
 */
export function LegalConsentGate({ onAccepted }: { onAccepted: () => void }) {
  const reduced = useReducedMotion();
  const [privacyChecked, setPrivacyChecked] = useState(false);
  const [termsChecked, setTermsChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canContinue = canSubmitAuthWithConsent(privacyChecked, termsChecked);

  const handleContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canContinue || saving) return;
    setSaving(true);
    setError(null);
    const { error: authErr } = await supabase.auth.updateUser({
      data: {
        legal_consent_version: LEGAL_CONSENT_VERSION,
        legal_accepted_at: new Date().toISOString(),
      },
    });
    setSaving(false);
    if (authErr) {
      setError("Could not save your acceptance. Check your connection and try again.");
      return;
    }
    forgetSignedInUser();
    onAccepted();
  };

  return (
    <div className="auth-canvas relative isolate flex min-h-dvh w-full flex-col justify-center overflow-x-clip">
      <div aria-hidden="true" className="auth-wave pointer-events-none absolute inset-0 -z-10 overflow-hidden" />
      <header data-shell className="relative mx-auto flex w-full max-w-7xl items-center px-5 py-4 pr-16 sm:px-10 sm:py-6 sm:pr-20 lg:px-16 lg:py-3">
        <span className="inline-flex min-h-11 items-center rounded-xl">
          <BrandLogo />
        </span>
      </header>
      <div className="absolute right-4 top-4 z-20 sm:right-6 sm:top-6">
        <ThemeToggle />
      </div>

      <main className="relative mx-auto flex w-full max-w-[540px] flex-1 flex-col justify-center px-4 py-6 sm:px-6">
        <motion.section
          aria-label="Review and accept legal policies"
          initial={reduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduced ? { duration: 0 } : { duration: 0.32, ease: EASE }}
          className="auth-form rounded-2xl border p-6 sm:p-8"
        >
          <div className="inline-flex size-10 items-center justify-center rounded-2xl border border-border bg-card/80 text-primary max-md:border-0 max-md:bg-secondary">
            <ShieldCheck aria-hidden size={20} strokeWidth={1.75} />
          </div>
          <h1 className="mt-4 font-brand text-2xl font-semibold leading-tight tracking-tight text-foreground">
            Review &amp; accept legal policies
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
            We&apos;ve updated our Privacy Policy and Terms of Service in line with India&apos;s DPDP
            Act, 2023. Please open and review both documents once to continue to your health record.
          </p>

          <form onSubmit={(e) => void handleContinue(e)} noValidate className="mt-6 grid gap-4">
            <LegalConsentCheckboxes
              origin="overview"
              privacyChecked={privacyChecked}
              termsChecked={termsChecked}
              onPrivacyChange={setPrivacyChecked}
              onTermsChange={setTermsChecked}
            />

            <p role="alert" className="min-h-5 text-sm text-zone-danger">
              {error}
            </p>

            <button
              type="submit"
              disabled={!canContinue || saving}
              className={cn(btnPrimary, "h-12 w-full")}
            >
              {saving && (
                <LoaderCircle {...ic} className="animate-spin motion-reduce:animate-none" />
              )}
              {saving ? "Saving" : "Continue"}
            </button>
          </form>
        </motion.section>
      </main>

      <p className="mx-auto w-full max-w-7xl px-5 pb-4 pt-3 text-xs leading-relaxed text-auth-soft sm:px-10 lg:px-16 lg:py-2">
        Built by ByteForce. Clinically validated by Dr. Prateek Jain, BHMS. ArogyaSync supports
        conversations with your doctor and does not diagnose.
      </p>
    </div>
  );
}
