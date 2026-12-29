import { createFileRoute } from "@tanstack/react-router";
import { Pill, Utensils } from "lucide-react";
import { PageHeader, PageSkeleton } from "@/components/app/AppShell";
import { CalorieCounter } from "@/components/app/CalorieCounter";
import { PillReminders } from "@/components/app/PillReminders";
import { ContentReveal } from "@/components/craft/ContentReveal";
import { SquashToggle } from "@/components/craft/SquashToggle";
import { useHealth } from "@/lib/health/store";

type DailyCareTab = "calories" | "reminders";

export const Route = createFileRoute("/_authenticated/daily-care")({
  validateSearch: (search: Record<string, unknown>): { tab?: DailyCareTab } => {
    const raw = search["tab"];
    if (raw === "reminders") return { tab: "reminders" };
    if (raw === "calories") return { tab: "calories" };
    return {};
  },
  head: () => ({
    meta: [
      { title: "Daily Care Tools — ArogyaSync" },
      {
        name: "description",
        content:
          "Track Indian home meals, nutrients and diet gaps alongside your prescribed tablet schedule and quiet daily reminders.",
      },
      { property: "og:title", content: "Daily Care Tools — ArogyaSync" },
      {
        property: "og:description",
        content: "Calorie Counter and Smart Pill Reminders in one calm, private workspace.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DailyCarePage,
  pendingComponent: PageSkeleton,
});

function DailyCarePage() {
  const { ready } = useHealth();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const tab: DailyCareTab = search.tab ?? "calories";

  if (!ready) return <PageSkeleton />;

  const selectTab = (next: DailyCareTab) => {
    if (next === tab) return;
    void navigate({
      to: ".",
      search: { tab: next },
      resetScroll: false,
    });
  };

  return (
    <div>
      <PageHeader
        eyebrow="Nutrition & daily routine"
        title="Daily Care Tools"
        lead="Track meals and nutrient gaps alongside your prescribed tablet schedule — privately, in one place."
      />

      <div className="mb-6 flex min-w-0 justify-start max-sm:justify-stretch">
        <SquashToggle
          tone="theme"
          role="tablist"
          idPrefix="daily-care-tab"
          label="Daily care tools"
          value={tab}
          onChange={selectTab}
          className="min-w-0 max-sm:grid max-sm:w-full max-sm:grid-cols-2"
          itemClassName="min-w-0 px-5 max-sm:px-2.5 max-sm:text-[13px]"
          options={[
            {
              value: "calories",
              label: "Calorie Counter",
              shortLabel: "Calories",
              icon: (
                <Utensils
                  size={17}
                  strokeWidth={tab === "calories" ? 2 : 1.75}
                  className="shrink-0"
                />
              ),
              controls: "daily-care-panel-calories",
            },
            {
              value: "reminders",
              label: "Smart Pill Reminders",
              shortLabel: "Pill Reminders",
              icon: (
                <Pill
                  size={17}
                  strokeWidth={tab === "reminders" ? 2 : 1.75}
                  className="shrink-0"
                />
              ),
              controls: "daily-care-panel-reminders",
            },
          ]}
        />
      </div>

      <ContentReveal key={tab}>
        {tab === "calories" ? (
          <div
            id="daily-care-panel-calories"
            role="tabpanel"
            aria-labelledby="daily-care-tab-calories"
            className="min-w-0"
          >
            <section className="min-w-0 border-0 bg-transparent p-0 shadow-none md:rounded-2xl md:border md:bg-card md:p-7 md:shadow-card">
              <CalorieCounter />
            </section>
          </div>
        ) : (
          <div
            id="daily-care-panel-reminders"
            role="tabpanel"
            aria-labelledby="daily-care-tab-reminders"
            className="min-w-0"
          >
            <PillReminders />
          </div>
        )}
      </ContentReveal>
    </div>
  );
}
