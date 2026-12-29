import { createFileRoute, Link } from "@tanstack/react-router";
import { PhoneCall, ShieldAlert, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/app/BrandLogo";
import { ThemeToggle } from "@/components/craft/ThemeToggle";
import { fetchPublicEmergencyCard } from "@/lib/emergency.functions";
import type { PublicEmergencyCard } from "@/lib/health/emergency";

export const Route = createFileRoute("/e/$token")({
  loader: ({ params }) => fetchPublicEmergencyCard({ data: params.token }),
  head: () => ({
    meta: [
      { title: "Emergency Health Card — ArogyaSync" },
      { name: "robots", content: "noindex, nofollow" },
      {
        name: "description",
        content: "Read-only emergency health information explicitly consented by the card owner.",
      },
    ],
  }),
  component: EmergencyPublicPage,
});

function EmergencyPublicPage() {
  const result = Route.useLoaderData();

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
        {!result.ok ? (
          <section className="surface p-6 text-center sm:p-8">
            <ShieldAlert size={30} strokeWidth={1.75} className="mx-auto text-zone-danger" />
            <h1 className="heading mt-3 text-2xl">
              {result.reason === "revoked"
                ? "Emergency link revoked"
                : result.reason === "not_found"
                  ? "Card not found"
                  : "Temporarily unavailable"}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {result.reason === "revoked"
                ? "The owner revoked or regenerated this QR code. Ask for their latest emergency card."
                : result.reason === "not_found"
                  ? "This emergency QR link is invalid or has been removed. No personal health information is shown."
                  : "Could not reach the emergency card service right now. Try refreshing in a moment."}
            </p>
            <div className="mt-6 rounded-xl border border-zone-danger/30 bg-zone-danger-tint p-3.5 text-sm text-foreground">
              In a medical emergency in India, call <strong className="num">112</strong> or{" "}
              <strong className="num">108</strong> immediately.
            </div>
          </section>
        ) : (
          <EmergencyCardBody card={result.card} />
        )}
      </main>
    </div>
  );
}

function EmergencyCardBody({ card }: { card: PublicEmergencyCard }) {
  const { sharedFields } = card;
  const nothingShared =
    !sharedFields.bloodGroup &&
    !sharedFields.allergies &&
    !sharedFields.medications &&
    !sharedFields.sosContact;

  return (
    <article className="surface space-y-5 p-5 sm:p-7">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
        <div>
          <p className="eyebrow flex items-center gap-1.5 text-primary">
            <ShieldCheck size={14} strokeWidth={2} />
            Read-only Emergency Health Card
          </p>
          <h1 className="heading mt-1.5 text-2xl sm:text-3xl">Emergency Summary</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Only owner-consented details appear below. Updated{" "}
            <span className="num">
              {new Date(card.updatedAt).toLocaleDateString("en-IN", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })}
            </span>
          </p>
        </div>
        <a
          href="tel:112"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-zone-danger-solid px-4 text-sm font-medium text-white outline-hidden transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-zone-danger-solid"
        >
          <PhoneCall size={15} strokeWidth={2} />
          Call 112
        </a>
      </header>

      {nothingShared ? (
        <p className="text-sm text-muted-foreground">
          The owner has currently hidden all emergency details on this card.
        </p>
      ) : (
        <div className="space-y-4">
          {sharedFields.bloodGroup && (
            <section className="rounded-2xl bg-secondary/55 p-4">
              <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Blood group
              </div>
              <div className="num mt-1 text-3xl font-semibold text-foreground">
                {card.bloodGroup || "Not listed"}
              </div>
            </section>
          )}

          {sharedFields.allergies && (
            <section className="rounded-2xl bg-secondary/55 p-4">
              <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Allergies
              </div>
              {card.allergies && card.allergies.length > 0 ? (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {card.allergies.map((a) => (
                    <li
                      key={a}
                      className="rounded-full border border-zone-danger/30 bg-zone-danger-tint px-3 py-1 text-sm font-medium text-foreground"
                    >
                      {a}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-sm text-muted-foreground">None listed</p>
              )}
            </section>
          )}

          {sharedFields.medications && (
            <section className="rounded-2xl bg-secondary/55 p-4">
              <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Active medications (patient-entered)
              </div>
              {card.medications && card.medications.length > 0 ? (
                <ul className="mt-2 divide-y divide-border/60">
                  {card.medications.map((m, idx) => (
                    <li key={`${m.name}-${idx}`} className="py-2 first:pt-0 last:pb-0">
                      <div className="text-sm font-medium text-foreground">{m.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {m.dosage} · {m.mealTiming}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-sm text-muted-foreground">None listed</p>
              )}
            </section>
          )}

          {sharedFields.sosContact && (
            <section className="rounded-2xl bg-secondary/55 p-4">
              <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                SOS contact
              </div>
              {card.sosContact ? (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-foreground">
                      {card.sosContact.name || "Emergency contact"}
                    </div>
                    {card.sosContact.relation && (
                      <div className="text-xs text-muted-foreground">
                        {card.sosContact.relation}
                      </div>
                    )}
                    {card.sosContact.phone && (
                      <div className="num mt-0.5 text-sm text-foreground">
                        {card.sosContact.phone}
                      </div>
                    )}
                  </div>
                  {card.sosContact.phone && (
                    <a
                      href={`tel:${card.sosContact.phone.replace(/[^\d+]/g, "")}`}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground outline-hidden hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <PhoneCall size={15} strokeWidth={2} />
                      Call contact
                    </a>
                  )}
                </div>
              ) : (
                <p className="mt-1.5 text-sm text-muted-foreground">No SOS contact listed</p>
              )}
            </section>
          )}
        </div>
      )}

      <footer className="border-t pt-4 text-xs leading-relaxed text-muted-foreground">
        Assistive care coordination record provided by ArogyaSync (India, ap-south-1). Verify all
        allergies and medications directly with the patient or treating clinician. Not a clinical
        diagnosis.
      </footer>
    </article>
  );
}
