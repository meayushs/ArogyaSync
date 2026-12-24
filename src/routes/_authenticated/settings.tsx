import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, PageSkeleton } from "@/components/app/AppShell";
import { SettingsPanels } from "@/components/app/SettingsPanels";
import { useHealth } from "@/lib/health/store";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Settings — ArogyaSync" },
      {
        name: "description",
        content:
          "ArogyaSync settings: theme, measurement and glucose units, KayaSaiyam AI response style, password, data export and account deletion.",
      },
      { property: "og:title", content: "Settings — ArogyaSync" },
      {
        property: "og:description",
        content: "Appearance, units, security and your data, in one place.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const { ready } = useHealth();
  if (!ready) return <PageSkeleton />;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow="Your account"
        title="Settings"
        lead="Appearance, units, security and what happens to your data."
      />
      <SettingsPanels />
    </div>
  );
}
