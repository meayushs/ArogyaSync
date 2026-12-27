import { withDb } from "./mongo.server";

const COLLECTIONS = ["users", "checkups", "ai_consultations", "user_roles", "medications", "medication_logs", "calorie_logs"] as const;
export async function backupKey(passphrase: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 210000, hash: "SHA-256" }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
export async function encryptBackupChunk(key: CryptoKey, text: string, sequence: number) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = new TextEncoder().encode(`ArogyaSync-backup-v1:${sequence}`);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, key, new TextEncoder().encode(text));
  return { sequence, iv: Buffer.from(iv).toString("base64"), ciphertext: Buffer.from(ciphertext).toString("base64") };
}
/** Backpressure is request-local. At most one cursor page is held; no complete snapshot in server memory. */
export async function encryptedBackup(passphrase: string): Promise<Response> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await backupKey(passphrase, salt);
  let cancelled = false, wake: (() => void) | undefined;
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      void (async () => {
      let sequence = 0;
      const push = async (text: string) => {
        while (!cancelled && (controller.desiredSize ?? 0) <= 0) await new Promise<void>(resolve => { wake = resolve; });
        if (cancelled) throw new Error("Cancelled");
        controller.enqueue(encoder.encode(text));
      };
      try {
        await push(JSON.stringify({ app: "ArogyaSync", version: 1, encryption: "AES-256-GCM", kdf: "PBKDF2-SHA256", iterations: 210000, salt: Buffer.from(salt).toString("base64"), exportedAt: new Date().toISOString() }).slice(0, -1) + ',"chunks":[');
        await withDb(async db => {
          for (const collection of COLLECTIONS) {
            // Excludes OAuth tickets, encrypted provider credentials and idempotency responses.
            const cursor = db.collection(collection).find({}).sort({ _id: 1 }).batchSize(100);
            try {
              for await (const document of cursor) {
                const chunk = await encryptBackupChunk(key, JSON.stringify({ collection, document }), sequence);
                await push((sequence ? "," : "") + JSON.stringify(chunk)); sequence++;
              }
            } finally { await cursor.close(); }
          }
        });
        await push(`],"complete":true,"chunkCount":${sequence}}`);
        controller.close();
      } catch (error) { if (!cancelled) controller.error(new Error("Snapshot incomplete. Retry the export.")); }
      })();
    },
    pull() { wake?.(); wake = undefined; },
    cancel() { cancelled = true; wake?.(); wake = undefined; },
  }, { highWaterMark: 1 });
  return new Response(stream, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Content-Disposition": 'attachment; filename="ArogyaSync-encrypted-backup.json"' } });
}
