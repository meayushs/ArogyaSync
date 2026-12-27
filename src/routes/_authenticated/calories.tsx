import { createFileRoute, redirect } from "@tanstack/react-router";

// Legacy Calorie Counter route redirected cleanly into unified Daily Care Tools.
export const Route = createFileRoute("/_authenticated/calories")({
  beforeLoad: () => {
    throw redirect({ to: "/daily-care", search: { tab: "calories" }, replace: true });
  },
  component: () => null,
});
