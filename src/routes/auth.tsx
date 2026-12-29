import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowUpRight, LoaderCircle, MailCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { AuthField, AuthLayout } from "@/components/app/AuthLayout";
import { LegalConsentCheckboxes } from "@/components/app/LegalConsentCheckboxes";
import { btnPrimary } from "@/components/app/styles";
import { supabase } from "@/integrations/supabase/client";
import {
  RESEND_WAIT_SECONDS,
  authMessage,
  countdownText,
  emailError,
  signUpErrors,
  type FieldErrors,
} from "@/lib/auth-rules";
import { ContentReveal } from "@/components/craft/ContentReveal";
import { enterDemoMode } from "@/lib/health/demo";
import { LEGAL_CONSENT_VERSION, canSubmitAuthWithConsent } from "@/lib/legal";
import { forgetSignedInUser } from "@/lib/session-user";

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): { mode?: "signup" } =>
    search["mode"] === "signup" ? { mode: "signup" } : {},
  head: () => ({
    meta: [
      { title: "Sign in — ArogyaSync" },
      {
        name: "description",
        content:
          "Sign in or create an ArogyaSync account to keep a private full-body health record with lab reports, vitals and KayaSaiyam AI guidance.",
      },
      { property: "og:title", content: "Sign in — ArogyaSync" },
      {
        property: "og:description",
        content: "A private full-body health record for Indian households.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

type Mode = "signin" | "signup" | "forgot";

function AuthPage() {
  const navigate = useNavigate();
  const initialSearch = Route.useSearch();
  const [mode, setMode] = useState<Mode>(() => (initialSearch.mode === "signup" ? "signup" : "signin"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [privacyChecked, setPrivacyChecked] = useState(false);
  const [termsChecked, setTermsChecked] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<"reset" | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [left, setLeft] = useState(0);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (!resendAt) return;
    const tick = () => setLeft(Math.max(0, Math.ceil((resendAt - Date.now()) / 1000)));
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [resendAt]);

  const openInbox = (message: string | null) => {
    setNotice(message);
    setFormError(null);
    setLeft(RESEND_WAIT_SECONDS);
    setResendAt(Date.now() + RESEND_WAIT_SECONDS * 1000);
    setVerifying(true);
  };

  const resend = async () => {
    if (Date.now() < resendAt || resending || busy) return;
    setResending(true);
    setFormError(null);
    setNotice(null);
    try {
      const { error } = await supabase.auth.resend({ type: "signup", email: email.trim() });
      if (error) return setFormError(authMessage(error.message));
      setLeft(RESEND_WAIT_SECONDS);
      setResendAt(Date.now() + RESEND_WAIT_SECONDS * 1000);
      setNotice("A new verification link is on its way. Check your inbox.");
    } catch (error) {
      setFormError(authMessage(error instanceof Error ? error.message : "network"));
    } finally {
      setResending(false);
    }
  };

  // Someone who is already signed in has no use for this page.
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void navigate({ to: "/", replace: true });
    });
  }, [navigate]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setErrors({});
    setFormError(null);
    setSent(null);
    setVerifying(false);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || resending) return;
    // Sign Up strictly requires visited-first consent; returning Sign In users bypass (legacy accounts see the one-time gate after login).
    if (mode === "signup" && !canSubmitAuthWithConsent(privacyChecked, termsChecked)) {
      setFormError("Review and agree to both the Privacy Policy and Terms of Service to continue.");
      return;
    }
    setFormError(null);
    const found: FieldErrors =
      mode === "signup"
        ? signUpErrors({ email, password })
        : {
            ...(emailError(email) ? { email: emailError(email) as string } : {}),
            ...(mode === "signin" && !password ? { password: "Enter your password." } : {}),
          };
    setErrors(found);
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) return setFormError(authMessage(error.message));
        // Clear cached identity so the route guard reads fresh account metadata (onboarding_completed).
        forgetSignedInUser();
        void navigate({ to: "/", replace: true });
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: window.location.origin,
            // Persist onboarding gate and affirmative DPDP consent directly on the Supabase account.
            data: {
              onboarding_completed: false,
              legal_consent_version: LEGAL_CONSENT_VERSION,
              legal_accepted_at: new Date().toISOString(),
            },
          },
        });
        if (error) return setFormError(authMessage(error.message));
        if (data.user && data.user.identities?.length === 0)
          return setFormError("An account with this email already exists. Sign in instead.");
        forgetSignedInUser();
        if (data.session) void navigate({ to: "/", replace: true });
        else if (data.user) openInbox(null);
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) return setFormError(authMessage(error.message));
        setSent("reset");
      }
    } catch (error) {
      setFormError(authMessage(error instanceof Error ? error.message : "network"));
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <AuthLayout mode={mode} onSwitch={() => switchMode(mode === "signup" ? "signin" : "signup")}>
        <MailCheck size={24} strokeWidth={1.5} className="text-royal" />
        <h2 className="mt-4 heading text-2xl leading-tight">Check your email</h2>
        <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
          If an account exists, a password reset link is on its way to{" "}
          <span className="num text-foreground">{email.trim()}</span>. Open it to choose a new
          password.
        </p>
        <button
          type="button"
          className={`${btnPrimary} mt-6 w-full`}
          onClick={() => switchMode("signin")}
        >
          Back to sign in
        </button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout mode={mode} onSwitch={() => switchMode(mode === "signup" ? "signin" : "signup")}>
        {verifying ? (
          <ContentReveal key="verify">
            <MailCheck size={24} strokeWidth={1.5} className="text-royal" />
            <h2 className="mt-4 heading text-2xl leading-tight">Check your inbox</h2>
            <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
              We sent a verification link to <span className="font-medium text-foreground">{email.trim()}</span>.
              Open the link to confirm your email and sign in. Check spam if it has not arrived.
            </p>
            <p role={formError ? "alert" : "status"} className={`mt-4 min-h-5 text-sm ${formError ? "text-zone-danger" : "text-muted-foreground"}`}>
              {formError ?? notice}
            </p>
            <button type="button" disabled={left > 0 || resending || busy}
              className={`${btnPrimary} mt-4 h-12 w-full`} onClick={() => void resend()}>
              {resending ? "Sending" : "Resend verification link"}
            </button>
            {left > 0 && <p className="mt-3 text-center text-sm text-muted-foreground">
              Resend available in <span role="timer" className="num font-semibold text-foreground">{countdownText(left)}</span>
            </p>}
            <div className="mt-5 border-t pt-4 text-sm">
              <button type="button" disabled={busy || resending}
                className="text-royal underline-offset-4 outline-hidden hover:underline focus-visible:underline disabled:opacity-60 max-md:inline-flex max-md:min-h-11 max-md:items-center"
                onClick={() => switchMode("signin")}>Back to Login</button>
            </div>
          </ContentReveal>
        ) : (
          <ContentReveal key={mode}>
            <h2 className="heading text-2xl leading-tight">
              {mode === "signin"
                ? "Sign in to your record"
                : mode === "signup"
                  ? "Create your account"
                  : "Reset your password"}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {mode === "signin"
                ? "Your readings and reports are private to your account."
                : mode === "signup"
                  ? "Start with your email and password. We will guide you through your health profile next."
                  : "Enter the email you signed up with and we will send a reset link."}
            </p>

            <form onSubmit={(e) => void submit(e)} noValidate className="mt-6 grid gap-4">
              <AuthField
                id="auth-email"
                label="Email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={254}
                autoComplete="email"
                error={errors.email}
              />
              {mode !== "forgot" && (
                <AuthField
                  id="auth-password"
                  label="Password"
                  type="password"
                  revealPassword
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  maxLength={72}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  error={errors.password}
                  {...(mode === "signup" ? { hint: "12+ characters, uppercase, lowercase and a number." } : {})}
                />
              )}

              {mode === "signup" && (
                <LegalConsentCheckboxes
                  origin="signup"
                  privacyChecked={privacyChecked}
                  termsChecked={termsChecked}
                  onPrivacyChange={setPrivacyChecked}
                  onTermsChange={setTermsChecked}
                />
              )}

              <p role="alert" className="min-h-5 text-sm text-zone-danger">
                {formError}
              </p>

              <button
                type="submit"
                disabled={busy || (mode === "signup" && !canSubmitAuthWithConsent(privacyChecked, termsChecked))}
                className={`${btnPrimary} h-12 w-full`}
              >
                {busy && <LoaderCircle aria-hidden="true" size={16} className="animate-spin motion-reduce:animate-none" />}
                {busy
                  ? "One moment"
                  : mode === "signin"
                    ? "Log in"
                    : mode === "signup"
                      ? "Create account"
                      : "Send reset link"}
              </button>

              {mode === "signin" && (
                <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 pt-0.5 text-center text-xs text-muted-foreground">
                  <a
                    href="/privacy?from=signin"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex items-center gap-0.5 rounded-xs underline underline-offset-4 outline-hidden transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Privacy Policy
                    <ArrowUpRight
                      aria-hidden="true"
                      size={12}
                      strokeWidth={1.75}
                      className="transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transition-none"
                    />
                  </a>
                  <span aria-hidden="true">·</span>
                  <a
                    href="/terms?from=signin"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex items-center gap-0.5 rounded-xs underline underline-offset-4 outline-hidden transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Terms of Service
                    <ArrowUpRight
                      aria-hidden="true"
                      size={12}
                      strokeWidth={1.75}
                      className="transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transition-none"
                    />
                  </a>
                </p>
              )}
            </form>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-sm">
              {mode === "forgot" ? (
                <button
                  type="button"
                  className="text-royal underline-offset-4 outline-hidden hover:underline focus-visible:underline max-md:inline-flex max-md:min-h-11 max-md:items-center"
                  onClick={() => switchMode("signin")}
                >
                  Back to sign in
                </button>
              ) : (
                <button
                  type="button"
                  className="text-muted-foreground underline-offset-4 outline-hidden hover:text-foreground hover:underline focus-visible:underline max-md:inline-flex max-md:min-h-11 max-md:items-center"
                  onClick={() => switchMode("forgot")}
                >
                  Forgot your password?
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  enterDemoMode();
                  void navigate({ to: "/", replace: true });
                }}
                className="inline-flex min-h-9 items-center rounded-full border border-border bg-secondary/60 px-3.5 text-xs font-medium text-foreground outline-hidden transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11"
              >
                Try Demo Mode
              </button>
            </div>
          </ContentReveal>
        )}
    </AuthLayout>
  );
}
