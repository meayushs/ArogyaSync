import { createFileRoute, Link } from "@tanstack/react-router";
import { Mic, Pill, PenLine, ScanLine, Utensils } from "lucide-react";
import { PageHeader, PageSkeleton } from "@/components/app/AppShell";
import { CalorieCounter } from "@/components/app/CalorieCounter";
import { HistoryLedger, type HistoryFilter } from "@/components/app/HistoryLedger";
import { LabScanner } from "@/components/app/LabScanner";
import { VoiceLogger } from "@/components/app/VoiceLogger";
import { VitalsForm } from "@/components/app/VitalsForm";
import { WatchCard } from "@/components/app/WatchCard";
import { ic } from "@/components/app/styles";
import { TactileRadio } from "@/components/craft/TactileRadio";
import { ContentReveal } from "@/components/craft/ContentReveal";
import { useHealth } from "@/lib/health/store";

type Mode = "manual" | "scan" | "voice" | "calories";
const FILTERS: HistoryFilter[] = ["all", "vitals", "lab", "prescription"];

export const Route = createFileRoute("/_authenticated/log")({
  validateSearch: (search: Record<string, unknown>): { mode?: Mode; q?: string; type?: HistoryFilter } => {
    const mode = search["mode"];
    const q = search["q"];
    const type = search["type"];
    return {
      ...(mode === "scan" || mode === "voice" || mode === "calories" ? { mode } : {}),
      ...(typeof q === "string" && q ? { q: q.slice(0, 80) } : {}),
      ...(typeof type === "string" && type !== "all" && (FILTERS as string[]).includes(type) ? { type: type as HistoryFilter } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "Scan & Log — ArogyaSync" },
      { name: "description", content: "Type or speak vitals in Hindi, Hinglish or English, or scan a report. Review every value before saving." },
      { property: "og:title", content: "Scan & Log — ArogyaSync" },
      { property: "og:description", content: "Type, speak or scan readings. Review every value before saving to your private history." },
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
    ...(merged.mode === "scan" || merged.mode === "voice" || merged.mode === "calories" ? { mode: merged.mode } : {}),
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
        lead="Type or speak a reading, or upload a lab report or prescription. Review the detected values and medicine schedules before saving."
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
              { value: "voice", label: "Voice", icon: <Mic {...ic} /> },
              { value: "calories", label: "Calories", icon: <Utensils {...ic} /> },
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
            ) : mode === "voice" ? (
              <VoiceLogger />
            ) : mode === "calories" ? (
              <CalorieCounter />
            ) : (
              <LabScanner />
            )}
          </ContentReveal>
      </section>

      <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2"><Link to="/pills" className="inline-flex min-h-11 items-center gap-2 text-sm text-royal"><Pill {...ic}/>Open Pill Reminders</Link><button type="button" onClick={() => void navigate({ to: ".", search: (prev) => nextSearch(prev, { mode: "calories" }), replace: true, resetScroll: false })} className="inline-flex min-h-11 items-center gap-2 text-sm text-royal"><Utensils {...ic}/>Open Calorie Counter &amp; Diet Gaps</button></div>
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
