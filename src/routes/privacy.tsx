import { createFileRoute } from "@tanstack/react-router";
import { LegalDocument } from "@/components/app/LegalDocument";

// Public route (outside /_authenticated) so visitors and Google OAuth reviewers can read it without signing in.
export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy & Health Consent Notice — ArogyaSync" },
      {
        name: "description",
        content:
          "How ArogyaSync collects, secures, retains, and honours your rights over personal and health information under India's DPDP Act, 2023.",
      },
      { property: "og:title", content: "Privacy Policy — ArogyaSync" },
      {
        property: "og:description",
        content: "Privacy Policy, Health Information Consent Notice, Cookie Policy, and Data Rights under Indian law.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <LegalDocument doc="privacy" />,
});
