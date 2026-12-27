import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, PageSkeleton } from "@/components/app/AppShell";
import { CalorieCounter } from "@/components/app/CalorieCounter";
import { useHealth } from "@/lib/health/store";

export const Route = createFileRoute("/_authenticated/calories")({
  head: () => ({
    meta: [
      { title: "Calorie Counter — ArogyaSync" },
      {
        name: "description",
        content:
          "Track Indian home meals, street food, chaat and global dishes by photo or search. Review nutrients and diet gaps against ICMR-NIN RDA baselines.",
      },
      { property: "og:title", content: "Calorie Counter — ArogyaSync" },
      {
        property: "og:description",
        content: "Photo AI and manual calorie tracking with micronutrient breakdown and diet gap insights.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CaloriesPage,
  pendingComponent: PageSkeleton,
});

function CaloriesPage() {
  const { ready } = useHealth();
  if (!ready) return <PageSkeleton />;
  return (
    <div>
      <PageHeader
        eyebrow="Nutrition & Diet Gaps"
        title="Calorie Counter"
        lead="Search Indian home meals, street food, chaat, or any dish worldwide — or snap a meal photo. Review every estimate before saving."
      />
      <section className="surface p-5 sm:p-7">
        <CalorieCounter />
      </section>
    </div>
  );
}
