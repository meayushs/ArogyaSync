import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/craft/ThemeToggle";
import { BrandMark } from "./BrandMark";

const FACTS: [string, string][] = [
  ["40", "checkup values tracked across seven panels, from lipids to thyroid"],
  ["01", "private record per account, visible only to you"],
  ["30", "days summarised on one page for your doctor"],
];

/** Shell for the sign-in and password pages: masthead, an editorial column and the form. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/auth" className="flex items-center gap-2.5 rounded-lg outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
            <BrandMark />
            <span>
              <span className="block font-serif text-[22px] leading-none">ArogyaSync</span>
              <span className="eyebrow mt-1 block text-[9.5px]">with KayaSaiyam AI</span>
            </span>
          </Link>
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto grid w-full max-w-6xl flex-1 items-start gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-16 lg:py-20">
        <div className="min-w-0">
          <div className="eyebrow">Full-body health record</div>
          <p className="mt-4 max-w-xl font-serif text-5xl leading-[1.02] sm:text-6xl">One calm record of every number your checkup gives you.</p>
          <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-muted-foreground">
            Log readings at home, upload the lab report PDF, and see each value against its reference range. KayaSaiyam AI reads your own numbers before it answers.
          </p>
          <dl className="mt-10 hidden max-w-lg border-t lg:block">
            {FACTS.map(([figure, text]) => (
              <div key={figure} className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-baseline gap-4 border-b py-4">
                <dt className="num text-2xl text-primary">{figure}</dt>
                <dd className="text-sm leading-relaxed text-muted-foreground">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="surface w-full p-6 sm:p-8">{children}</div>
      </main>
      <footer className="border-t">
        <p className="mx-auto w-full max-w-6xl px-4 py-6 text-xs leading-relaxed text-muted-foreground sm:px-6">
          Built by ByteForce. Clinically validated by Dr. Prateek Jain, BHMS. ArogyaSync supports conversations with your doctor and does not diagnose.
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
  ...input
}: { id: string; label: string; error?: string | undefined; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={`h-12 w-full min-w-0 rounded-[10px] border bg-background px-3.5 text-[15px] outline-hidden transition-colors placeholder:text-muted-foreground/60 focus:border-primary focus:ring-2 focus:ring-ring/15 ${error ? "border-zone-danger" : ""}`}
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
