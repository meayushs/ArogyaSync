import { DbError, withPg, type PgClient } from "./db.server";
import { resolveAccessibleProfileId } from "./family.server";
import { attempt } from "./records.server";

const BUCKET = "lab-reports";
const SIGNED_URL_TTL_SECONDS = 300;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function extForMime(mime: string): string {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  if (mime === "application/pdf") return "pdf";
  return "jpg";
}

function decodeBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function extractFolderId(storagePath: string): string | null {
  const first = storagePath.split("/")[0] ?? "";
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(first)
    ? first
    : null;
}

/**
 * Uploads a report file into the PRIVATE Supabase Storage bucket (`lab-reports`).
 * Object path is `{profileOrUserId}/{reportId}.{ext}` so RLS gates every read/signed URL.
 */
export const uploadPrivateReport = (
  db: PgClient,
  userId: string,
  input: { reportId: string; mimeType: string; dataBase64: string; profileId?: string | undefined },
) =>
  attempt<{ storagePath: string }>(() =>
    withPg(async () => {
      if (!ALLOWED_MIME.has(input.mimeType)) {
        return { ok: false as const, reason: "unavailable" as const };
      }
      const profileId = await resolveAccessibleProfileId(db, userId, input.profileId).catch(() => null);
      const folder = profileId ?? userId;
      const bytes = decodeBase64(input.dataBase64);
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_UPLOAD_BYTES) {
        return { ok: false as const, reason: "unavailable" as const };
      }
      const storagePath = `${folder}/${input.reportId.toLowerCase()}.${extForMime(input.mimeType)}`;
      const { error } = await db.storage.from(BUCKET).upload(storagePath, bytes, {
        contentType: input.mimeType,
        upsert: true,
      });
      if (error) throw new DbError("unavailable");
      return { ok: true as const, storagePath };
    }),
  );

/**
 * Mints a short-lived signed URL (5 min TTL) for a private lab report after verifying profile access.
 * Never returns a public world-readable Storage URL.
 */
export const createPrivateReportSignedUrl = (
  db: PgClient,
  userId: string,
  storagePath: string,
) =>
  attempt<{ signedUrl: string; expiresInSeconds: number }>(() =>
    withPg(async () => {
      if (!storagePath || storagePath.includes("..") || storagePath.startsWith("/")) {
        return { ok: false as const, reason: "not_found" as const };
      }
      const folder = extractFolderId(storagePath);
      if (!folder) return { ok: false as const, reason: "not_found" as const };
      // Verify access via RLS-scoped profile resolution (or self userId pre-migration 004).
      if (folder !== userId) {
        const verified = await resolveAccessibleProfileId(db, userId, folder);
        if (!verified) return { ok: false as const, reason: "not_found" as const };
      }
      const { data, error } = await db.storage
        .from(BUCKET)
        .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);
      if (error || !data?.signedUrl) throw new DbError("unavailable");
      return { ok: true as const, signedUrl: data.signedUrl, expiresInSeconds: SIGNED_URL_TTL_SECONDS };
    }),
  );
