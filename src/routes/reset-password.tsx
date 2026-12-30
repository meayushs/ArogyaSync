import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AuthField, AuthLayout } from "@/components/app/AuthLayout";
import { btnPrimary } from "@/components/app/styles";
import { supabase } from "@/integrations/supabase/client";
import { authMessage, passwordError } from "@/lib/auth-rules";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Choose a new password — ArogyaSync" },
      { name: "description", content: "Set a new password for your ArogyaSync account." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Choose a new password — ArogyaSync" },
      { property: "og:description", content: "Set a new password for your ArogyaSync account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [state, setState] = useState<"checking" | "ready" | "expired">("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // The emailed link carries type=recovery; the client turns it into a short recovery session.
  useEffect(() => {

    void supabase.auth.getSession().then(({ data }) => setState(data.session ? "ready" : "expired"));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const p = passwordError(password);
    const found = { ...(p ? { password: p } : {}), ...(password !== confirm ? { confirm: "The two passwords do not match." } : {}) };
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) return;
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return setFormError(authMessage(error.message));
    toast("Password updated");
    void navigate({ to: "/", replace: true });
  };

  return (
    <AuthLayout>
      <h1 className="heading text-4xl leading-tight">Choose a new password</h1>
      {state === "checking" && <div className="shimmer mt-6 h-12 w-full" aria-busy />}
      {state === "expired" && (
        <>
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">This reset link has expired or was already used. Request a new one from the sign-in page.</p>
          <Link to="/auth" className={`${btnPrimary} mt-6 w-full`}>
            Back to sign in
          </Link>
        </>
      )}
      {state === "ready" && (
        <form onSubmit={(e) => void submit(e)} noValidate className="mt-6 grid gap-4">
          <AuthField id="new-password" label="New password" type="password" revealPassword value={password} onChange={(e) => setPassword(e.target.value)} maxLength={72} autoComplete="new-password" error={errors.password} hint="12+ characters, uppercase, lowercase and a number." />
          <AuthField id="confirm-password" label="Repeat new password" type="password" revealPassword value={confirm} onChange={(e) => setConfirm(e.target.value)} maxLength={72} autoComplete="new-password" error={errors.confirm} />
          <p role="alert" className={formError ? "text-sm text-zone-danger" : "sr-only"}>
            {formError}
          </p>
          <button type="submit" disabled={busy} className={`${btnPrimary} h-12 w-full`}>
            {busy && <LoaderCircle aria-hidden size={16} className="animate-spin motion-reduce:animate-none" />}
            {busy ? "One moment" : "Save new password"}
          </button>
        </form>
      )}
    </AuthLayout>
  );
}
