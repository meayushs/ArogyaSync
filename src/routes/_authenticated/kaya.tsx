import { ConsultationHistory } from "@/components/app/ConsultationHistory";
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, PageSkeleton } from "@/components/app/AppShell";
import { LabExplainer } from "@/components/app/LabExplainer";
import { MealSwaps } from "@/components/app/MealSwaps";
import { Notebook } from "@/components/app/Notebook";
import { useHealth } from "@/lib/health/store";
import { questionDraft } from "@/lib/health/kaya";

export const Route = createFileRoute("/_authenticated/kaya")({
  validateSearch: (search: Record<string, unknown>): { prompt?: string } => {
    const prompt = questionDraft(search["prompt"]);
    return prompt ? { prompt } : {};
  },
  head: () => ({
    meta: [
      { title: "KayaSaiyam AI — ArogyaSync" },
      { name: "description", content: "Ask everyday questions about diabetes and blood pressure, get lab reports explained in plain words, and find Indian home-meal swaps suited to your readings." },
      { property: "og:title", content: "KayaSaiyam AI — ArogyaSync" },
      { property: "og:description", content: "A care companion for everyday questions, lab reports and Indian home meals." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: KayaPage,
  // Shown in place of the page only while its code is still arriving.
  pendingComponent: PageSkeleton,
});

function KayaPage() {
  const { ready } = useHealth();
  const { prompt } = Route.useSearch();
  const navigate = Route.useNavigate();
  if (!ready) return <PageSkeleton />;
  return (
    <div>
      <PageHeader
        eyebrow="Kaya, the body · Saiyam, balance"
        title="KayaSaiyam AI"
        lead="A care companion that reads your own log before it answers. It explains, suggests and tells you when a doctor should be involved."
      />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="min-w-0 lg:sticky lg:top-24">
          <Notebook
            initialPrompt={prompt ?? ""}
            onPromptConsumed={() => void navigate({ to: ".", search: {}, replace: true, resetScroll: false })}
          />
        </div>
        <div id="lab-explainer" className="min-w-0 scroll-mt-24">
          <LabExplainer />
        </div>
      </div>
      <ConsultationHistory />
      <div id="diet-plans" className="mt-8 scroll-mt-24">
        <MealSwaps />
      </div>
    </div>
  );
}
