import { createFileRoute, Link } from "@tanstack/react-router";
import { FileCheck2, ShieldAlert } from "lucide-react";
import { BrandLogo } from "@/components/app/BrandLogo";
import { ThemeToggle } from "@/components/craft/ThemeToggle";
import { fetchPublicDoctorSnapshot } from "@/lib/emergency.functions";

export const Route = createFileRoute("/e/s/$token")({
  loader: ({ params }) => fetchPublicDoctorSnapshot({ data: params.token }),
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
    <div className="auth-canvas relative isolate flex min-h-dvh w-full flex-col">
      <div
        aria-hidden="true"
        className="auth-wave pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      />
      <header className="mx-auto flex w-full max-w-xl items-center justify-between px-4 py-5 sm:px-6">
        <Link
          to="/auth"
          className="inline-flex min-h-11 items-center rounded-xl outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        >
          <BrandLogo />
        </Link>
        <ThemeToggle />
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-12 sm:px-6">
        {!res.ok ? (
          <section className="surface p-6 text-center sm:p-8">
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
          <article className="surface space-y-5 p-6 sm:p-7">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-zone-normal-tint text-zone-normal">
                <FileCheck2 size={20} strokeWidth={1.85} />
              </span>
              <div>
                <p className="eyebrow text-zone-normal">Snapshot Verified</p>
                <h1 className="heading mt-1 text-2xl">14-Day Doctor Summary</h1>
                <p className="mt-1 text-xs text-muted-foreground">
                  Generated{" "}
                  <span className="num">
                    {new Date(res.snapshot.createdAt).toLocaleString("en-IN")}
                  </span>
                </p>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-secondary/55 p-4 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Period</dt>
                <dd className="num mt-0.5 font-medium">
                  {res.snapshot.periodStart} to {res.snapshot.periodEnd}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Pill adherence</dt>
                <dd className="num mt-0.5 font-medium">
                  {res.snapshot.summaryMeta.doseTaken} / {res.snapshot.summaryMeta.doseTotal} doses
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Active medicines</dt>
                <dd className="num mt-0.5 font-medium">{res.snapshot.summaryMeta.medCount}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Meal log days</dt>
                <dd className="num mt-0.5 font-medium">
                  {res.snapshot.summaryMeta.mealDays} days ({Math.round(res.snapshot.summaryMeta.avgCalories)} kcal avg)
                </dd>
              </div>
            </dl>

            <div className="rounded-xl border-0 bg-secondary/45 p-3 text-xs text-muted-foreground md:border md:border-border/70 md:bg-card/70">
              <div className="font-medium text-foreground">Integrity digest (SHA-256)</div>
              <div className="num mt-1 select-all break-all font-mono text-[11px]">{res.snapshot.digest}</div>
            </div>

            <p className="text-xs leading-relaxed text-muted-foreground">
              For patient privacy, names, emails, phone numbers, and full clinical notes are never
              exposed on this verification link. Assistive care coordination only — not a diagnosis.
            </p>
          </article>
        )}
      </main>
    </div>
  );
}
