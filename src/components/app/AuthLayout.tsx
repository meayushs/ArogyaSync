import { Link, useLocation } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ContentReveal } from "@/components/craft/ContentReveal";
import { ThemeToggle } from "@/components/craft/ThemeToggle";
import { BrandMark } from "./BrandMark";

const FACTS: [string, string][] = [
  ["40", "checkup values tracked across seven panels, from lipids to thyroid"],
  ["01", "private record per account, visible only to you"],
  ["30", "days summarised on one page for your doctor"],
];

/** Shell for the sign-in and password pages: masthead, an editorial column and the form. */
export function AuthLayout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <div className="flex min-h-screen flex-col max-md:overflow-x-clip">
      <header>
        <div className="mx-auto flex h-18 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link
            to="/auth"
            className="flex items-center gap-2.5 rounded-full outline-hidden focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11"
          >
            <BrandMark />
            <span>
              <span className="heading block text-lg leading-none">ArogyaSync</span>
              <span className="eyebrow mt-1 block text-[9.5px]">with KayaSaiyam AI</span>
            </span>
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
                <dt className="num text-2xl text-primary">{figure}</dt>
                <dd className="text-sm leading-relaxed text-muted-foreground">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="w-full rounded-[28px] border bg-card p-6 shadow-card sm:p-8">
          <ContentReveal key={pathname}>{children}</ContentReveal>
        </div>
      </main>
      <footer className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <p className="border-t border-foreground/10 py-6 text-xs leading-relaxed text-muted-foreground">
          Built by ByteForce. Clinically validated by Dr. Prateek Jain, BHMS. ArogyaSync supports
          conversations with your doctor and does not diagnose.
        </p>
      </footer>
    </div>
  );
}

export function AuthField({
  id,
  label,
  error,
  hint,
  className,
  ...input
}: {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={`h-12 w-full min-w-0 rounded-2xl border bg-card px-3.5 text-base outline-hidden md:text-[15px] transition-colors placeholder:text-muted-foreground/60 focus:border-primary focus:ring-2 focus:ring-ring/20 ${error ? "border-zone-danger" : "border-input"} ${className ?? ""}`}
        {...input}
      />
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
