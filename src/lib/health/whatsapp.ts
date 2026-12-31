/**
 * Pure WhatsApp two-way logging parser, E.164 normalization, and confirmation-loop helpers.
 * Strictly validates clinical ranges and rejects decimals for integer-only vitals (BP, HR, SpO2).
 */

export type WhatsAppParsedCommand =
  | { kind: "confirm" }
  | { kind: "cancel" }
  | { kind: "dose"; status: "taken" | "skipped" | "snoozed" }
  | {
      kind: "vitals";
      systolic?: number;
      diastolic?: number;
      glucose?: number;
      glucoseType?: "fasting" | "post";
      weightKg?: number;
      spo2?: number;
      heartRate?: number;
      summary: string;
    }
  | { kind: "unknown"; reason: string };

/** Normalizes a phone string into strict E.164 format (+countrycode + digits) or null. */
export function normalizeE164(raw: string): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[\s()-]/g, "");
  const withPlus = cleaned.startsWith("+") ? cleaned : `+${cleaned}`;
  return /^\+[1-9]\d{7,14}$/.test(withPlus) ? withPlus : null;
}

/** Converts lowercase hex string into a Uint8Array; returns null if malformed. */
export function hexToBytes(hex: string): Uint8Array | null {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return bytes;
}

const isIntIn = (n: number, min: number, max: number) =>
  Number.isInteger(n) && n >= min && n <= max;

/** Deterministically parses common patient WhatsApp replies into a validated draft command. */
export function parseWhatsAppCommand(raw: string): WhatsAppParsedCommand {
  const text = raw.trim();
  if (!text) return { kind: "unknown", reason: "Empty message." };
  const lower = text.toLowerCase();

  if (/^(yes|confirm|save|haan|haa|ok\s*save|yep)$/i.test(lower)) return { kind: "confirm" };
  if (/^(no|cancel|stop|nahi|nah|discard)$/i.test(lower)) return { kind: "cancel" };

  if (/^(taken|took|done|liya|le\s*liya)$/i.test(lower)) return { kind: "dose", status: "taken" };
  if (/^(skip|skipped|miss|missed)$/i.test(lower)) return { kind: "dose", status: "skipped" };
  if (/^(snooze|later|15m)$/i.test(lower)) return { kind: "dose", status: "snoozed" };

  // Blood pressure: e.g. "BP 130/85", "bp 130 by 85"
  const bpMatch = /^(?:bp|blood\s*pressure)\s*[:=-]?\s*(\d+(?:\.\d+)?)\s*(?:\/|by|\s)\s*(\d+(?:\.\d+)?)(?:\s*mmhg)?$/i.exec(text);
  if (bpMatch) {
    const sys = Number(bpMatch[1]);
    const dia = Number(bpMatch[2]);
    if (!Number.isInteger(sys) || !Number.isInteger(dia)) {
      return { kind: "unknown", reason: "Blood pressure values must be whole numbers (e.g. BP 130/85)." };
    }
    if (!isIntIn(sys, 60, 260) || !isIntIn(dia, 30, 160) || dia >= sys) {
      return { kind: "unknown", reason: "Blood pressure looks out of range. Try e.g. BP 120/80." };
    }
    return { kind: "vitals", systolic: sys, diastolic: dia, summary: `Blood Pressure ${sys}/${dia} mmHg` };
  }

  // Blood sugar: e.g. "Sugar 118", "glucose 150 pp", "fbs 102"
  const gluMatch = /^(?:(fbs|fasting|pp|ppbs|post)\s+)?(?:sugar|glucose|blood\s*sugar)?\s*[:=-]?\s*(\d{2,3}(?:\.\d+)?)(?:\s*mg\/?dl)?(?:\s+(fasting|pp|post|after\s*meal))?$/i.exec(text);
  if (gluMatch && (gluMatch[1] || /sugar|glucose|fbs|ppbs/i.test(text))) {
    const val = Number(gluMatch[2]);
    if (!Number.isFinite(val) || val < 20 || val > 600) {
      return { kind: "unknown", reason: "Glucose should be between 20 and 600 mg/dL." };
    }
    const tag = `${gluMatch[1] ?? ""} ${gluMatch[3] ?? ""}`.toLowerCase();
    const glucoseType: "fasting" | "post" = /pp|post|after/.test(tag) ? "post" : "fasting";
    return {
      kind: "vitals",
      glucose: val,
      glucoseType,
      summary: `${glucoseType === "post" ? "Post-meal" : "Fasting"} Glucose ${val} mg/dL`,
    };
  }

  // Weight: e.g. "Weight 74.5", "wt 74.5 kg"
  const wtMatch = /^(?:weight|wt)\s*[:=-]?\s*(\d{1,3}(?:\.\d{1,2})?)(?:\s*kg)?$/i.exec(text);
  if (wtMatch) {
    const kg = Number(wtMatch[1]);
    if (!Number.isFinite(kg) || kg < 2 || kg > 400) {
      return { kind: "unknown", reason: "Weight should be between 2 and 400 kg." };
    }
    return { kind: "vitals", weightKg: kg, summary: `Weight ${kg} kg` };
  }

  // SpO2: integer only
  const spo2Match = /^(?:spo2|oxygen|o2)\s*[:=-]?\s*(\d+(?:\.\d+)?)\s*%?$/i.exec(text);
  if (spo2Match) {
    const val = Number(spo2Match[1]);
    if (!Number.isInteger(val) || !isIntIn(val, 50, 100)) {
      return { kind: "unknown", reason: "SpO2 must be a whole number between 50 and 100." };
    }
    return { kind: "vitals", spo2: val, summary: `SpO2 ${val}%` };
  }

  // Heart rate: integer only
  const hrMatch = /^(?:hr|heart\s*rate|pulse)\s*[:=-]?\s*(\d+(?:\.\d+)?)(?:\s*bpm)?$/i.exec(text);
  if (hrMatch) {
    const val = Number(hrMatch[1]);
    if (!Number.isInteger(val) || !isIntIn(val, 30, 220)) {
      return { kind: "unknown", reason: "Heart rate must be a whole number between 30 and 220 bpm." };
    }
    return { kind: "vitals", heartRate: val, summary: `Heart Rate ${val} bpm` };
  }

  return {
    kind: "unknown",
    reason: 'Try "BP 130/85", "Sugar 118", "Weight 74.5", "SpO2 98", "HR 76", or "taken".',
  };
}

export function formatWhatsAppConfirmation(summary: string, profileLabel: string): string {
  return `Parsed for ${profileLabel}: ${summary}. Reply YES to save or NO to cancel.`;
}

export const PENDING_CONFIRM_TTL_MS = 15 * 60 * 1000;
export const OTP_TTL_MS = 10 * 60 * 1000;
