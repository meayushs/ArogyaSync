import type { Medication } from "./medications";
import { CALORIE_DISCLAIMER, GAP_STATUS_LABEL, type NutrientGap, type Nutrients } from "./calories";
import type { Entry, Profile } from "./types";
import { isDoc, isVitals, sortDesc, withinDays } from "./snapshot";
import { METRICS, ZONE_LABEL, glucoseZone, systolicZone } from "./zones";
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
      doc.text("ArogyaSync by ByteForce. Systolic under 125 normal, 125-140 borderline, above 140 danger zone. Not a diagnosis.", M, 289);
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
  const count = (z: Zone) => sys.filter((s) => systolicZone(s) === z).length;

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
      const z = systolicZone(v.systolic);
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
      const z = systolicZone(lab.systolic);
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
