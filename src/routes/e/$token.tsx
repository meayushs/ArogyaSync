import { createFileRoute, Link } from "@tanstack/react-router";
import { PhoneCall, ShieldAlert, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/app/BrandLogo";
import { ThemeToggle } from "@/components/craft/ThemeToggle";
import { fetchPublicEmergencyCard } from "@/lib/emergency.functions";
import type { PublicEmergencyCard } from "@/lib/health/emergency";

export const Route = createFileRoute("/e/$token")({
  loader: ({ params }) => fetchPublicEmergencyCard({ data: params.token }),
  pendingComponent: () => (
    <div className="flex min-h-dvh w-full items-center justify-center bg-background p-4">
      <div aria-busy className="h-80 w-full max-w-[440px] shimmer rounded-3xl" />
    </div>
  ),
  errorComponent: () => (
    <div className="flex min-h-dvh w-full items-center justify-center bg-background p-4 text-center">
      <div role="alert" className="w-full max-w-[440px] rounded-3xl border bg-card p-6 shadow-pop">
        <ShieldAlert aria-hidden size={28} strokeWidth={1.75} className="mx-auto text-zone-danger" />
        <h1 className="heading mt-3 text-xl">Temporarily unavailable</h1>
        <p className="mt-2 text-sm text-muted-foreground">Could not load this emergency card right now. In an emergency, call <strong className="num text-foreground">112</strong>.</p>
      </div>
    </div>
  ),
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
    <div className="flex min-h-dvh w-full flex-col bg-background text-foreground">
      <header data-shell className="mx-auto flex w-full max-w-[440px] items-center justify-between px-4 py-3.5">
        <Link
          to="/auth"
          className="inline-flex min-h-11 items-center rounded-xl outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        >
          <BrandLogo />
        </Link>
        <ThemeToggle />
      </header>

      <main className="mx-auto w-full max-w-[440px] flex-1 px-4 pb-8 pt-1">
        {!result.ok ? (
          <section className="rounded-3xl border bg-card p-6 text-center shadow-pop sm:p-7">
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
            <a
              href="tel:112"
              className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-zone-danger-solid px-5 text-sm font-semibold text-white outline-hidden transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-zone-danger-solid"
            >
              <PhoneCall size={16} strokeWidth={2} />
              Call 112
            </a>
            <p className="mt-3 text-xs text-muted-foreground">
              In a medical emergency in India, call <strong className="num text-foreground">112</strong> or{" "}
              <strong className="num text-foreground">108</strong> immediately.
            </p>
          </section>
        ) : (
          <EmergencyCardBody card={result.card} />
        )}
      </main>

      <footer data-shell className="mx-auto flex w-full max-w-[440px] flex-col items-center gap-2 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-2 text-center text-xs text-muted-foreground">
        <p className="leading-relaxed">
          Assistive care coordination record ·{" "}
          <span className="whitespace-nowrap">Mumbai (ap-south-1)</span>. Verify directly with
          patient or clinician.
        </p>
        <p className="text-[11px] opacity-85">
          ArogyaSync Emergency Health Card. Read-only public view for emergency responders.
        </p>
        <div className="flex items-center gap-2 pt-0.5 font-brand text-[11px] font-medium">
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

function EmergencyCardBody({ card }: { card: PublicEmergencyCard }) {
  const { sharedFields } = card;
  const nothingShared =
    !sharedFields.bloodGroup &&
    !sharedFields.allergies &&
    !sharedFields.medications &&
    !sharedFields.sosContact;

  return (
    <article className="space-y-5 rounded-3xl border bg-card p-5 shadow-pop sm:p-6">
      <header className="flex flex-col gap-3">
        <p className="flex items-center gap-1.5 font-brand text-[11px] font-medium uppercase tracking-[0.06em] text-primary">
          <ShieldCheck aria-hidden size={15} strokeWidth={2} className="shrink-0" />
          Read-only Emergency Health Card
        </p>
        <div>
          <h1 className="heading text-[1.65rem] leading-tight">Emergency Summary</h1>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Only owner-consented details appear below · Updated{" "}
            <span className="num text-foreground/90">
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
          className="press-feedback mt-1 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-zone-danger-solid px-5 text-sm font-semibold text-white outline-hidden transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-zone-danger-solid"
        >
          <PhoneCall size={17} strokeWidth={2} />
          Call 112
        </a>
      </header>

      {nothingShared ? (
        <p className="rounded-2xl bg-secondary p-4 text-sm text-muted-foreground">
          The owner has currently hidden all emergency details on this card.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {sharedFields.bloodGroup && (
            <section className="flex items-center justify-between gap-4 rounded-2xl bg-secondary p-4">
              <span className="font-brand text-xs font-medium text-muted-foreground">
                Blood group
              </span>
              <span className="num text-[2rem] font-bold leading-none text-foreground">
                {card.bloodGroup || "–"}
              </span>
            </section>
          )}

          {sharedFields.allergies && (
            <section className="flex flex-col gap-2.5 rounded-2xl bg-secondary p-4">
              <span className="font-brand text-xs font-medium text-muted-foreground">
                Allergies
              </span>
              {card.allergies && card.allergies.length > 0 ? (
                <ul className="flex flex-wrap gap-2">
                  {card.allergies.map((a) => (
                    <li
                      key={a}
                      className="inline-flex max-w-full items-center break-words rounded-full border border-zone-danger/35 bg-zone-danger-tint px-3 py-1 font-brand text-xs font-medium text-foreground [overflow-wrap:anywhere]"
                    >
                      {a}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">None listed</p>
              )}
            </section>
          )}

          {sharedFields.medications && (
            <section className="flex flex-col gap-2.5 rounded-2xl bg-secondary p-4">
              <span className="font-brand text-xs font-medium text-muted-foreground">
                Active medications (patient-entered)
              </span>
              {card.medications && card.medications.length > 0 ? (
                <ul className="divide-y divide-border/80">
                  {card.medications.map((m, idx) => (
                    <li key={`${m.name}-${idx}`} className="py-2 text-sm break-words first:pt-0 last:pb-0">
                      <span className="font-medium text-foreground">{m.name}</span>
                      <span className="text-muted-foreground">
                        {" · "}
                        <span className="num">{m.dosage}</span> · {m.mealTiming}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">None listed</p>
              )}
            </section>
          )}

          {sharedFields.sosContact && (
            <section className="flex flex-col gap-3 rounded-2xl bg-secondary p-4">
              <span className="font-brand text-xs font-medium text-muted-foreground">
                SOS contact
              </span>
              {card.sosContact ? (
                <>
                  <div className="min-w-0 space-y-0.5">
                    <div className="break-words text-sm font-medium text-foreground [overflow-wrap:anywhere]">
                      {card.sosContact.name || "Emergency contact"}
                      {card.sosContact.relation ? (
                        <span className="text-muted-foreground"> · {card.sosContact.relation}</span>
                      ) : null}
                    </div>
                    {card.sosContact.phone && (
                      <div className="num text-lg font-semibold text-foreground">
                        {card.sosContact.phone}
                      </div>
                    )}
                  </div>
                  {card.sosContact.phone && (
                    <a
                      href={`tel:${card.sosContact.phone.replace(/[^\d+]/g, "")}`}
                      className="press-feedback inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground outline-hidden transition-colors hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <PhoneCall size={16} strokeWidth={2} />
                      Call contact
                    </a>
                  )}
                </>
              ) : (
                <p className="text-sm text-muted-foreground">No SOS contact listed</p>
              )}
            </section>
          )}
        </div>
      )}
    </article>
  );
}
