import type { Snapshot } from "./snapshot";
import { systolicZone } from "./zones";

export type DietTarget = "glucose" | "bp" | "lipid";

export interface MealSwap {
  id: string;
  meal: "Breakfast" | "Lunch" | "Dinner" | "Chai time" | "Snack" | "Every meal";
  from: string;
  to: string;
  how: string;
  targets: DietTarget[];
}

export const MEAL_SWAPS: MealSwap[] = [
  { id: "rice-bhakri", meal: "Dinner", from: "2 katori white rice with dal", to: "2 jowar or bajra bhakri with the same dal", how: "Millet rotis digest slowly, so the post-dinner sugar rise is gentler. Keep one small katori of rice for lunch if you miss it.", targets: ["glucose"] },
  { id: "paratha-chilla", meal: "Breakfast", from: "Aloo paratha with butter", to: "2 moong dal chilla with pudina chutney", how: "Soak moong overnight, grind with ginger and green chilli. More protein, far less starch, and it keeps you full till lunch.", targets: ["glucose", "lipid"] },
  { id: "puri-thepla", meal: "Lunch", from: "Puri or maida naan", to: "Methi thepla, cooked with a brush of oil", how: "Fresh methi leaves slow sugar absorption. Roast on a tawa instead of deep frying.", targets: ["glucose", "lipid"] },
  { id: "achaar-kachumber", meal: "Every meal", from: "Achaar and papad on the side", to: "Kachumber with lemon and roasted jeera", how: "One spoon of pickle can carry a quarter of the day's salt. Lemon and jeera give the same sharpness without the sodium.", targets: ["bp"] },
  { id: "salt-souring", meal: "Every meal", from: "Full salt in sabzi, plus salt at the table", to: "Half the salt, finished with amchur, kokum or lemon", how: "Add salt once, at the end of cooking, and keep the shaker off the table. Sour notes make low-salt sabzi taste complete.", targets: ["bp"] },
  { id: "chai-biscuit", meal: "Chai time", from: "Sweet chai with glucose biscuits, 3 times a day", to: "Chai with half the sugar and a fistful of roasted chana", how: "Cut sugar by half a spoon each week so the taste adjusts. Chana adds fibre and steadies the evening dip.", targets: ["glucose"] },
  { id: "farsan-makhana", meal: "Snack", from: "Packet sev, farsan or chips", to: "Makhana roasted in a little ghee with haldi and pepper", how: "Packaged namkeen is heavy in salt and reused oil. Roast a week's makhana on Sunday and store it in a steel dabba.", targets: ["bp", "lipid"] },
  { id: "pakora-dhokla", meal: "Snack", from: "Evening pakora or batata vada", to: "Steamed dhokla or sprouted moong chaat", how: "Steaming removes the deep-fried oil. Add onion, tomato and lemon to the sprouts for the chatpata taste.", targets: ["lipid", "glucose"] },
  { id: "juice-fruit", meal: "Breakfast", from: "A glass of fruit juice", to: "One whole guava, or an apple with the peel", how: "Juice reaches the blood as fast as sugar water. Whole fruit brings fibre that slows it down.", targets: ["glucose"] },
  { id: "poha-dalia", meal: "Breakfast", from: "Poha topped with sev", to: "Vegetable dalia upma with peanuts", how: "Broken wheat with carrots, beans and peas has roughly double the fibre of poha. Skip the sev.", targets: ["glucose", "bp"] },
  { id: "malai-chaas", meal: "Lunch", from: "Full-cream dahi or malai", to: "Thin chaas with roasted jeera and kadi patta", how: "Churn toned-milk curd with twice the water. It is cooling, light on fat, and counts toward your fluids.", targets: ["lipid", "bp"] },
];

export interface TailoredSwap extends MealSwap {
  reason: string;
}

export function tailorSwaps(snapshot: Snapshot, limit = 6): TailoredSwap[] {
  const weight: Record<DietTarget, number> = { glucose: 0, bp: 0, lipid: 0 };
  const reasons: Partial<Record<DietTarget, string>> = {};
  const score = { normal: 0, borderline: 2, danger: 3 } as const;

  if (snapshot.bp) {
    weight.bp = score[snapshot.bp.zone];
    reasons.bp = `Latest BP ${snapshot.bp.systolic}/${snapshot.bp.diastolic ?? "–"} mmHg`;
  }
  if (snapshot.avgSystolic7d !== undefined && score[systolicZone(snapshot.avgSystolic7d)] > weight.bp) {
    weight.bp = score[systolicZone(snapshot.avgSystolic7d)];
    reasons.bp = `7-day average BP ${snapshot.avgSystolic7d} systolic`;
  }
  const g = snapshot.post && snapshot.post.zone !== "normal" ? snapshot.post : snapshot.fasting;
  if (g) {
    weight.glucose = Math.max(score[snapshot.fasting?.zone ?? "normal"], score[snapshot.post?.zone ?? "normal"]);
    reasons.glucose = `${g === snapshot.post ? "Post-meal" : "Fasting"} glucose ${g.value} mg/dL`;
  }
  const a1c = snapshot.labs.hba1c;
  if (a1c && score[a1c.zone] >= weight.glucose && a1c.zone !== "normal") {
    weight.glucose = score[a1c.zone];
    reasons.glucose = `HbA1c ${a1c.value}%`;
  }
  const lipid = snapshot.labs.ldl ?? snapshot.labs.total_cholesterol ?? snapshot.labs.triglycerides;
  if (lipid) {
    weight.lipid = score[lipid.zone];
    reasons.lipid = snapshot.labs.ldl ? `LDL ${snapshot.labs.ldl.value} mg/dL` : `Lipid profile ${lipid.zone}`;
  }

  return MEAL_SWAPS.map((swap, index) => {
    const best = [...swap.targets].sort((a, b) => weight[b] - weight[a])[0] ?? "glucose";
    const total = swap.targets.reduce((sum, t) => sum + weight[t], 0);
    return { swap, best, total, index };
  })
    .sort((a, b) => b.total - a.total || a.index - b.index)
    .slice(0, limit)
    .map(({ swap, best }) => ({ ...swap, reason: reasons[best] ?? "A steady everyday habit" }));
}
