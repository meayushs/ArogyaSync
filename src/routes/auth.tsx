import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import { MailCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { AuthField, AuthLayout } from "@/components/app/AuthLayout";
import { btnPrimary } from "@/components/app/styles";
import { SquashToggle } from "@/components/craft/SquashToggle";
import { TactileRadio } from "@/components/craft/TactileRadio";
import { supabase } from "@/integrations/supabase/client";
import {
  RESEND_WAIT_SECONDS,
  authMessage,
  countdownText,
  emailError,
  signUpErrors,
  type FieldErrors,
} from "@/lib/auth-rules";
import { springSoft } from "@/lib/motion";

export const Route = createFileRoute("/auth")({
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
  const [mode, setMode] = useState<Mode>("signin");
  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [sex, setSex] = useState<"female" | "male" | "">("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
    setFormError(null);
    const found: FieldErrors =
      mode === "signup"
        ? signUpErrors({ name, age, sex, email, password })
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
        void navigate({ to: "/", replace: true });
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: { full_name: name.trim(), age: age.trim(), sex },
          },
        });
        if (error) return setFormError(authMessage(error.message));
        if (data.user && data.user.identities?.length === 0)
          return setFormError("An account with this email already exists. Sign in instead.");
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
      <AuthLayout>
        <MailCheck size={24} strokeWidth={1.5} className="text-primary" />
        <h1 className="mt-4 heading text-4xl leading-tight">Check your email</h1>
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
    <AuthLayout>
      <AnimatePresence mode="wait" initial={false}>
        {verifying ? (
          <motion.div
            key="verify"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 24 }}
            transition={springSoft}
          >
            <MailCheck size={24} strokeWidth={1.5} className="text-primary" />
            <h1 className="mt-4 heading text-4xl leading-tight">Check your inbox</h1>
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
                className="text-primary underline-offset-4 outline-hidden hover:underline focus-visible:underline disabled:opacity-60 max-md:inline-flex max-md:min-h-11 max-md:items-center"
                onClick={() => switchMode("signin")}>Back to Login</button>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="form"
            initial={{ opacity: 0, x: -24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={springSoft}
          >
            <h1 className="heading text-4xl leading-tight">
              {mode === "signin"
                ? "Sign in to your record"
                : mode === "signup"
                  ? "Create your account"
                  : "Reset your password"}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {mode === "signin"
                ? "Your readings and reports are private to your account."
                : mode === "signup"
                  ? "It takes a minute. Age and sex are used to read each value against the right range."
                  : "Enter the email you signed up with and we will send a reset link."}
            </p>

            {mode !== "forgot" && (
              <SquashToggle
                className="mt-6 grid w-full grid-cols-2"
                label="Account action"
                value={mode}
                onChange={switchMode}
                options={[
                  { value: "signin", label: "Log in" },
                  { value: "signup", label: "Sign up" },
                ]}
              />
            )}

            <form onSubmit={(e) => void submit(e)} noValidate className="mt-6 grid gap-4">
              {mode === "signup" && (
                <>
                  <AuthField
                    id="auth-name"
                    label="Full name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={80}
                    autoComplete="name"
                    error={errors.name}
                  />
                  <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3">
                    <AuthField
                      id="auth-age"
                      label="Age"
                      value={age}
                      onChange={(e) => setAge(e.target.value.replace(/\D/g, "").slice(0, 3))}
                      inputMode="numeric"
                      error={errors.age}
                    />
                    <div className="grid content-start gap-1.5">
                      <span id="auth-sex-label" className="text-xs text-muted-foreground">
                        Sex
                      </span>
                      <TactileRadio
                        className="h-12 gap-x-3"
                        label="Sex"
                        value={sex}
                        onChange={setSex}
                        options={[
                          { value: "female", label: "Female" },
                          { value: "male", label: "Male" },
                        ]}
                      />
                      {errors.sex && <p className="text-xs text-zone-danger">{errors.sex}</p>}
                    </div>
                  </div>
                </>
              )}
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
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  maxLength={72}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  error={errors.password}
                  {...(mode === "signup" ? { hint: "At least 8 characters." } : {})}
                />
              )}

              <p role="alert" className="min-h-5 text-sm text-zone-danger">
                {formError}
              </p>

              <button type="submit" disabled={busy} className={`${btnPrimary} h-12 w-full`}>
                {busy
                  ? "One moment"
                  : mode === "signin"
                    ? "Log in"
                    : mode === "signup"
                      ? "Create account"
                      : "Send reset link"}
              </button>
            </form>

            <div className="mt-5 border-t pt-4 text-sm">
              {mode === "forgot" ? (
                <button
                  type="button"
                  className="text-primary underline-offset-4 outline-hidden hover:underline focus-visible:underline max-md:inline-flex max-md:min-h-11 max-md:items-center"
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
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </AuthLayout>
  );
}
