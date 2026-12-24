import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, PageSkeleton } from "@/components/app/AppShell";
import { ProfileForm } from "@/components/app/ProfileForm";
import { useHealth } from "@/lib/health/store";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({
    meta: [
      { title: "Health profile — ArogyaSync" },
      {
        name: "description",
        content:
          "Your ArogyaSync health profile: picture, age, body metrics, blood group, conditions, medications and diet, used to read your values and personalise KayaSaiyam AI.",
      },
      { property: "og:title", content: "Health profile — ArogyaSync" },
      {
        property: "og:description",
        content: "Keep your body metrics, conditions and diet in one place.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ProfilePage,
});

function ProfilePage() {
  const { ready, failed } = useHealth();
  if (!ready) return <PageSkeleton />;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow="Your account"
        title="Health profile"
        lead="These details set the right reference ranges for your values and shape what KayaSaiyam AI suggests."
      />
      {failed ? (
        <p role="alert" className="surface p-6 text-sm text-zone-danger">
          Your profile could not be loaded. Check your connection and reload the page.
        </p>
      ) : (
        <ProfileForm />
      )}
    </div>
  );
}
