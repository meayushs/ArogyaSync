import { z } from "zod";

/** Pure schemas, token generators, and strict consent filters for Emergency QR & Caregiver Sync. */

export const emergencyConsentSchema = z
  .object({
    bloodGroup: z.boolean().default(true),
    allergies: z.boolean().default(true),
    medications: z.boolean().default(true),
    sosContact: z.boolean().default(true),
  })
  .strict();

export type EmergencyConsent = z.infer<typeof emergencyConsentSchema>;

export const DEFAULT_EMERGENCY_CONSENT: EmergencyConsent = {
  bloodGroup: true,
  allergies: true,
  medications: true,
  sosContact: true,
};

export const emergencyCardUpdateSchema = z
  .object({
    consent: emergencyConsentSchema,
    sosName: z.string().trim().max(80).default(""),
    sosRelation: z.string().trim().max(40).default(""),
    sosPhone: z
      .string()
      .trim()
      .max(24)
      .refine((v) => v === "" || /^[+\d][\d\s\-()]{5,22}$/.test(v), "Enter a valid phone number.")
      .default(""),
  })
  .strict();

export type EmergencyCardUpdate = z.infer<typeof emergencyCardUpdateSchema>;

export const emergencyTokenSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{24,128}$/, "Invalid emergency token.");

export interface PublicEmergencyMedication {
  name: string;
  dosage: string;
  mealTiming: string;
}

/** Public read-only Emergency Health Card payload — NEVER contains email, userId, labs, or unconsented fields. */
export interface PublicEmergencyCard {
  updatedAt: string;
  bloodGroup?: string | null;
  allergies?: string[];
  medications?: PublicEmergencyMedication[];
  sosContact?: { name: string; relation: string; phone: string } | null;
  sharedFields: {
    bloodGroup: boolean;
    allergies: boolean;
    medications: boolean;
    sosContact: boolean;
  };
}

export interface EmergencySourceData {
  updatedAt: string;
  bloodGroup: string | null;
  allergies: string[];
  medications: PublicEmergencyMedication[];
  sosName: string;
  sosRelation: string;
  sosPhone: string;
  consent: EmergencyConsent;
}

/** Strictly strips every unconsented field before leaving the server. */
export function buildPublicEmergencyView(source: EmergencySourceData): PublicEmergencyCard {
  const c = source.consent;
  const out: PublicEmergencyCard = {
    updatedAt: source.updatedAt,
    sharedFields: {
      bloodGroup: c.bloodGroup,
      allergies: c.allergies,
      medications: c.medications,
      sosContact: c.sosContact,
    },
  };
  if (c.bloodGroup) out.bloodGroup = source.bloodGroup;
  if (c.allergies) out.allergies = source.allergies;
  if (c.medications) out.medications = source.medications;
  if (c.sosContact) {
    out.sosContact =
      source.sosName || source.sosPhone
        ? { name: source.sosName, relation: source.sosRelation, phone: source.sosPhone }
        : null;
  }
  return out;
}

/** Cryptographically random URL-safe token (256 bits entropy). Works on Workers & browsers. */
export function generateSecureToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

const PAIR_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Cryptographically random 6-character caregiver invite code (no ambiguous 0/O/1/I). */
export function generatePairCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let code = "";
  for (const b of bytes) code += PAIR_ALPHABET[b % PAIR_ALPHABET.length] ?? "A";
  return code;
}

export const pairCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{6,10}$/, "Enter the 6-character invite code.");

/** Deterministic dedup ID so retries/races never produce duplicate caregiver alerts. */
export function caregiverAlertId(
  patientId: string,
  medicationId: string,
  date: string,
  time: string,
  alertType: "missed" | "skipped",
): string {
  return `${patientId}:${medicationId}:${date}:${time}:${alertType}`;
}

export const doctorSnapshotMetaSchema = z
  .object({
    medCount: z.number().int().min(0).max(500),
    doseTaken: z.number().int().min(0).max(5000),
    doseTotal: z.number().int().min(0).max(5000),
    mealDays: z.number().int().min(0).max(31),
    avgCalories: z.number().min(0).max(20000),
    allergyCount: z.number().int().min(0).max(100),
    generatedAt: z.string().datetime(),
  })
  .strict();

export type DoctorSnapshotMeta = z.infer<typeof doctorSnapshotMetaSchema>;

export const createDoctorSnapshotSchema = z
  .object({
    periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    digest: z.string().regex(/^[0-9a-f]{64}$/),
    summaryMeta: doctorSnapshotMetaSchema,
  })
  .strict();

/** Computes a SHA-256 hex digest using Web Crypto (safe on browser & Cloudflare Workers). */
export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Safe URL builder pointing to the read-only Emergency Health Card. */
export function emergencyCardUrl(origin: string, token: string): string {
  const cleanOrigin = origin.replace(/\/$/, "");
  return `${cleanOrigin}/e/${encodeURIComponent(token)}`;
}

/** Safe URL builder pointing to the Doctor PDF Snapshot verification page. */
export function snapshotVerifyUrl(origin: string, token: string): string {
  const cleanOrigin = origin.replace(/\/$/, "");
  return `${cleanOrigin}/e/s/${encodeURIComponent(token)}`;
}
