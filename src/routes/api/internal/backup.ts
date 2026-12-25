import { encryptedBackup } from "@/lib/backup.server";
import { createFileRoute } from "@tanstack/react-router";
import { authorizeRole, matchesSecret, privateJson } from "@/lib/production.server";
export const Route = createFileRoute("/api/internal/backup")({ server: { handlers: { POST: async ({ request }) => {
  const cron = matchesSecret(request.headers.get("authorization"), process.env["CRON_SECRET"] ? `Bearer ${process.env["CRON_SECRET"]}` : undefined);
  if (!cron) { const auth = await authorizeRole(request, ["admin"]); if (!auth.ok) return privateJson({ error: "Access denied" }, auth.status); }
  const passphrase = request.headers.get("x-backup-passphrase") ?? "";
  if (passphrase.length < 16 || passphrase.length > 1024) return privateJson({ error: "Supply a private backup passphrase of 16–1024 characters. Keep it safe for recovery." }, 400);
  return encryptedBackup(passphrase);
} } } });
