import type { Medication } from "./medications";
import { CALORIE_DISCLAIMER, GAP_STATUS_LABEL, type NutrientGap, type Nutrients } from "./calories";
import type { Entry, Profile } from "./types";
import { isDoc, isVitals, sortDesc, withinDays } from "./snapshot";
import { METRICS, ZONE_LABEL, bpZone, glucoseZone } from "./zones";
import type { Zone } from "./types";
import { format } from "date-fns";

// Print colours mirror the screen tokens; jsPDF needs RGB.
const INK: [number, number, number] = [28, 27, 24];
const STONE: [number, number, number] = [104, 101, 94];
const LINE: [number, number, number] = [229, 226, 220];
const GREEN: [number, number, number] = [30, 77, 59];
const ZONE_RGB: Record<Zone, [number, number, number]> = {
  normal: [42, 111, 78],
  borderline: [180, 105, 14],
  danger: [184, 59, 42],
};

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function buildDoctorPdf(
  entries: Entry[],
  profile: Profile,
  onProgress: (pct: number) => void,
  care?: { medications: Medication[]; taken: number; total: number },
  nutrition?: { loggedDays: number; average: Nutrients; gaps: NutrientGap[] },
): Promise<Blob> {
  onProgress(6);
  const { jsPDF } = await import("jspdf");
  onProgress(22);
  await pause(120);

  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210;
  const M = 16;
  let y = 20;
  const now = new Date();
  const recent = sortDesc(withinDays(entries, 30, now.getTime()));
  const vitals = recent.filter(isVitals);
  const labs = recent.filter(isDoc);

  const footer = () => {
    const pages = doc.getNumberOfPages();
    for (let p = 1; p <= pages; p++) {
      doc.setPage(p);
      doc.setDrawColor(...LINE).setLineWidth(0.2).line(M, 284, W - M, 284);
      doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(...STONE);
      doc.text("ArogyaSync by ByteForce. Blood pressure < 120/80 normal, 120-139/80-89 borderline, >= 140/90 high (WHO/AHA). Not a diagnosis.", M, 289);
      doc.text(`Page ${p} of ${pages}`, W - M, 289, { align: "right" });
    }
  };
  const ensure = (space: number) => {
    if (y + space > 276) {
      doc.addPage();
      y = 20;
    }
  };
  const heading = (text: string) => {
    ensure(16);
    doc.setFont("times", "normal").setFontSize(15).setTextColor(...INK).text(text, M, y);
    y += 3;
    doc.setDrawColor(...LINE).setLineWidth(0.2).line(M, y, W - M, y);
    y += 6;
  };

  // Header
  doc.setFont("courier", "normal").setFontSize(8).setTextColor(...GREEN).text("AROGYASYNC  /  DOCTOR VISIT SUMMARY", M, y);
  y += 9;
  doc.setFont("times", "normal").setFontSize(24).setTextColor(...INK).text("30-day full-body summary", M, y);
  y += 8;
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(...STONE);
  doc.text([profile.name, profile.age ? `${profile.age} years` : null, profile.sex === "female" ? "Female" : profile.sex === "male" ? "Male" : null].filter(Boolean).join(", "), M, y);
  y += 5;
  const from = new Date(now.getTime() - 30 * 86_400_000);
  doc.setFont("courier", "normal").setFontSize(9);
  doc.text(`Period ${format(from, "dd MMM yyyy")} to ${format(now, "dd MMM yyyy")}   Generated ${format(now, "dd MMM yyyy, HH:mm")}`, M, y);
  y += 10;
  onProgress(40);
  await pause(120);

  // Summary
  heading("Summary");
  const sys = vitals.flatMap((v) => (v.systolic !== undefined ? [v.systolic] : []));
  const dia = vitals.flatMap((v) => (v.diastolic !== undefined ? [v.diastolic] : []));
  const fasting = vitals.flatMap((v) => (v.glucose !== undefined && v.glucoseType === "fasting" ? [v.glucose] : []));
  const post = vitals.flatMap((v) => (v.glucose !== undefined && v.glucoseType === "post" ? [v.glucose] : []));
  const hr = vitals.flatMap((v) => (v.heartRate !== undefined ? [v.heartRate] : []));
  const mean = (a: number[]) => (a.length ? Math.round(a.reduce((x, z) => x + z, 0) / a.length) : null);
  const range = (a: number[]) => (a.length ? `${Math.min(...a)}-${Math.max(...a)}` : "-");
  const bpReadings = vitals.filter((v) => v.systolic !== undefined);
  const count = (z: Zone) => bpReadings.filter((v) => bpZone(v.systolic!, v.diastolic) === z).length;

  const cells: [string, string, string][] = [
    ["Average BP", sys.length ? `${mean(sys)}/${mean(dia) ?? "-"}` : "-", `mmHg, range ${range(sys)} systolic`],
    ["Fasting glucose", fasting.length ? String(mean(fasting)) : "-", `mg/dL avg, range ${range(fasting)}`],
    ["Post-meal glucose", post.length ? String(mean(post)) : "-", `mg/dL avg, range ${range(post)}`],
    ["Heart rate", hr.length ? String(mean(hr)) : "-", `bpm avg, range ${range(hr)}`],
  ];
  const cw = (W - 2 * M) / 4;
  cells.forEach(([label, value, sub], i) => {
    const x = M + i * cw;
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...STONE).text(label.toUpperCase(), x, y);
    doc.setFont("courier", "bold").setFontSize(16).setTextColor(...INK).text(value, x, y + 8);
    doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(...STONE).text(sub, x, y + 13);
  });
  y += 21;
  doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(...INK);
  doc.text(`Systolic readings: ${sys.length} in total.`, M, y);
  let x = M + 50;
  (["normal", "borderline", "danger"] as const).forEach((z) => {
    doc.setFillColor(...ZONE_RGB[z]).circle(x, y - 1.2, 1.2, "F");
    doc.setTextColor(...ZONE_RGB[z]).text(`${ZONE_LABEL[z]} ${count(z)}`, x + 3, y);
    x += 38;
  });
  y += 11;
  onProgress(58);
  await pause(120);

  // Readings table
  heading("Readings");
  const cols = [M, M + 27, M + 44, M + 66, M + 92, M + 108, M + 124];
  const head = ["DATE", "TIME", "BP mmHg", "BAND", "GLUCOSE", "TYPE", "HR / NOTE"];
  const tableHead = () => {
    doc.setFont("helvetica", "bold").setFontSize(7).setTextColor(...STONE);
    head.forEach((h, i) => doc.text(h, cols[i] ?? M, y));
    y += 2;
    doc.setDrawColor(...LINE).line(M, y, W - M, y);
    y += 4.5;
  };
  tableHead();
  for (const v of vitals) {
    if (y > 272) {
      doc.addPage();
      y = 20;
      tableHead();
    }
    const d = new Date(v.at);
    doc.setFont("courier", "normal").setFontSize(8.5).setTextColor(...INK);
    doc.text(format(d, "dd MMM"), cols[0] ?? M, y);
    doc.text(format(d, "HH:mm"), cols[1] ?? M, y);
    if (v.systolic !== undefined) {
      const z = bpZone(v.systolic, v.diastolic);
      doc.text(`${v.systolic}/${v.diastolic ?? "-"}`, cols[2] ?? M, y);
      doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...ZONE_RGB[z]).text(ZONE_LABEL[z], cols[3] ?? M, y);
    }
    if (v.glucose !== undefined) {
      const type = v.glucoseType ?? "fasting";
      doc.setFont("courier", "normal").setFontSize(8.5).setTextColor(...ZONE_RGB[glucoseZone(v.glucose, type)]).text(String(v.glucose), cols[4] ?? M, y);
      doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...STONE).text(type === "post" ? "Post" : "Fasting", cols[5] ?? M, y);
    }
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...STONE);
    const tail = `${v.heartRate !== undefined ? `${v.heartRate} bpm` : ""}${v.note ? `  ${v.note}` : ""}`;
    doc.text(doc.splitTextToSize(tail, W - M - (cols[6] ?? M))[0] ?? "", cols[6] ?? M, y);
    y += 5.2;
  }
  y += 6;
  onProgress(80);
  await pause(120);

  // Labs
  heading("Lab reports and prescriptions");
  if (!labs.length) {
    doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(...STONE).text("No lab reports recorded in this period.", M, y);
    y += 8;
  }
  for (const lab of labs) {
    ensure(14 + lab.metrics.length * 5.2);
    doc.setFont("helvetica", "bold").setFontSize(9.5).setTextColor(...INK).text(lab.title, M, y);
    doc.setFont("courier", "normal").setFontSize(8.5).setTextColor(...STONE).text(`${format(new Date(lab.at), "dd MMM yyyy")}  ${lab.source}`, W - M, y, { align: "right" });
    y += 5.5;
    if (lab.systolic !== undefined) {
      const z = bpZone(lab.systolic, lab.diastolic);
      doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...INK).text("Blood pressure", M + 2, y);
      doc.setFont("courier", "normal").text(`${lab.systolic}/${lab.diastolic ?? "-"} mmHg`, M + 62, y);
      doc.setFont("helvetica", "normal").setTextColor(...ZONE_RGB[z]).text(ZONE_LABEL[z], M + 136, y);
      y += 5.2;
    }
    for (const m of lab.metrics) {
      const ref = METRICS[m.key];
      const z = ref.zone(m.value, profile.sex);
      doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...INK).text(ref.label, M + 2, y);
      doc.setFont("courier", "normal").text(`${m.value} ${ref.unit}`.replace("²", "2"), M + 62, y);
      doc.setFont("helvetica", "normal").setTextColor(...STONE).text(`ref. ${ref.targetFor(profile.sex)}`.replace(/–/g, "-"), M + 96, y);
      doc.setTextColor(...ZONE_RGB[z]).text(ZONE_LABEL[z], M + 136, y);
      y += 5.2;
    }
    y += 5;
  }

  if (care) {
    heading("Current medicines and adherence");
    doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...INK);
    doc.text(`Last 7 days: ${care.taken} of ${care.total} scheduled doses taken. Patient-entered, not prescribing advice.`, M, y); y += 7;
    for (const m of care.medications) {
      const lines = doc.splitTextToSize(`${m.name}${m.sample ? " (sample)" : ""}: ${m.dosage}; ${m.times.join(", ")}; ${m.mealTiming}; ${m.durationDays} days. ${m.notes}`, W - 2*M) as string[];
      for (const line of lines) { ensure(7); doc.text(line,M,y); y+=5; } y+=3;
    }
  }
  if (nutrition) {
    heading("Logged nutrition and diet gaps (7-day rolling avg)");
    ensure(20 + nutrition.gaps.length * 5.2);
    doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...INK);
    doc.text(
      nutrition.loggedDays
        ? `Across ${nutrition.loggedDays} logged day(s): ${Math.round(nutrition.average.calories)} kcal, Protein ${nutrition.average.protein} g, Carbs ${nutrition.average.carbs} g, Fat ${nutrition.average.fat} g, Fiber ${nutrition.average.fiber} g.`
        : "No meal logs recorded in the last 7 days.",
      M,
      y,
    );
    y += 6;
    if (nutrition.loggedDays > 0) {
      for (const gap of nutrition.gaps) {
        ensure(6);
        const rgb: [number, number, number] =
          gap.status === "adequate" ? ZONE_RGB.normal : gap.status === "low" ? ZONE_RGB.borderline : ZONE_RGB.danger;
        doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...INK).text(gap.label, M + 2, y);
        doc.setFont("courier", "normal").text(`${gap.intake} / ${gap.rda} ${gap.unit} (${gap.percent}%)`, M + 56, y);
        doc.setFont("helvetica", "normal").setTextColor(...rgb).text(GAP_STATUS_LABEL[gap.status], M + 136, y);
        y += 5;
      }
    }
    doc.setFont("helvetica", "italic").setFontSize(8).setTextColor(...STONE).text(CALORIE_DISCLAIMER, M, y + 1);
    y += 8;
  }
  footer();
  onProgress(96);
  await pause(160);
  const blob = doc.output("blob");
  onProgress(100);
  return blob;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Replaces Unicode punctuation/symbols outside jsPDF Helvetica WinAnsi range so medicine names never garble. */
export function pdfSafeText(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022|\u00B7/g, " | ")
    .replace(/\u00B2/g, "2")
    .replace(/\u03BC/g, "u")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface DoctorVisit14DayInput {
  profile: Profile;
  allergies: string[];
  conditions: string[];
  medications: Medication[];
  adherenceDays: { date: string; taken: number; total: number }[];
  mealSummary: {
    loggedDays: number;
    totalMeals: number;
    avgCalories: number;
    avgProtein: number;
    avgCarbs: number;
    avgFat: number;
    recentDays: { date: string; calories: number; protein: number; mealCount: number }[];
  };
  periodStart: string;
  periodEnd: string;
  verifyUrl?: string;
  digest: string;
  isDemo?: boolean;
}

/**
 * Generates a crisp, single-page A4 printable "Doctor Visit" Summary PDF covering the
 * last 14 days of pill adherence, meal/calorie logs, active medications, allergies,
 * and a verification QR code. Dynamically compacts long lists to strictly stay on 1 page.
 */
export async function buildDoctorVisit14DayPdf(
  input: DoctorVisit14DayInput,
  onProgress: (pct: number) => void = () => undefined,
): Promise<Blob> {
  onProgress(10);
  const [{ jsPDF }, QRCodeMod] = await Promise.all([import("jspdf"), import("qrcode")]);
  onProgress(35);

  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210;
  const M = 14;
  const CW = W - M * 2;
  const FOOTER_Y = 282;

  // Always paint pure white background so print viewers never invert/leak dark mode.
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, 210, 297, "F");

  let qrDataUrl = "";
  if (input.verifyUrl) {
    try {
      qrDataUrl = await QRCodeMod.toDataURL(input.verifyUrl, {
        width: 240,
        margin: 1,
        errorCorrectionLevel: "M",
        color: { dark: "#141824", light: "#FFFFFF" },
      });
    } catch {
      qrDataUrl = "";
    }
  }
  onProgress(55);

  // Header + verification QR top-right
  const headerTextW = qrDataUrl ? CW - 30 : CW;
  doc.setFont("helvetica", "bold").setFontSize(8).setTextColor(57, 73, 136);
  doc.text(
    `AROGYASYNC  |  14-DAY DOCTOR VISIT SUMMARY${input.isDemo ? " (DEMO SAMPLE)" : ""}`,
    M,
    15,
  );
  doc.setFont("helvetica", "bold").setFontSize(18).setTextColor(...INK);
  doc.text(pdfSafeText(input.profile.name || "Patient record"), M, 23, { maxWidth: headerTextW });
  const demographics = [
    input.profile.age ? `${input.profile.age} yrs` : null,
    input.profile.sex === "female" ? "Female" : input.profile.sex === "male" ? "Male" : null,
    `Period: ${input.periodStart} to ${input.periodEnd}`,
  ]
    .filter(Boolean)
    .join("  |  ");
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...STONE);
  doc.text(pdfSafeText(demographics), M, 29, { maxWidth: headerTextW });

  if (qrDataUrl) {
    doc.addImage(qrDataUrl, "PNG", W - M - 24, 11, 24, 24);
    doc.setFont("helvetica", "normal").setFontSize(6).setTextColor(...STONE);
    doc.text("Scan to verify snapshot", W - M - 12, 37.5, { align: "center" });
  }

  let y = 41;
  doc.setDrawColor(...LINE).setLineWidth(0.3).line(M, y, W - M, y);
  y += 6;

  // Compact KPI strip (4 boxes)
  const totalTaken = input.adherenceDays.reduce((a, d) => a + d.taken, 0);
  const totalPlanned = input.adherenceDays.reduce((a, d) => a + d.total, 0);
  const adherencePct = totalPlanned > 0 ? `${Math.round((totalTaken / totalPlanned) * 100)}%` : "N/A";
  const kpis: [string, string, string][] = [
    ["14-DAY ADHERENCE", adherencePct, `${totalTaken} / ${totalPlanned} doses taken`],
    ["ACTIVE MEDICINES", String(input.medications.length), "patient-entered"],
    ["AVG DAILY ENERGY", input.mealSummary.loggedDays > 0 ? `${Math.round(input.mealSummary.avgCalories)} kcal` : "No logs", `${input.mealSummary.loggedDays} day(s) logged`],
    ["KNOWN ALLERGIES", String(input.allergies.length), input.allergies.length ? "see below" : "none recorded"],
  ];
  const kw = (CW - 9) / 4;
  kpis.forEach(([label, val, sub], i) => {
    const x = M + i * (kw + 3);
    doc.setFillColor(246, 248, 252).setDrawColor(...LINE).setLineWidth(0.2);
    doc.roundedRect(x, y, kw, 18, 2, 2, "FD");
    doc.setFont("helvetica", "bold").setFontSize(6.3).setTextColor(...STONE).text(label, x + 3, y + 5);
    doc.setFont("helvetica", "bold").setFontSize(12.5).setTextColor(...INK).text(pdfSafeText(val), x + 3, y + 11.5);
    doc.setFont("helvetica", "normal").setFontSize(6.8).setTextColor(...STONE).text(pdfSafeText(sub), x + 3, y + 15.6);
  });
  y += 24;

  // Allergies & Conditions strip
  doc.setFont("helvetica", "bold").setFontSize(9.5).setTextColor(...INK).text("Allergies & Known Conditions", M, y);
  y += 4.5;
  doc.setFont("helvetica", "normal").setFontSize(8.2).setTextColor(...INK);
  const allergyText = input.allergies.length ? input.allergies.map(pdfSafeText).join(", ") : "None recorded by patient.";
  const condText = input.conditions.length ? input.conditions.map(pdfSafeText).join(", ") : "None recorded.";
  const allergyLine = doc.splitTextToSize(`Allergies: ${allergyText}`, CW) as string[];
  const condLine = doc.splitTextToSize(`Conditions: ${condText}`, CW) as string[];
  doc.text(allergyLine.slice(0, 2), M, y);
  y += Math.min(allergyLine.length, 2) * 4;
  doc.setTextColor(...STONE).text(condLine.slice(0, 2), M, y);
  y += Math.min(condLine.length, 2) * 4 + 3;

  // 14-day Pill Adherence mini bar chart (drawn natively as crisp vector bars)
  doc.setFont("helvetica", "bold").setFontSize(9.5).setTextColor(...INK).text("14-Day Pill Adherence", M, y);
  y += 4;
  const barAreaH = 14;
  const days = input.adherenceDays.slice(-14);
  if (days.length === 0) {
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...STONE).text("No scheduled doses recorded in this 14-day window.", M, y + 5);
    y += 10;
  } else {
    const gap = 1.6;
    const bw = (CW - gap * (days.length - 1)) / days.length;
    days.forEach((d, idx) => {
      const bx = M + idx * (bw + gap);
      doc.setFillColor(235, 239, 246).rect(bx, y, bw, barAreaH, "F");
      if (d.total > 0) {
        const ratio = Math.min(1, d.taken / d.total);
        const bh = Math.max(1, ratio * barAreaH);
        const rgb: [number, number, number] = ratio >= 0.9 ? ZONE_RGB.normal : ratio >= 0.5 ? ZONE_RGB.borderline : ZONE_RGB.danger;
        doc.setFillColor(...rgb).rect(bx, y + (barAreaH - bh), bw, bh, "F");
      }
      doc.setFont("helvetica", "normal").setFontSize(5.5).setTextColor(...STONE);
      doc.text(d.date.slice(8), bx + bw / 2, y + barAreaH + 3, { align: "center" });
    });
    y += barAreaH + 8;
  }

  // Two-column split: Active Medications (left, dynamically compacted for huge lists) | Nutrition summary (right)
  const colGap = 6;
  const leftW = CW * 0.58;
  const rightW = CW - leftW - colGap;
  const rightX = M + leftW + colGap;
  const maxContentY = FOOTER_Y - 14;
  const availH = Math.max(40, maxContentY - y);

  doc.setFont("helvetica", "bold").setFontSize(9.5).setTextColor(...INK).text("Active Medications (patient-entered)", M, y);
  doc.text("Meal & Calorie Summary (14 days)", rightX, y);
  doc.setDrawColor(...LINE).setLineWidth(0.25).line(M, y + 1.8, M + leftW, y + 1.8);
  doc.line(rightX, y + 1.8, W - M, y + 1.8);
  let ly = y + 6;
  let ry = y + 6;

  // Dynamic compact sizing so even 20-40 medicines never overflow page 1.
  const medCount = input.medications.length;
  const dense = medCount > 12;
  const medFont = dense ? 6.8 : 7.8;
  const rowStep = dense ? 4.3 : 6.4;

  if (medCount === 0) {
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...STONE).text("No active medicines recorded.", M, ly);
  } else {
    let shown = 0;
    for (const m of input.medications) {
      if (ly + rowStep > maxContentY - 4) break;
      const label = pdfSafeText(`${m.name}${m.sample ? " (sample)" : ""} - ${m.dosage}`);
      const meta = pdfSafeText(`${m.times.join(", ")} | ${m.mealTiming}`);
      doc.setFont("helvetica", "bold").setFontSize(medFont).setTextColor(...INK);
      doc.text(doc.splitTextToSize(label, leftW)[0] ?? "", M, ly);
      if (!dense) {
        doc.setFont("helvetica", "normal").setFontSize(6.8).setTextColor(...STONE);
        doc.text(doc.splitTextToSize(meta, leftW)[0] ?? "", M, ly + 3.1);
      } else {
        doc.setFont("helvetica", "normal").setFontSize(6.2).setTextColor(...STONE);
        doc.text(meta, M + leftW, ly, { align: "right" });
      }
      ly += rowStep;
      shown += 1;
    }
    if (shown < medCount) {
      doc.setFont("helvetica", "italic").setFontSize(7.2).setTextColor(...STONE);
      doc.text(`+ ${medCount - shown} more active medicine(s) on full ArogyaSync record.`, M, ly + 1);
    }
  }

  // Right column: Macros + recent logged days
  if (input.mealSummary.loggedDays === 0) {
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...STONE);
    doc.text(doc.splitTextToSize("No meal logs recorded in the last 14 days.", rightW) as string[], rightX, ry);
  } else {
    doc.setFont("helvetica", "normal").setFontSize(7.8).setTextColor(...INK);
    const macros = [
      `Total meals logged: ${input.mealSummary.totalMeals}`,
      `Avg protein: ${Math.round(input.mealSummary.avgProtein)} g / day`,
      `Avg carbs: ${Math.round(input.mealSummary.avgCarbs)} g / day`,
      `Avg fat: ${Math.round(input.mealSummary.avgFat)} g / day`,
    ];
    for (const line of macros) {
      doc.text(line, rightX, ry);
      ry += 4.3;
    }
    ry += 2;
    doc.setFont("helvetica", "bold").setFontSize(7).setTextColor(...STONE).text("DATE        MEALS    KCAL    PROTEIN", rightX, ry);
    ry += 3.5;
    doc.setFont("courier", "normal").setFontSize(7.2).setTextColor(...INK);
    for (const day of input.mealSummary.recentDays.slice(0, Math.floor((availH - 28) / 4.2))) {
      if (ry > maxContentY) break;
      const line = `${day.date.slice(5)}       ${String(day.mealCount).padStart(2, " ")}      ${String(Math.round(day.calories)).padStart(4, " ")}    ${String(Math.round(day.protein)).padStart(3, " ")} g`;
      doc.text(line, rightX, ry);
      ry += 4.1;
    }
  }

  // Footer with non-diagnostic disclaimer & integrity digest
  doc.setDrawColor(...LINE).setLineWidth(0.25).line(M, FOOTER_Y, W - M, FOOTER_Y);
  doc.setFont("helvetica", "normal").setFontSize(6.6).setTextColor(...STONE);
  doc.text(
    "Assistive care coordination summary only - not a clinical diagnosis or prescribing advice. Hosted in Mumbai (ap-south-1).",
    M,
    FOOTER_Y + 4.5,
  );
  doc.text(`SHA-256: ${input.digest.slice(0, 24)}...`, M, FOOTER_Y + 8.5);
  doc.text("Page 1 of 1", W - M, FOOTER_Y + 4.5, { align: "right" });

  onProgress(100);
  return doc.output("blob");
}
