import { createFileRoute } from "@tanstack/react-router";
import { motion, useReducedMotion } from "framer-motion";
import { Pill, Utensils } from "lucide-react";
import { PageHeader, PageSkeleton } from "@/components/app/AppShell";
import { CalorieCounter } from "@/components/app/CalorieCounter";
import { PillReminders } from "@/components/app/PillReminders";
import { ic } from "@/components/app/styles";
import { ContentReveal } from "@/components/craft/ContentReveal";
import { useHealth } from "@/lib/health/store";
import { springSnappy } from "@/lib/motion";
import { cn } from "@/lib/utils";

type DailyCareTab = "calories" | "reminders";

const TAB_ITEMS: readonly { id: DailyCareTab; label: string; short: string; icon: typeof Utensils }[] = [
  { id: "calories", label: "Calorie Counter", short: "Calories", icon: Utensils },
  { id: "reminders", label: "Smart Pill Reminders", short: "Pill Reminders", icon: Pill },
];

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
  const reduced = useReducedMotion();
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

      <div className="mb-6 flex justify-start max-sm:justify-stretch">
        <div
          role="tablist"
          aria-label="Daily care tools"
          className="inline-flex max-w-full items-center rounded-full border border-border bg-card/90 p-1 shadow-card backdrop-blur-md max-sm:grid max-sm:w-full max-sm:grid-cols-2"
        >
          {TAB_ITEMS.map(({ id, label, short, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                id={`daily-care-tab-${id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`daily-care-panel-${id}`}
                onClick={() => selectTab(id)}
                className={cn(
                  "relative inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 text-sm font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11 max-sm:px-3 max-sm:text-[13px]",
                  active
                    ? "text-nav-pill-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="daily-care-active-pill"
                    transition={reduced ? { duration: 0 } : springSnappy}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-nav-pill ring-1 ring-nav-pill-border/60"
                  />
                )}
                <Icon {...ic} className="relative shrink-0" />
                <span className="relative max-[420px]:hidden">{label}</span>
                <span className="relative hidden max-[420px]:inline">{short}</span>
              </button>
            );
          })}
        </div>
      </div>

      <ContentReveal key={tab}>
        {tab === "calories" ? (
          <div
            id="daily-care-panel-calories"
            role="tabpanel"
            aria-labelledby="daily-care-tab-calories"
          >
            <section className="surface p-5 sm:p-7">
              <CalorieCounter />
            </section>
          </div>
        ) : (
          <div
            id="daily-care-panel-reminders"
            role="tabpanel"
            aria-labelledby="daily-care-tab-reminders"
          >
            <PillReminders />
          </div>
        )}
      </ContentReveal>
    </div>
  );
}
