import { createFileRoute, Link } from "@tanstack/react-router";
import { FileCheck2, ShieldAlert } from "lucide-react";
import { BrandLogo } from "@/components/app/BrandLogo";
import { ThemeToggle } from "@/components/craft/ThemeToggle";
import { fetchPublicDoctorSnapshot } from "@/lib/emergency.functions";

export const Route = createFileRoute("/e/s/$token")({
  loader: ({ params }) => fetchPublicDoctorSnapshot({ data: params.token }),
  pendingComponent: () => (
    <div className="flex min-h-dvh w-full items-center justify-center bg-background p-4">
      <div aria-busy className="h-72 w-full max-w-[480px] shimmer rounded-3xl" />
    </div>
  ),
  errorComponent: () => (
    <div className="flex min-h-dvh w-full items-center justify-center bg-background p-4 text-center">
      <div role="alert" className="w-full max-w-[480px] rounded-3xl border bg-card p-6 shadow-pop">
        <ShieldAlert aria-hidden size={28} strokeWidth={1.75} className="mx-auto text-zone-borderline" />
        <h1 className="heading mt-3 text-xl">Temporarily unavailable</h1>
        <p className="mt-2 text-sm text-muted-foreground">Could not verify this summary snapshot right now. Please try again in a moment.</p>
      </div>
    </div>
  ),
  head: () => ({
    meta: [
      { title: "Verify Doctor Summary Snapshot — ArogyaSync" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: SnapshotVerifyPage,
});

function SnapshotVerifyPage() {
  const res = Route.useLoaderData();
  return (
    <div className="flex min-h-dvh w-full flex-col bg-background text-foreground">
      <header data-shell className="mx-auto flex w-full max-w-[480px] items-center justify-between px-4 py-3.5">
        <Link
          to="/auth"
          className="inline-flex min-h-11 items-center rounded-xl outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        >
          <BrandLogo />
        </Link>
        <ThemeToggle />
      </header>
      <main className="mx-auto w-full max-w-[480px] flex-1 px-4 pb-8 pt-1">
        {!res.ok ? (
          <section className="rounded-3xl border bg-card p-6 text-center shadow-pop sm:p-7">
            <ShieldAlert size={28} strokeWidth={1.75} className="mx-auto text-zone-borderline" />
            <h1 className="heading mt-3 text-2xl">
              {res.reason === "expired" ? "Snapshot expired" : "Snapshot not found"}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {res.reason === "expired"
                ? "This PDF verification snapshot passed its 90-day window. Request a freshly generated summary."
                : "This verification QR link is invalid or was revoked. No patient data is displayed."}
            </p>
          </section>
        ) : (
          <article className="space-y-5 rounded-3xl border bg-card p-5 shadow-pop sm:p-6">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-zone-normal-tint text-zone-normal">
                <FileCheck2 size={20} strokeWidth={1.85} />
              </span>
              <div className="min-w-0">
                <p className="font-brand text-[11px] font-medium uppercase tracking-[0.06em] text-zone-normal">Snapshot Verified</p>
                <h1 className="heading mt-1 text-2xl">14-Day Doctor Summary</h1>
                <p className="mt-1 text-xs text-muted-foreground">
                  Generated{" "}
                  <span className="num text-foreground/90">
                    {new Date(res.snapshot.createdAt).toLocaleString("en-IN")}
                  </span>
                </p>
              </div>
            </div>

            <dl className="grid grid-cols-1 gap-3 rounded-2xl bg-secondary p-4 text-sm sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="font-brand text-xs text-muted-foreground">Period</dt>
                <dd className="num mt-0.5 break-words font-medium">
                  {res.snapshot.periodStart} to {res.snapshot.periodEnd}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="font-brand text-xs text-muted-foreground">Pill adherence</dt>
                <dd className="num mt-0.5 break-words font-medium">
                  {res.snapshot.summaryMeta.doseTaken} / {res.snapshot.summaryMeta.doseTotal} doses
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="font-brand text-xs text-muted-foreground">Active medicines</dt>
                <dd className="num mt-0.5 break-words font-medium">{res.snapshot.summaryMeta.medCount}</dd>
              </div>
              <div className="min-w-0">
                <dt className="font-brand text-xs text-muted-foreground">Meal log days</dt>
                <dd className="num mt-0.5 break-words font-medium">
                  {res.snapshot.summaryMeta.mealDays} days ({Math.round(res.snapshot.summaryMeta.avgCalories)} kcal avg)
                </dd>
              </div>
            </dl>

            <div className="rounded-2xl bg-secondary p-4 text-xs text-muted-foreground">
              <div className="font-brand font-medium text-foreground">Integrity digest (SHA-256)</div>
              <div className="mt-1 select-all break-all font-mono text-[11px] tabular-nums">{res.snapshot.digest}</div>
            </div>

            <p className="text-xs leading-relaxed text-muted-foreground">
              For patient privacy, names, emails, phone numbers, and full clinical notes are never
              exposed on this verification link. Assistive care coordination only — not a diagnosis.
            </p>
          </article>
        )}
      </main>
      <footer data-shell className="mx-auto flex w-full max-w-[480px] flex-col items-center gap-2 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-2 text-center text-xs text-muted-foreground">
        <div className="flex items-center gap-2 font-brand text-[11px] font-medium">
          <Link
            to="/privacy"
            search={{ from: "auth" }}
            className="inline-flex min-h-11 items-center rounded-full px-3 outline-hidden transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
          >
            Privacy
          </Link>
          <Link
            to="/terms"
            search={{ from: "auth" }}
            className="inline-flex min-h-11 items-center rounded-full px-3 outline-hidden transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
          >
            Terms
          </Link>
        </div>
      </footer>
    </div>
  );
}
