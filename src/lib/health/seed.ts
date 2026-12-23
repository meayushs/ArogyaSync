import type { Entry } from "./types";

// Oldest first. One morning reading a day for 30 days; the last 7 days also carry an evening reading.
const MORNING: [sys: number, dia: number, fasting: number, hr: number][] = [
  [148, 94, 151, 84], [144, 92, 146, 82], [150, 95, 158, 86], [143, 90, 149, 81], [139, 88, 142, 80],
  [146, 93, 150, 83], [141, 90, 144, 82], [137, 87, 139, 79], [142, 91, 147, 81], [136, 86, 138, 78],
  [139, 88, 141, 80], [133, 85, 136, 78], [144, 92, 152, 84], [135, 86, 137, 77], [131, 84, 133, 76],
  [138, 88, 140, 79], [132, 84, 134, 77], [129, 83, 131, 76], [136, 87, 139, 78], [130, 83, 132, 75],
  [127, 82, 129, 75], [134, 86, 137, 77], [128, 82, 130, 74],
  [134, 86, 136, 78], [142, 90, 141, 82], [128, 82, 127, 75], [131, 84, 132, 76],
  [146, 92, 138, 83], [126, 80, 124, 74], [122, 78, 118, 72],
];

const MORNING_NOTES = [
  "After morning walk, before chai",
  "Woke late, no walk",
  "Fasting, before tablets",
  "After 20 minutes of pranayama",
  "Poor sleep last night",
];

const EVENING: [sys: number, dia: number, post: number, hr: number, note: string][] = [
  [138, 88, 186, 80, "2 hours after dal, rice and bhindi sabzi"],
  [145, 91, 204, 84, "Wedding dinner, puri and gulab jamun"],
  [130, 84, 172, 77, "Jowar bhakri, pithla, kachumber"],
  [133, 85, 178, 78, "Chapati, lauki sabzi, curd"],
  [148, 93, 196, 85, "Office stress, pickle and papad with dinner"],
  [129, 82, 168, 76, "Moong dal khichdi, less salt"],
  [128, 82, 164, 75, "Bajra roti, methi sabzi, chaas"],
];

function at(now: Date, daysAgo: number, hours: number, minutes: number) {
  const d = new Date(now);
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hours, minutes, 0, 0);
  return d.toISOString();
}

export function buildSeed(now: Date): Entry[] {
  const entries: Entry[] = [];
  const total = MORNING.length;

  MORNING.forEach(([systolic, diastolic, glucose, heartRate], i) => {
    const daysAgo = total - 1 - i;
    entries.push({
      id: crypto.randomUUID(),
      kind: "vitals",
      at: at(now, daysAgo, 7, 20 + (i % 4) * 5),
      systolic,
      diastolic,
      glucose,
      glucoseType: "fasting",
      heartRate,
      ...(i % 6 === 5 ? { spo2: 96 + (i % 3), bmi: 27.4 } : {}),
      note: MORNING_NOTES[i % MORNING_NOTES.length] ?? "Fasting",
    });
  });

  EVENING.forEach(([systolic, diastolic, glucose, heartRate, note], i) => {
    const daysAgo = EVENING.length - 1 - i;
    const iso = at(now, daysAgo, 20, 30 + (i % 3) * 10);
    // Never seed a reading in the future.
    if (new Date(iso).getTime() > now.getTime()) return;
    entries.push({ id: crypto.randomUUID(), kind: "vitals", at: iso, systolic, diastolic, glucose, glucoseType: "post", heartRate, note });
  });

  entries.push({
    id: crypto.randomUUID(),
    kind: "lab",
    at: at(now, 11, 9, 15),
    title: "Diabetes and lipid profile",
    source: "Niramay Diagnostics, Pune",
    systolic: 138,
    diastolic: 88,
    metrics: [
      { key: "hba1c", value: 7.4 },
      { key: "fasting_glucose", value: 132 },
      { key: "pp_glucose", value: 188 },
      { key: "total_cholesterol", value: 214 },
      { key: "ldl", value: 137 },
      { key: "hdl", value: 42 },
      { key: "triglycerides", value: 176 },
      { key: "vldl", value: 35 },
      { key: "chol_hdl_ratio", value: 5.1 },
    ],
  });

  entries.push({
    id: crypto.randomUUID(),
    kind: "lab",
    at: at(now, 26, 10, 5),
    title: "Kidney function test",
    source: "Niramay Diagnostics, Pune",
    metrics: [
      { key: "creatinine", value: 1.1 },
      { key: "urea", value: 34 },
      { key: "bun", value: 16 },
      { key: "uric_acid", value: 6.4 },
      { key: "egfr", value: 71 },
      { key: "sodium", value: 139 },
      { key: "potassium", value: 4.3 },
    ],
  });

  entries.push({
    id: crypto.randomUUID(),
    kind: "lab",
    at: at(now, 4, 8, 40),
    title: "Liver, blood count, thyroid and vitamins",
    source: "Niramay Diagnostics, Pune",
    metrics: [
      { key: "sgpt", value: 52 },
      { key: "sgot", value: 38 },
      { key: "alp", value: 96 },
      { key: "ggt", value: 44 },
      { key: "bilirubin_total", value: 0.8 },
      { key: "bilirubin_direct", value: 0.2 },
      { key: "total_protein", value: 7.1 },
      { key: "albumin", value: 4.2 },
      { key: "hemoglobin", value: 11.4 },
      { key: "rbc", value: 4.1 },
      { key: "wbc", value: 7800 },
      { key: "platelets", value: 2.45 },
      { key: "pcv", value: 35.2 },
      { key: "tsh", value: 5.6 },
      { key: "ft3", value: 2.9 },
      { key: "ft4", value: 1.1 },
      { key: "vitamin_d", value: 18.6 },
      { key: "vitamin_b12", value: 248 },
      { key: "calcium", value: 9.1 },
      { key: "iron", value: 58 },
    ],
  });

  return entries;
}
