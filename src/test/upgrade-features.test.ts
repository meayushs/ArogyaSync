import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DATA_RESIDENCY_BADGE_LABEL,
  GROQ_DISCLOSURE,
  REVIEWER_COMPACT_TEXT,
  REVIEWER_FOOTER_SHORT,
} from "@/lib/clinical-attribution";
import {
  isProfileAccessAllowed,
  managingBannerLabel,
  resolveActiveProfile,
  scopedProfileKey,
} from "@/lib/health/family";
import { getProvenanceBox, matchMetricBoxes, normalizeBox } from "@/lib/health/ocr-boxes";
import {
  buildAttentionItems,
  buildSnapshot,
  computeHealthScore,
  computeScoreBreakdown,
  panelSummaries,
} from "@/lib/health/snapshot";
import {
  MARKER_DISCLAIMER,
  clusterTimelineMarkers,
  computeBeforeAfterStats,
} from "@/lib/health/timeline-markers";
import { chunkSpeechText, reportLanguagePrompt, selectBestVoice } from "@/lib/health/tts";
import type { Entry } from "@/lib/health/types";
import {
  formatWhatsAppConfirmation,
  normalizeE164,
  parseWhatsAppCommand,
} from "@/lib/health/whatsapp";
import { handleWhatsAppWebhookPayload, verifyWhatsAppSignature } from "@/lib/whatsapp.server";

describe("Judge-readiness clinical attribution & Groq transparency", () => {
  it("never claims clinical certification or homeopathic validation", () => {
    for (const copy of [REVIEWER_COMPACT_TEXT, REVIEWER_FOOTER_SHORT]) {
      expect(copy.toLowerCase()).not.toContain("certified");
      expect(copy.toLowerCase()).not.toContain("clinically validated");
      expect(copy.toLowerCase()).not.toContain("clinical validation");
      expect(copy).toContain("Health literacy & UX reviewed");
      expect(copy).toContain("WHO, AHA, and ICMR-NIN");
      expect(copy).toContain("does not diagnose");
    }
    expect(DATA_RESIDENCY_BADGE_LABEL).toBe("Stored in Mumbai (ap-south-1)");
    expect(GROQ_DISCLOSURE.aiSummary).toContain("Groq");
    expect(GROQ_DISCLOSURE.neverSent.toLowerCase()).toContain("password");
  });
});

describe("OCR bounding-box normalization & biomarker line matching", () => {
  it("normalizes coordinates to clamped [0, 1] ratios and rejects degenerate boxes", () => {
    const box = normalizeBox(
      { page: 1, x0: 100, y0: 200, x1: 900, y1: 240, matchedText: "HbA1c 6.4 %" },
      1000,
      1000,
    );
    expect(box).toEqual({
      page: 1,
      x: 0.1,
      y: 0.2,
      w: 0.8,
      h: 0.04,
      matchedText: "HbA1c 6.4 %",
    });
    expect(normalizeBox({ page: 1, x0: 0, y0: 0, x1: 10, y1: 10, matchedText: "bad" }, 0, 100)).toBeNull();
    expect(normalizeBox({ page: 1, x0: 5, y0: 5, x1: 5, y1: 10, matchedText: "flat" }, 100, 100)).toBeNull();
  });

  it("matches biomarker label + value proximity and never highlights an unrelated bare number", () => {
    const lines = [
      { page: 1, text: "Page 6.4 reference note", x: 0.05, y: 0.02, w: 0.4, h: 0.03 },
      { page: 1, text: "Glycosylated Haemoglobin (HbA1c)   6.4   %", x: 0.08, y: 0.42, w: 0.82, h: 0.03 },
      { page: 1, text: "Fasting Blood Sugar (FBS)   118   mg/dL", x: 0.08, y: 0.36, w: 0.82, h: 0.03 },
    ];
    const boxes = matchMetricBoxes(lines, [
      { fieldKey: "hba1c", label: "HbA1c", value: "6.4" },
      { fieldKey: "fasting_glucose", label: "Fasting blood sugar", value: "118" },
      { fieldKey: "ldl", label: "LDL cholesterol", value: "6.4" },
    ]);
    expect(boxes["hba1c"]?.y).toBe(0.42);
    expect(boxes["fasting_glucose"]?.y).toBe(0.36);
    // Bare "6.4" without LDL label MUST NOT highlight the HbA1c line or page note.
    expect(boxes["ldl"]).toBeUndefined();
    // Graceful null fallback for legacy/manual entries.
    expect(getProvenanceBox(undefined, "hba1c")).toBeNull();
    expect(getProvenanceBox(boxes, "missing")).toBeNull();
  });
});

describe("WhatsApp webhook HMAC verification, parser & confirm-before-save flow", () => {
  it("verifies X-Hub-Signature-256 strictly with Web Crypto HMAC-SHA256 and fails closed", async () => {
    const secret = "test_meta_app_secret_123";
    const body = JSON.stringify({ entry: [] });
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      enc.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const mac = await crypto.subtle.sign("HMAC", key, enc.encode(body));
    const sig =
      "sha256=" + [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");

    expect(await verifyWhatsAppSignature(body, sig, secret)).toBe(true);
    expect(await verifyWhatsAppSignature(body + " ", sig, secret)).toBe(false);
    expect(await verifyWhatsAppSignature(body, "sha256=deadbeef", secret)).toBe(false);
    expect(await verifyWhatsAppSignature(body, null, secret)).toBe(false);
    expect(await verifyWhatsAppSignature(body, sig, undefined)).toBe(false);
  });

  it("parses valid commands, rejects decimal integer vitals, and normalizes E.164", () => {
    expect(normalizeE164("+91 98765-43210")).toBe("+919876543210");
    expect(normalizeE164("1234")).toBeNull();
    expect(parseWhatsAppCommand("BP 130/85")).toMatchObject({ kind: "vitals", systolic: 130, diastolic: 85 });
    expect(parseWhatsAppCommand("BP 130.5/85").kind).toBe("unknown");
    expect(parseWhatsAppCommand("Sugar 118")).toMatchObject({ kind: "vitals", glucose: 118, glucoseType: "fasting" });
    expect(parseWhatsAppCommand("Weight 74.5")).toMatchObject({ kind: "vitals", weightKg: 74.5 });
    expect(parseWhatsAppCommand("SpO2 98")).toMatchObject({ kind: "vitals", spo2: 98 });
    expect(parseWhatsAppCommand("SpO2 98.5").kind).toBe("unknown");
    expect(parseWhatsAppCommand("HR 76")).toMatchObject({ kind: "vitals", heartRate: 76 });
    expect(parseWhatsAppCommand("taken")).toEqual({ kind: "dose", status: "taken" });
    expect(parseWhatsAppCommand("YES")).toEqual({ kind: "confirm" });
    expect(parseWhatsAppCommand("NO")).toEqual({ kind: "cancel" });
    expect(formatWhatsAppConfirmation("Blood Pressure 130/85 mmHg", "Self")).toContain("Reply YES to save");
  });

  it("enforces wamid idempotency and confirm-before-save state machine", async () => {
    const processed = new Set<string>();
    const pending: Array<Record<string, unknown>> = [];
    const checkups: Array<Record<string, unknown>> = [];
    const sentReplies: Array<{ to: string; body: string }> = [];

    const mockDb = {
      from: (table: string) => {
        if (table === "whatsapp_processed_messages") {
          return {
            insert: async (row: { wamid: string }) => {
              if (processed.has(row.wamid)) return { error: { code: "23505" } };
              processed.add(row.wamid);
              return { error: null };
            },
          };
        }
        if (table === "whatsapp_links") {
          return {
            select: () => ({
              eq: () => ({
                not: () => ({
                  is: () => ({
                    maybeSingle: async () => ({ data: { user_id: "u1", profile_id: "p1" } }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "health_profiles") {
          return {
            select: () => ({
              eq: () => ({
                is: () => ({
                  maybeSingle: async () => ({ data: { full_name: "Mom", relationship: "mother" } }),
                }),
              }),
            }),
          };
        }
        if (table === "whatsapp_pending_confirmations") {
          return {
            insert: async (row: Record<string, unknown>) => {
              pending.push({ id: `pend-${pending.length + 1}`, ...row });
              return { error: null };
            },
            select: () => ({
              eq: (_c: string, phone: string) => ({
                eq: (_c2: string, status: string) => ({
                  order: () => ({
                    limit: () => ({
                      maybeSingle: async () => {
                        const hit = [...pending]
                          .reverse()
                          .find((p) => p["phone_e164"] === phone && p["status"] === status);
                        return { data: hit ?? null };
                      },
                    }),
                  }),
                }),
              }),
            }),
            update: (patch: Record<string, unknown>) => ({
              eq: (_c: string, idOrPhone: string) => ({
                eq: (_c2: string, st: string) => ({
                  select: () => ({
                    maybeSingle: async () => {
                      const hit = pending.find((p) => p["id"] === idOrPhone && p["status"] === st);
                      if (!hit) return { data: null };
                      Object.assign(hit, patch);
                      return { data: { id: hit["id"] } };
                    },
                  }),
                  then: undefined,
                }),
              }),
            }),
          };
        }
        if (table === "checkups") {
          return {
            insert: async (row: Record<string, unknown>) => {
              checkups.push(row);
              return { error: null };
            },
          };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    };

    const mkMsg = (id: string, body: string) => ({
      entry: [
        {
          changes: [
            { value: { messages: [{ id, from: "919876543210", type: "text", text: { body } }] } },
          ],
        },
      ],
    });
    const sendReply = async (to: string, body: string) => {
      sentReplies.push({ to, body });
      return true;
    };

    // 1. First message creates pending draft — ZERO checkups saved yet!
    const r1 = await handleWhatsAppWebhookPayload(mkMsg("wamid-1", "BP 130/85"), new Date("2026-12-30T10:00:00Z"), { db: mockDb as never, sendReply });
    expect(r1.processed).toBe(1);
    expect(checkups).toHaveLength(0);
    expect(sentReplies[0]?.body).toContain("Parsed for Mom: Blood Pressure 130/85 mmHg");

    // 2. Duplicate retry ignored by wamid idempotency.
    const dup = await handleWhatsAppWebhookPayload(mkMsg("wamid-1", "BP 130/85"), new Date("2026-12-30T10:00:05Z"), { db: mockDb as never, sendReply });
    expect(dup.duplicates).toBe(1);
    expect(checkups).toHaveLength(0);

    // 3. Explicit YES saves exactly 1 checkup on the verified profile_id.
    const r2 = await handleWhatsAppWebhookPayload(mkMsg("wamid-2", "YES"), new Date("2026-12-30T10:01:00Z"), { db: mockDb as never, sendReply });
    expect(r2.processed).toBe(1);
    expect(checkups).toHaveLength(1);
    expect(checkups[0]?.["profile_id"]).toBe("p1");
    expect(sentReplies.at(-1)?.body).toContain("Saved for Mom");
  });
});

describe("Trend chart medicine/habit markers & Before/After math", () => {
  it("computes exact Before vs After averages, clusters nearby events, and avoids NaN when n=0", () => {
    const t0 = Date.parse("2026-12-10T12:00:00Z");
    const readings = [
      { t: t0 - 3 * 86_400_000, value: 140 },
      { t: t0 - 1 * 86_400_000, value: 136 },
      { t: t0 + 1 * 86_400_000, value: 128 },
      { t: t0 + 3 * 86_400_000, value: 124 },
    ];
    const cmp = computeBeforeAfterStats(readings, t0);
    expect(cmp.before?.mean).toBe(138);
    expect(cmp.before?.count).toBe(2);
    expect(cmp.after?.mean).toBe(126);
    expect(cmp.after?.count).toBe(2);
    expect(cmp.delta).toBe(-12);

    // Zero readings on one side -> null, never NaN or 0.
    const oneSided = computeBeforeAfterStats(readings, t0 - 10 * 86_400_000);
    expect(oneSided.before).toBeNull();
    expect(oneSided.delta).toBeNull();
    expect(oneSided.after?.count).toBe(4);

    // Nearby events collapse cleanly into 1 cluster to prevent colliding vertical labels.
    const clusters = clusterTimelineMarkers(
      [
        { id: "1", kind: "medication_start", label: "Started Metformin", detail: "", eventDate: "2026-12-10" },
        { id: "2", kind: "habit", label: "Evening walk", detail: "", eventDate: "2026-12-10" },
        { id: "3", kind: "habit", label: "Reduced salt", detail: "", eventDate: "2026-12-25" },
      ],
      Date.parse("2026-12-01T00:00:00Z"),
      Date.parse("2026-12-31T00:00:00Z"),
    );
    expect(clusters).toHaveLength(2);
    expect(clusters[0]?.events).toHaveLength(2);
    expect(MARKER_DISCLAIMER).toContain("not proof of cause");
  });
});

describe("Family profiles scoping, consent checks & migration 004 RLS audit", () => {
  it("scopes query keys, enforces revocation, and renders non-Self banner copy", () => {
    const k1 = scopedProfileKey("health-entries", "u1", "self-id");
    const k2 = scopedProfileKey("health-entries", "u1", "mom-id");
    expect(k1).not.toEqual(k2);

    expect(
      isProfileAccessAllowed({ actorUserId: "u1", ownerUserId: "u1", revokedAt: null, membershipActive: false }),
    ).toBe(true);
    expect(
      isProfileAccessAllowed({ actorUserId: "u1", ownerUserId: "u1", revokedAt: "2026-12-30T00:00:00Z", membershipActive: true }),
    ).toBe(false);
    expect(
      isProfileAccessAllowed({ actorUserId: "u2", ownerUserId: "u1", revokedAt: null, membershipActive: true }),
    ).toBe(true);
    expect(
      isProfileAccessAllowed({ actorUserId: "u2", ownerUserId: "u1", revokedAt: null, membershipActive: false }),
    ).toBe(false);

    const profiles = [
      { id: "p-self", name: "Ayush", relationship: "self" as const, isDefault: true, revokedAt: null },
      { id: "p-mom", name: "Sunita", relationship: "mother" as const, isDefault: false, revokedAt: null },
    ];
    expect(resolveActiveProfile(profiles, "p-mom")?.id).toBe("p-mom");
    expect(resolveActiveProfile(profiles, "revoked-id")?.id).toBe("p-self");
    expect(managingBannerLabel(profiles[0]!)).toBeNull();
    expect(managingBannerLabel(profiles[1]!)).toBe("Managing: Sunita (Mother)");
  });

  it("verifies additive migration 004 enforces private RLS, non-public report bucket & server-only WhatsApp tables", () => {
    const sql = readFileSync(
      resolve(process.cwd(), "supabase/migrations/004_family_provenance_whatsapp.sql"),
      "utf8",
    );
    expect(sql).toContain("CREATE OR REPLACE FUNCTION private.can_access_profile");
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toContain("SET search_path = ''");
    expect(sql).toContain("private.can_access_profile(profile_id)");
    expect(sql).toContain("emergency_cards_profile_unique_idx");
    expect(sql).toContain("'lab-reports'");
    expect(sql).toContain("false,");
    expect(sql).toContain("REVOKE ALL ON public.whatsapp_links FROM anon, authenticated;");
    expect(sql).toContain("REVOKE ALL ON public.whatsapp_processed_messages FROM anon, authenticated;");
    expect(sql).toContain("REVOKE ALL ON public.whatsapp_pending_confirmations FROM anon, authenticated;");
  });
});

describe("Hindi / Marathi explanations & Web Speech TTS chunking", () => {
  it("chunks Devanagari text safely on sentence boundaries and detects missing native voices", () => {
    const longHindi =
      "आपका HbA1c 6.4% है जो बॉर्डरलाइन श्रेणी में आता है। रोज़ाना हल्की सैर और कम शक्कर वाला घर का खाना मदद कर सकता है। यह जानकारी डॉक्टर से सलाह के लिए है और कोई निदान नहीं है।";
    const chunks = chunkSpeechText(longHindi, 90);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.length <= 90)).toBe(true);

    const englishOnlyVoices = [{ lang: "en-US" }, { lang: "en-IN" }];
    expect(selectBestVoice(englishOnlyVoices, "hi")).toEqual({ voice: null, matched: false });
    expect(selectBestVoice(englishOnlyVoices, "mr")).toEqual({ voice: null, matched: false });
    expect(selectBestVoice(englishOnlyVoices, "en")).toMatchObject({ matched: true, voice: { lang: "en-IN" } });

    const withHindi = [...englishOnlyVoices, { lang: "hi-IN" }, { lang: "mr-IN" }];
    expect(selectBestVoice(withHindi, "hi")).toMatchObject({ matched: true, voice: { lang: "hi-IN" } });
    expect(selectBestVoice(withHindi, "mr")).toMatchObject({ matched: true, voice: { lang: "mr-IN" } });

    expect(reportLanguagePrompt("hi")).toContain("Devanagari");
    expect(reportLanguagePrompt("mr")).toContain("Marathi");
  });
});

describe("Overview attention-first deltas & Score Breakdown parity", () => {
  it("computes real prior deltas (never fabricated) and matches canonical Health Score exactly", () => {
    const entries: Entry[] = [
      {
        id: "lab-new",
        kind: "lab",
        at: "2026-12-20T09:00:00.000Z",
        title: "Dec Report",
        source: "Lab",
        metrics: [
          { key: "hba1c", value: 6.4 },
          { key: "hemoglobin", value: 14.5 },
        ],
        ocrBoxes: {
          hba1c: { page: 1, x: 0.1, y: 0.4, w: 0.7, h: 0.03, matchedText: "HbA1c 6.4 %" },
        },
      },
      {
        id: "lab-old",
        kind: "lab",
        at: "2026-11-12T09:00:00.000Z",
        title: "Nov Report",
        source: "Lab",
        metrics: [{ key: "hba1c", value: 6.0 }],
      },
      {
        id: "v-1",
        kind: "vitals",
        at: "2026-12-20T08:00:00.000Z",
        systolic: 132,
        diastolic: 84,
      },
    ];
    const snap = buildSnapshot(entries, Date.parse("2026-12-21T00:00:00Z"), "male");
    const panels = panelSummaries(snap, "male");
    const health = computeHealthScore(panels, snap, entries);
    const breakdown = computeScoreBreakdown(panels, snap, entries);
    const attention = buildAttentionItems(entries, panels);

    expect(breakdown.score).toBe(health.score);
    expect(breakdown.inRange + breakdown.borderline + breakdown.danger).toBe(breakdown.total);

    const hba1c = attention.find((a) => a.id === "hba1c");
    expect(hba1c?.deltaText).toContain("+0.4 % since");
    expect(hba1c?.hasProvenance).toBe(true);

    const bp = attention.find((a) => a.id === "bp");
    expect(bp?.deltaText).toBe("First recorded reading");
  });
});
