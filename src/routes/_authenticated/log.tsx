import { createFileRoute } from "@tanstack/react-router";
import { PenLine, ScanLine } from "lucide-react";
import { PageHeader, PageSkeleton } from "@/components/app/AppShell";
import { HistoryLedger, type HistoryFilter } from "@/components/app/HistoryLedger";
import { LabScanner } from "@/components/app/LabScanner";
import { VitalsForm } from "@/components/app/VitalsForm";
import { WatchCard } from "@/components/app/WatchCard";
import { ic } from "@/components/app/styles";
import { TactileRadio } from "@/components/craft/TactileRadio";
import { ContentReveal } from "@/components/craft/ContentReveal";
import { useHealth } from "@/lib/health/store";

type Mode = "manual" | "scan";
const FILTERS: HistoryFilter[] = ["all", "vitals", "lab", "prescription"];

export const Route = createFileRoute("/_authenticated/log")({
  validateSearch: (search: Record<string, unknown>): { mode?: Mode; q?: string; type?: HistoryFilter } => {
    const mode = search["mode"];
    const q = search["q"];
    const type = search["type"];
    return {
      ...(mode === "scan" ? { mode: "scan" as const } : {}),
      ...(typeof q === "string" && q ? { q: q.slice(0, 80) } : {}),
      ...(typeof type === "string" && type !== "all" && (FILTERS as string[]).includes(type) ? { type: type as HistoryFilter } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "Scan & Log — ArogyaSync" },
      { name: "description", content: "Log vitals by hand, or upload a lab report PDF or photo, review the detected full-body values and save them to your profile." },
      { property: "og:title", content: "Scan & Log — ArogyaSync" },
      { property: "og:description", content: "Log vitals by hand or upload a lab report. Every record lands in one searchable history." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LogPage,
  // Shown in place of the page only while its code is still arriving.
  pendingComponent: PageSkeleton,
});

type LogSearch = { mode?: Mode; q?: string; type?: HistoryFilter };

/** Next search state with empty values left out, so the URL stays clean. */
function nextSearch(prev: LogSearch, patch: { mode?: Mode; q?: string; type?: HistoryFilter }): LogSearch {
  const merged = { ...prev, ...patch };
  return {
    ...(merged.mode === "scan" ? { mode: "scan" as const } : {}),
    ...(merged.q ? { q: merged.q } : {}),
    ...(merged.type && merged.type !== "all" ? { type: merged.type } : {}),
  };
}

function LogPage() {
  const { ready } = useHealth();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const mode: Mode = search.mode ?? "manual";

  if (!ready) return <PageSkeleton />;

  return (
    <div>
      <PageHeader
        eyebrow="Scan, don't type"
        title="Log today's readings"
        lead="Enter a reading in a few seconds, or upload a lab report PDF or photo and review every value it finds before saving."
        aside={
          <TactileRadio
            label="Logging mode"
            value={mode}
            onChange={(next) =>
              void navigate({ to: ".", search: (prev) => nextSearch(prev, { mode: next }), replace: true, resetScroll: false })
            }
            options={[
              { value: "manual", label: "Manual", icon: <PenLine {...ic} /> },
              { value: "scan", label: "Report scan", icon: <ScanLine {...ic} /> },
            ]}
          />
        }
      />

      <section className="surface p-5 sm:p-7">
          <ContentReveal key={mode}>
            {mode === "manual" ? (
              <div className="mx-auto max-w-xl">
                <VitalsForm />
              </div>
            ) : (
              <LabScanner />
            )}
          </ContentReveal>
      </section>

      <div className="mt-8">
        <WatchCard />
      </div>

      <div className="mt-8">
        <HistoryLedger
          query={search.q ?? ""}
          filter={search.type ?? "all"}
          onQuery={(q) => void navigate({ to: ".", search: (prev) => nextSearch(prev, { q }), replace: true, resetScroll: false })}
          onFilter={(type) => void navigate({ to: ".", search: (prev) => nextSearch(prev, { type }), replace: true, resetScroll: false })}
        />
      </div>
    </div>
  );
}
