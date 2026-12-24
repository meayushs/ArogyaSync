import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, MailCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { AuthField, AuthLayout } from "@/components/app/AuthLayout";
import { btnPrimary } from "@/components/app/styles";
import { EMPTY_OTP, OtpInput } from "@/components/craft/OtpInput";
import { SquashToggle } from "@/components/craft/SquashToggle";
import { Stepper } from "@/components/craft/Stepper";
import { TactileRadio } from "@/components/craft/TactileRadio";
import { supabase } from "@/integrations/supabase/client";
import {
  OTP_LENGTH,
  RESEND_WAIT_SECONDS,
  authMessage,
  countdownText,
  emailError,
  otpMessage,
  signUpErrors,
  type FieldErrors,
} from "@/lib/auth-rules";
import { springSoft } from "@/lib/motion";
import { getProfile } from "@/lib/records.functions";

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
const SIGNUP_STEPS = ["Details", "Verify OTP"] as const;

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
  // Sign-up step two: the 6-digit code sent to the email address.
  const fetchProfile = useServerFn(getProfile);
  const [verifying, setVerifying] = useState(false);
  const [code, setCode] = useState<string[]>(EMPTY_OTP);
  const [codeError, setCodeError] = useState<string | null>(null);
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

  const openVerify = (message: string | null) => {
    setCode(EMPTY_OTP);
    setCodeError(null);
    setNotice(message);
    setResendAt(Date.now() + RESEND_WAIT_SECONDS * 1000);
    setVerifying(true);
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = code.join("");
    if (token.length < OTP_LENGTH)
      return setCodeError(`Enter all ${OTP_LENGTH} digits of the code.`);
    setCodeError(null);
    setNotice(null);
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token,
        type: "signup",
      });
      if (error || !data.session)
        return setCodeError(otpMessage(error?.message ?? "", error?.code));
      // Creates the account's document; the home page repeats this read, so a miss here is not fatal.
      await fetchProfile().catch(() => undefined);
      void navigate({ to: "/", replace: true });
    } catch (error) {
      setCodeError(otpMessage(error instanceof Error ? error.message : "network"));
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (left > 0 || resending) return;
    setResending(true);
    setCodeError(null);
    setNotice(null);
    try {
      const { error } = await supabase.auth.resend({ type: "signup", email: email.trim() });
      if (error) return setCodeError(otpMessage(error.message, error.code));
      setCode(EMPTY_OTP);
      setResendAt(Date.now() + RESEND_WAIT_SECONDS * 1000);
      setNotice("A new code is on its way. Earlier codes no longer work.");
    } catch (error) {
      setCodeError(otpMessage(error instanceof Error ? error.message : "network"));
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
        if (error && /email not confirmed/i.test(error.message)) {
          // The account exists but its code was never entered: send a fresh one and ask for it.
          const again = await supabase.auth.resend({ type: "signup", email: email.trim() });
          if (again.error) return setFormError(otpMessage(again.error.message, again.error.code));
          setMode("signup");
          return openVerify("This email is not verified yet, so we sent a new code.");
        }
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
        else openVerify(null);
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
      {mode === "signup" && (
        <Stepper
          className="mb-6"
          label="Sign-up steps"
          steps={SIGNUP_STEPS}
          current={verifying ? 1 : 0}
        />
      )}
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
            <h1 className="mt-4 heading text-4xl leading-tight">Enter the 6-digit code</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              We sent it to <span className="font-medium text-foreground">{email.trim()}</span>. It
              can take a minute to arrive, so check spam too.
            </p>
            <form onSubmit={(e) => void verify(e)} noValidate className="mt-6 grid gap-4">
              <OtpInput
                label="Verification code"
                value={code}
                onChange={(next) => {
                  setCode(next);
                  setCodeError(null);
                }}
                invalid={Boolean(codeError)}
                disabled={busy}
                describedBy="otp-status"
              />
              <p
                id="otp-status"
                role={codeError ? "alert" : "status"}
                className={`min-h-5 text-sm ${codeError ? "text-zone-danger" : "text-muted-foreground"}`}
              >
                {codeError ?? notice}
              </p>
              <button type="submit" disabled={busy} className={`${btnPrimary} h-12 w-full`}>
                {busy ? "Checking the code" : "Verify and continue"}
              </button>
            </form>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-4 text-sm">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 text-muted-foreground underline-offset-4 outline-hidden hover:text-foreground hover:underline focus-visible:underline"
                onClick={() => setVerifying(false)}
              >
                <ArrowLeft size={15} strokeWidth={1.5} />
                Change email
              </button>
              {left > 0 ? (
                <p className="text-muted-foreground">
                  Resend code in{" "}
                  <span role="timer" className="num font-semibold text-foreground">
                    {countdownText(left)}
                  </span>
                </p>
              ) : (
                <button
                  type="button"
                  disabled={resending}
                  className="font-medium text-primary underline-offset-4 outline-hidden hover:underline focus-visible:underline disabled:opacity-60"
                  onClick={() => void resend()}
                >
                  {resending ? "Sending" : "Resend code"}
                </button>
              )}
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
                  className="text-primary underline-offset-4 outline-hidden hover:underline focus-visible:underline"
                  onClick={() => switchMode("signin")}
                >
                  Back to sign in
                </button>
              ) : (
                <button
                  type="button"
                  className="text-muted-foreground underline-offset-4 outline-hidden hover:text-foreground hover:underline focus-visible:underline"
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
