import { createFileRoute, redirect } from "@tanstack/react-router";

// Legacy Pill Reminders route redirected cleanly into unified Daily Care Tools.
export const Route = createFileRoute("/_authenticated/pills")({
  beforeLoad: () => {
    throw redirect({ to: "/daily-care", search: { tab: "reminders" }, replace: true });
  },
  component: () => null,
});
