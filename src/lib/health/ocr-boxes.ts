import { z } from "zod";

/**
 * Pure OCR provenance and normalized bounding-box utilities.
 * All coordinates are normalized [0, 1] ratios relative to the rendered page/image
 * so highlights align cleanly at any zoom level or viewport width.
 */

export const ocrBoundingBoxSchema = z
  .object({
    page: z.number().int().min(1).max(50),
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
    w: z.number().finite().min(0).max(1),
    h: z.number().finite().min(0).max(1),
    matchedText: z.string().max(240),
  })
  .strict();

export type OcrBoundingBox = z.infer<typeof ocrBoundingBoxSchema>;

export const ocrBoxesSchema = z.record(z.string().max(60), ocrBoundingBoxSchema);

export interface OcrLine {
  page: number;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** Normalizes pixel or PDF-viewport coordinates into clamped [0, 1] ratios. */
export function normalizeBox(
  raw: { page: number; x0: number; y0: number; x1: number; y1: number; matchedText: string },
  pageWidth: number,
  pageHeight: number,
): OcrBoundingBox | null {
  if (!Number.isFinite(pageWidth) || !Number.isFinite(pageHeight) || pageWidth <= 0 || pageHeight <= 0) {
    return null;
  }
  const left = Math.min(raw.x0, raw.x1);
  const right = Math.max(raw.x0, raw.x1);
  const top = Math.min(raw.y0, raw.y1);
  const bottom = Math.max(raw.y0, raw.y1);
  const x = clamp01(left / pageWidth);
  const y = clamp01(top / pageHeight);
  const xEnd = clamp01(right / pageWidth);
  const yEnd = clamp01(bottom / pageHeight);
  const w = xEnd - x;
  const h = yEnd - y;
  if (w <= 0.002 || h <= 0.002) return null;
  return {
    page: Math.max(1, Math.round(raw.page)),
    x: Number(x.toFixed(5)),
    y: Number(y.toFixed(5)),
    w: Number(w.toFixed(5)),
    h: Number(h.toFixed(5)),
    matchedText: raw.matchedText.trim().slice(0, 240),
  };
}

const ALIAS_TOKENS: Record<string, string[]> = {
  fasting_glucose: ["fasting", "fbs", "fpg", "glucose", "sugar"],
  pp_glucose: ["prandial", "ppbs", "pp2bs", "post", "glucose", "sugar"],
  hba1c: ["hba1c", "glycosylated", "glycated"],
  eag: ["eag", "estimated", "average", "glucose"],
  total_cholesterol: ["total", "cholesterol"],
  ldl: ["ldl", "cholesterol"],
  hdl: ["hdl", "cholesterol"],
  triglycerides: ["triglyceride", "triglycerides"],
  sgpt: ["sgpt", "alt"],
  sgot: ["sgot", "ast"],
  hemoglobin: ["hemoglobin", "haemoglobin", "hgb", "hb"],
  wbc: ["wbc", "tlc", "leucocyte", "leukocyte"],
  platelets: ["platelet", "platelets"],
  systolic: ["bp", "blood", "pressure", "systolic"],
  diastolic: ["bp", "blood", "pressure", "diastolic"],
  heartRate: ["pulse", "heart", "rate", "bpm"],
  vitamin_d: ["vitamin", "vit", "d", "25-oh"],
  vitamin_b12: ["vitamin", "vit", "b12", "cobalamin"],
  tsh: ["tsh", "thyroid"],
};

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, " ")
    .split(" ")
    .filter((t) => t.length >= 2);
}

/**
 * Matches parsed biomarker/vital rows to their exact OCR line bounding box.
 * Requires label keyword overlap PLUS numeric value presence so an unrelated bare number
 * elsewhere on the page (e.g. a reference range or page number) is never falsely highlighted.
 */
export function matchMetricBoxes(
  lines: readonly OcrLine[],
  targets: readonly { fieldKey: string; label: string; value: string }[],
): Record<string, OcrBoundingBox> {
  const out: Record<string, OcrBoundingBox> = {};
  if (!lines.length || !targets.length) return out;

  for (const target of targets) {
    const cleanVal = target.value.trim().replace(/,/g, "");
    if (!cleanVal) continue;
    const labelTokens = new Set([
      ...tokenize(target.label),
      ...(ALIAS_TOKENS[target.fieldKey] ?? []),
    ]);
    const escapedVal = cleanVal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const valueRe = new RegExp(`(?<![\\d.])${escapedVal}(?![\\d.])`);

    let best: OcrLine | null = null;
    let bestScore = 0;

    for (const line of lines) {
      const normalizedLine = line.text.replace(/(\d),(?=\d{2,3}(?!\d))/g, "$1");
      if (!valueRe.test(normalizedLine)) continue;

      const lineTokens = tokenize(line.text);
      let overlap = 0;
      for (const tok of labelTokens) {
        if (lineTokens.includes(tok) || line.text.toLowerCase().includes(tok)) overlap += 1;
      }
      // Require label relevance so a standalone matching number never highlights the wrong line.
      if (overlap === 0) continue;

      // Prefer higher label overlap; tie-break by tighter line length around the biomarker row.
      const score = overlap * 10 - Math.min(3, line.text.length / 120);
      if (score > bestScore) {
        bestScore = score;
        best = line;
      }
    }

    if (best) {
      out[target.fieldKey] = {
        page: best.page,
        x: clamp01(best.x),
        y: clamp01(best.y),
        w: clamp01(best.w),
        h: clamp01(best.h),
        matchedText: best.text.trim().slice(0, 240),
      };
    }
  }
  return out;
}

/** Graceful helper returning the highlight box for a field key, or null for legacy/manual entries. */
export function getProvenanceBox(
  boxes: Record<string, OcrBoundingBox> | undefined | null,
  fieldKey: string | undefined,
): OcrBoundingBox | null {
  if (!boxes || !fieldKey) return null;
  const hit = boxes[fieldKey];
  if (!hit) return null;
  const parsed = ocrBoundingBoxSchema.safeParse(hit);
  return parsed.success ? parsed.data : null;
}
