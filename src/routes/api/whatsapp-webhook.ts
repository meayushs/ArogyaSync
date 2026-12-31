import { createFileRoute } from "@tanstack/react-router";
import { handleWhatsAppWebhookPayload, verifyWhatsAppSignature } from "@/lib/whatsapp.server";

/**
 * Meta WhatsApp Cloud API two-way logging webhook:
 * - GET: `hub.mode` / `hub.verify_token` challenge verification (fails closed if unset).
 * - POST: Raw-body HMAC-SHA256 verification against `X-Hub-Signature-256` before processing.
 */
export const Route = createFileRoute("/api/whatsapp-webhook")({
  server: {
    handlers: {
      GET: ({ request }) => {
        const expected = process.env["WHATSAPP_VERIFY_TOKEN"];
        if (!expected) {
          return new Response("Webhook not configured", { status: 503 });
        }
        const url = new URL(request.url);
        const mode = url.searchParams.get("hub.mode");
        const token = url.searchParams.get("hub.verify_token");
        const challenge = url.searchParams.get("hub.challenge") ?? "";
        if (mode === "subscribe" && token === expected) {
          return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
        }
        return new Response("Forbidden", { status: 403 });
      },
      POST: async ({ request }) => {
        const appSecret = process.env["WHATSAPP_APP_SECRET"];
        if (!appSecret) {
          return new Response("Webhook secret not configured", { status: 503 });
        }
        const rawBody = await request.text();
        const sig = request.headers.get("x-hub-signature-256");
        const valid = await verifyWhatsAppSignature(rawBody, sig, appSecret);
        if (!valid) {
          return new Response("Invalid signature", { status: 401 });
        }
        try {
          const parsed = JSON.parse(rawBody) as Parameters<typeof handleWhatsAppWebhookPayload>[0];
          const out = await handleWhatsAppWebhookPayload(parsed);
          return Response.json({ ok: true, processed: out.processed, duplicates: out.duplicates });
        } catch {
          return new Response("Invalid payload", { status: 400 });
        }
      },
    },
  },
});
