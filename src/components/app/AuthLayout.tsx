import { Link, useLocation } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { ArrowUpRight, Eye, EyeOff } from "lucide-react";
import { ContentReveal } from "@/components/craft/ContentReveal";
import { ThemeToggle } from "@/components/craft/ThemeToggle";
import { BrandLogo } from "./BrandLogo";
import { IconMorph } from "@/components/craft/IconMorph";

const FACTS: [string, string][] = [
  ["40", "checkup values tracked across seven panels, from lipids to thyroid"],
  ["01", "private record per account, visible only to you"],
  ["30", "days summarised on one page for your doctor"],
];

/** Shell for the sign-in and password pages: masthead, an editorial column and the form. */
export function AuthLayout({ children, mode, onSwitch }: { children: ReactNode; mode?: "signin" | "signup" | "forgot"; onSwitch?: () => void }) {
  const { pathname } = useLocation();
  if (mode) {
    const signup = mode === "signup";
    return (
      <div className="auth-canvas relative isolate flex min-h-dvh w-full flex-col justify-center overflow-x-clip">
        <div aria-hidden="true" className="auth-wave pointer-events-none absolute inset-0 -z-10 overflow-hidden" />
        <header data-shell className="relative mx-auto flex w-full max-w-7xl items-center px-5 py-4 pr-16 sm:px-10 sm:py-6 sm:pr-20 lg:px-16 lg:py-3">
          <Link to="/" className="inline-flex min-h-11 items-center rounded-xl outline-hidden focus-visible:ring-2 focus-visible:ring-ring"><BrandLogo /></Link>
        </header>
        <div className="absolute right-4 top-4 z-20 sm:right-6 sm:top-6"><ThemeToggle /></div>
        <main className="auth-stage relative mx-auto grid w-full max-w-7xl flex-1 items-center gap-8 px-5 py-6 sm:px-10 sm:py-8 lg:grid-cols-2 lg:gap-14 lg:px-16 lg:py-4">
          <section className="auth-intro flex min-w-0 flex-col items-start">
            <div data-milestone-reveal>
              <p className="auth-eyebrow text-sm">{signup ? "Get started" : mode === "forgot" ? "Let’s get you back in" : "Welcome back"}</p>
              <h1 className="auth-headline mt-3 max-w-md text-3xl font-bold leading-[1.08] tracking-tight sm:text-4xl lg:text-[44px]">
                {signup ? "Start tracking with clarity." : mode === "forgot" ? "Back to your health record." : "Your health, all in one place."}
              </h1>
              <p className="mt-4 max-w-sm text-sm leading-relaxed text-auth-soft sm:text-base">Sync smartwatch vitals, scan lab reports, and explore personalized insights with KayaSaiyam AI.</p>
            </div>
            <div className="hidden pt-14 lg:block"><AccountSwitch signup={signup} onSwitch={onSwitch} /></div>
          </section>
          <section aria-label="Account form" className="auth-form min-w-0 self-center rounded-2xl border p-6 sm:p-8 lg:p-6">
            <ContentReveal page key={pathname}>{children}</ContentReveal>
          </section>
          <div className="lg:hidden"><AccountSwitch signup={signup} onSwitch={onSwitch} /></div>
        </main>
        <p className="mx-auto w-full max-w-7xl px-5 pb-4 pt-3 text-xs leading-relaxed text-auth-soft sm:px-10 lg:px-16 lg:py-2">Built by ByteForce. Clinically validated by Dr. Prateek Jain, BHMS. ArogyaSync supports conversations with your doctor and does not diagnose.</p>
      </div>
    );
  }
  return (
    <div className="flex min-h-screen flex-col max-md:overflow-x-clip">
      <header data-shell>
        <div className="mx-auto flex h-18 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="flex items-center gap-2.5 rounded-full outline-hidden focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11"
          >
            <BrandLogo />
          </Link>
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto grid w-full max-w-7xl flex-1 items-start gap-10 px-4 py-10 sm:px-6 lg:px-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-16 lg:py-20">
        <div className="min-w-0">
          <div className="eyebrow">Full-body health record</div>
          <p className="mt-4 heading max-w-xl text-4xl leading-[1.08] sm:text-[3.5rem]">
            One calm record of every number your checkup gives you.
          </p>
          <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-muted-foreground">
            Log readings at home, upload the lab report PDF, and see each value against its
            reference range. KayaSaiyam AI reads your own numbers before it answers.
          </p>
          <dl className="mt-10 hidden max-w-lg border-t border-foreground/10 lg:block">
            {FACTS.map(([figure, text]) => (
              <div
                key={figure}
                className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-baseline gap-4 border-b border-foreground/10 py-4"
              >
                <dt className="num text-2xl text-royal">{figure}</dt>
                <dd className="text-sm leading-relaxed text-muted-foreground">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="w-full rounded-[28px] border bg-card p-6 shadow-card sm:p-8">
          <ContentReveal page key={pathname}>{children}</ContentReveal>
        </div>
      </main>
      <footer data-shell className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <p className="border-t border-foreground/10 py-6 text-xs leading-relaxed text-muted-foreground">
          Built by ByteForce. Clinically validated by Dr. Prateek Jain, BHMS. ArogyaSync supports
          conversations with your doctor and does not diagnose.
        </p>
      </footer>
    </div>
  );
}

function AccountSwitch({ signup, onSwitch }: { signup: boolean; onSwitch?: (() => void) | undefined }) {
  return <div className="text-sm text-auth-soft">
    <p>{signup ? "Already have an account?" : "New to ArogyaSync?"}</p>
    <button type="button" onClick={onSwitch} className="auth-switch mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-sm font-semibold underline underline-offset-4 outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
      {signup ? "Sign in" : "Create an account"}<ArrowUpRight aria-hidden="true" size={16} strokeWidth={1.5} />
    </button>
  </div>;
}

export function AuthField({
  id,
  label,
  error,
  hint,
  className,
  revealPassword = false,
  ...input
}: {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: string;
  revealPassword?: boolean;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <div className="relative">
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={`h-12 w-full min-w-0 rounded-2xl border bg-card px-3.5 text-base outline-hidden md:text-[15px] transition-colors placeholder:text-muted-foreground/85 focus:border-primary focus:ring-2 focus:ring-ring/20 ${error ? "border-zone-danger" : "border-input"} ${revealPassword ? "pr-12" : ""} ${className ?? ""}`}
        {...input}
        type={revealPassword && visible ? "text" : input.type}
      />
      {revealPassword && <button type="button" aria-label={visible ? "Hide password" : "Show password"} aria-pressed={visible} onClick={() => setVisible(!visible)} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-xl text-muted-foreground outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        <IconMorph state={visible ? "visible" : "hidden"}>{visible ? <EyeOff size={18} strokeWidth={1.5} /> : <Eye size={18} strokeWidth={1.5} />}</IconMorph>
      </button>}
      </div>
      {error ? (
        <p id={`${id}-error`} className="text-xs text-zone-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
