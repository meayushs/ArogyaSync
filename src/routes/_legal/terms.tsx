import { createFileRoute } from "@tanstack/react-router";
import { TermsContent } from "@/components/app/LegalDocument";

// Public route /terms (outside /_authenticated) — accessible without signing in.
export const Route = createFileRoute("/_legal/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service & Medical Disclaimer — ArogyaSync" },
      {
        name: "description",
        content:
          "Terms governing use of ArogyaSync, acceptable use, intellectual property, liability, governing law in India, and medical/emergency disclaimer.",
      },
      { property: "og:title", content: "Terms of Service — ArogyaSync" },
      {
        property: "og:description",
        content: "Terms of Service and non-medical-device / emergency (112 / 108) disclaimer for ArogyaSync.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TermsContent,
});
