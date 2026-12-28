import { Outlet, createFileRoute, useRouterState } from "@tanstack/react-router";
import { LegalShell } from "@/components/app/LegalDocument";
import { parseLegalOrigin, type LegalDoc, type LegalOrigin } from "@/lib/legal";

// Shared pathless layout for /privacy and /terms — 100% public (zero auth guard).
// Keeps the background, header, Back link, and sliding pill switcher mounted across switches.
export const Route = createFileRoute("/_legal")({
  validateSearch: (search: Record<string, unknown>): { from?: LegalOrigin } => {
    const from = parseLegalOrigin(search["from"]);
    return from ? { from } : {};
  },
  component: LegalLayoutRoute,
});

function LegalLayoutRoute() {
  const { from } = Route.useSearch();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const doc: LegalDoc = pathname.endsWith("/terms") ? "terms" : "privacy";
  return (
    <LegalShell doc={doc} from={from}>
      <Outlet />
    </LegalShell>
  );
}
