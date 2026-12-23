import type { Snapshot } from "./snapshot";
import type { LabMetric, Zone } from "./types";
import { METRICS, systolicZone } from "./zones";

export interface KayaAnswer {
  meaning: string;
  today: string[];
  doctor: string;
}

export interface LabExplanation {
  summary: string;
  items: { label: string; text: string }[];
}

interface Topic {
  match: RegExp;
  build: (s: Snapshot) => KayaAnswer;
}

const bpLine = (s: Snapshot) =>
  s.bp ? `Your latest reading is ${s.bp.systolic}/${s.bp.diastolic ?? "–"} mmHg, which sits in the ${s.bp.zone === "danger" ? "danger zone" : s.bp.zone} band.` : "You have no blood pressure reading logged yet.";
const sugarLine = (s: Snapshot) =>
  s.fasting ? `Your latest fasting glucose is ${s.fasting.value} mg/dL.` : s.post ? `Your latest post-meal glucose is ${s.post.value} mg/dL.` : "You have no glucose reading logged yet.";

const TOPICS: Topic[] = [
  {
    match: /miss|forgot|skip.*(tablet|dose|medicine|pill)|(tablet|dose|medicine|pill).*(miss|forgot|skip)/i,
    build: () => ({
      meaning: "One missed dose is common and rarely harmful on its own. What matters is not doubling up and not letting it become a pattern.",
      today: [
        "If you remember within a few hours, take the missed tablet. If it is nearly time for the next one, skip it and continue as usual.",
        "Never take two doses together to catch up.",
        "Keep the strip next to something you use daily, such as the tea tin or your spectacles case.",
      ],
      doctor: "Call your doctor if you miss doses for two days or more, or if you feel dizzy, very thirsty or unusually tired after a missed dose.",
    }),
  },
  {
    match: /rice|roti|chapati|bhakri|dinner|lunch|eat|food|diet|meal|paratha|sweet|mithai|mango|fruit/i,
    build: (s) => ({
      meaning: `${sugarLine(s)} You do not need to give up home food. Portion and pairing matter more than removing rice or roti altogether.`,
      today: [
        "Fill half the thali with sabzi and salad first, a quarter with dal or curd, and the last quarter with rice or roti.",
        "Prefer jowar or bajra bhakri at dinner. If you eat rice, keep it to one small katori and have it with dal, not alone.",
        "Fruit is fine as a whole fruit between meals: one guava, one small apple, or two slices of mango, not after a full meal.",
        "Walk for 10 to 15 minutes after dinner. It lowers the post-meal rise noticeably.",
      ],
      doctor: "Ask your doctor or a dietitian for a plan if your post-meal readings stay above 180 mg/dL for a week despite these changes.",
    }),
  },
  {
    match: /morning|wake|early|dawn/i,
    build: (s) => ({
      meaning: `${bpLine(s)} Blood pressure and sugar both rise naturally in the early morning as the body releases waking hormones. A slightly higher morning number is expected, a much higher one is worth tracking.`,
      today: [
        "Measure at the same time each morning: after using the toilet, before chai and before tablets, seated for five minutes.",
        "Keep dinner light on salt and finish it at least two hours before sleeping.",
        "Note sleep quality with the reading. Poor sleep alone can add 5 to 10 mmHg.",
      ],
      doctor: "Share your log if the morning systolic stays above 140 mmHg on most days for two weeks. The timing of your tablets may need adjusting.",
    }),
  },
  {
    match: /hba1c|a1c|three month|3 month/i,
    build: (s) => {
      const a = s.labs.hba1c;
      return {
        meaning: a
          ? `HbA1c shows your average sugar over the last two to three months. Yours is ${a.value}%. Below 5.7% is normal, 5.7 to 6.4% is the pre-diabetes range, and 6.5% or more is the diabetes range. For most adults already on treatment, doctors aim for about 7%.`
          : "HbA1c shows your average sugar over the last two to three months. Below 5.7% is normal, 5.7 to 6.4% is the pre-diabetes range, and 6.5% or more is the diabetes range.",
        today: [
          "Daily readings move up and down. HbA1c moves slowly, so judge it across months, not days.",
          "The largest gains usually come from the dinner plate and a daily 30-minute walk.",
          "Repeat the test every three months until it is stable, then every six.",
        ],
        doctor: "Discuss your treatment plan if HbA1c stays above 7% on two consecutive tests, or rises by more than 0.5% between tests.",
      };
    },
  },
  {
    match: /kidney|creatinine|urea|egfr/i,
    build: (s) => {
      const e = s.labs.egfr;
      return {
        meaning: `${e ? `Your last eGFR was ${e.value} mL/min. ` : ""}Diabetes and high blood pressure together strain the small filters in the kidneys over many years. Creatinine and eGFR tell how well those filters are working. A mildly reduced eGFR is common after 50 and is watched, not feared.`,
        today: [
          "Keeping BP under 125 systolic is the single most protective step for the kidneys.",
          "Avoid painkillers such as diclofenac or ibuprofen unless your doctor has cleared them.",
          "Drink water through the day. Do not start protein powders or herbal tonics without asking.",
        ],
        doctor: "Ask for a urine albumin test once a year. See your doctor soon if you notice swelling in the feet, foamy urine, or a clear drop in eGFR between reports.",
      };
    },
  },
  {
    match: /walk|exercise|yoga|gym|activity/i,
    build: () => ({
      meaning: "Regular movement lowers both blood pressure and sugar, often as much as one tablet does. Consistency matters more than intensity.",
      today: [
        "Aim for 30 minutes of brisk walking on five days a week. Three walks of 10 minutes count.",
        "A short walk after each main meal is especially effective for post-meal sugar.",
        "Add simple strength work twice a week: chair squats, wall push-ups, or surya namaskar at an easy pace.",
        "If you take sugar-lowering tablets or insulin, carry a few glucose biscuits in case you feel shaky.",
      ],
      doctor: "Check with your doctor before starting if you have chest discomfort, breathlessness on climbing stairs, or foot numbness.",
    }),
  },
  {
    match: /head ?ache|dizz|giddy|chakkar|tired|weak/i,
    build: (s) => ({
      meaning: `${bpLine(s)} Headache or giddiness can come from high pressure, low sugar, dehydration or poor sleep. A reading taken at the time of the symptom is the most useful clue.`,
      today: [
        "Sit down, rest for five minutes, then measure both BP and sugar and log them with a note.",
        "If sugar is below 70 mg/dL, take three spoons of sugar in water or a small glass of juice and recheck in 15 minutes.",
        "Drink water, and avoid getting up suddenly from bed or the floor.",
      ],
      doctor: "Get medical help the same day if the systolic is above 180 mmHg, or if there is chest pain, weakness on one side, slurred speech or blurred vision.",
    }),
  },
  {
    match: /bp|pressure|salt|namak|sodium|hypertension/i,
    build: (s) => ({
      meaning: `${bpLine(s)} In this app, under 125 systolic is normal, 125 to 140 is borderline and above 140 is the danger zone. One reading says little. The trend across a week says much more.`,
      today: [
        "Keep total salt to about one level teaspoon a day, including what is already in atta, papad, pickle and packaged snacks.",
        "Measure seated, back supported, arm at heart level, after five quiet minutes. Avoid chai and coffee for 30 minutes before.",
        "Take your tablets at the same time every day, even on days the reading looks normal.",
      ],
      doctor: "Book a visit if the systolic stays above 140 mmHg on most days of a week, and carry the 30-day summary from this app.",
    }),
  },
  {
    match: /sugar|glucose|diabet|fasting|insulin/i,
    build: (s) => ({
      meaning: `${sugarLine(s)} Fasting glucose under 100 mg/dL is normal, 100 to 125 is borderline, and 126 or above is in the diabetes range. Two hours after a meal, under 140 is normal and 200 or above is high.`,
      today: [
        "Measure fasting sugar before chai, and post-meal sugar exactly two hours after the first bite.",
        "Have dinner by 8 pm where possible. Late, heavy dinners push up the next morning's fasting number.",
        "Do not skip meals to bring the number down. Long gaps cause dips and then overeating.",
      ],
      doctor: "See your doctor if fasting readings stay above 130 mg/dL for two weeks, or if you get readings below 70 mg/dL.",
    }),
  },
];

const DEFAULT: Topic["build"] = (s) => ({
  meaning: `${bpLine(s)} ${sugarLine(s)} I do not have a prepared note for this exact question, so here is the general guidance that applies to most people managing sugar and pressure together.`,
  today: [
    "Log BP and sugar at fixed times so the trend is reliable.",
    "Keep salt low, prefer millet rotis and dal over refined flour and fried snacks, and walk after meals.",
    "Take medicines on schedule and write down any symptom with the time it happened.",
  ],
  doctor: "Take this question to your next visit along with the 30-day summary. For anything sudden or severe, do not wait for the visit.",
});

export function fallbackAnswer(question: string, snapshot: Snapshot): KayaAnswer {
  const topic = TOPICS.find((t) => t.match.test(question));
  return (topic?.build ?? DEFAULT)(snapshot);
}

const PLAIN: Record<string, Partial<Record<Zone, string>>> = {
  hba1c: {
    borderline: "Your three-month average sugar is a little above normal. This is the stage where food and walking changes work best.",
    danger: "Your three-month average sugar is in the diabetes range. It reflects everyday meals more than any single day.",
  },
  fasting_glucose: {
    borderline: "Morning sugar before food is slightly raised. Late or heavy dinners are a common cause.",
    danger: "Morning sugar before food is high. The body is not clearing sugar well overnight.",
  },
  pp_glucose: {
    borderline: "Sugar two hours after eating is somewhat high. The meal probably had more starch than your body handles comfortably.",
    danger: "Sugar two hours after eating is high. Portion of rice, roti and sweets at that meal needs a look.",
  },
  total_cholesterol: {
    borderline: "Total cholesterol is mildly raised. It is a combined number, so the LDL and HDL values matter more.",
    danger: "Total cholesterol is high. Look at LDL to see how much of it is the harmful kind.",
  },
  ldl: {
    borderline: "LDL, the cholesterol that deposits in arteries, is above the ideal level for someone with diabetes.",
    danger: "LDL, the cholesterol that deposits in arteries, is high. With diabetes and BP together, this raises heart risk.",
  },
  hdl: {
    borderline: "HDL, the protective cholesterol, is a little low. Regular walking is the most reliable way to raise it.",
    danger: "HDL, the protective cholesterol, is low. Daily activity and cutting fried food help it recover.",
  },
  triglycerides: {
    borderline: "Triglycerides, the fat made from extra sugar and oil, are mildly raised.",
    danger: "Triglycerides are high. Sweets, refined flour, fried snacks and alcohol push this number up the most.",
  },
  creatinine: {
    borderline: "Creatinine is slightly above the usual range. The kidneys may be under some strain, so this should be repeated.",
    danger: "Creatinine is clearly raised, which suggests the kidneys are filtering less well than they should.",
  },
  urea: {
    borderline: "Blood urea is a little high. Low water intake or a very high-protein diet can do this.",
    danger: "Blood urea is high and should be read together with creatinine by your doctor.",
  },
  egfr: {
    borderline: "Kidney filtering is mildly reduced. This is common after 50 and is monitored once or twice a year.",
    danger: "Kidney filtering is reduced enough to need a doctor's review and a urine albumin test.",
  },
};

export function fallbackExplain(metrics: LabMetric[], systolic?: number): LabExplanation {
  const items: LabExplanation["items"] = [];
  if (systolic !== undefined) {
    const zone = systolicZone(systolic);
    if (zone !== "normal") {
      items.push({
        label: `Systolic BP ${systolic} mmHg`,
        text: zone === "borderline" ? "The pressure recorded at the lab was in the borderline band. Readings at a lab often run a little higher than at home." : "The pressure recorded at the lab was above 140. Compare it with your home readings from the same week.",
      });
    }
  }
  for (const m of metrics) {
    const ref = METRICS[m.key];
    const zone = ref.zone(m.value);
    const text = PLAIN[m.key]?.[zone];
    if (zone !== "normal" && text) items.push({ label: `${ref.label} ${m.value} ${ref.unit}`, text: `${text} The usual target is ${ref.target}.` });
  }
  const normalCount = metrics.length - items.filter((i) => !i.label.startsWith("Systolic")).length;
  const summary = items.length
    ? `${items.length} of the values on this report ${items.length === 1 ? "is" : "are"} outside the usual range${normalCount > 0 ? `, and ${normalCount} ${normalCount === 1 ? "is" : "are"} normal` : ""}. None of this is a diagnosis. It is a list of what to raise with your doctor.`
    : "Every value on this report is within the usual range. Keep the report for comparison with the next one.";
  return { summary, items };
}
