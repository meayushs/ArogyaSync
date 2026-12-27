import { z } from "zod";
import type { Diet } from "./profile";
import type { Sex } from "./types";

/**
 * Pure nutrition database, portion calculator, meal aggregator and ICMR-NIN
 * dietary gap analyzer. Shared by the browser, server functions, AI context and PDF.
 */

export const CALORIE_DISCLAIMER =
  "Dietary insights reflect your logged food intake patterns only — not a clinical blood-test diagnosis.";

export const MEAL_TYPES = ["breakfast", "lunch", "dinner", "snacks"] as const;
export type MealType = (typeof MEAL_TYPES)[number];

export const MEAL_LABEL: Record<MealType, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snacks: "Snacks",
};

export const NUTRIENT_KEYS = [
  "calories",
  "protein",
  "carbs",
  "fat",
  "fiber",
  "iron",
  "calcium",
  "vitaminD",
  "vitaminB12",
  "vitaminC",
  "zinc",
] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];

export const GAP_NUTRIENT_KEYS = [
  "protein",
  "fiber",
  "iron",
  "calcium",
  "vitaminD",
  "vitaminB12",
  "vitaminC",
  "zinc",
] as const;
export type GapNutrientKey = (typeof GAP_NUTRIENT_KEYS)[number];

export const NUTRIENT_META: Record<NutrientKey, { label: string; short: string; unit: string; decimals: number }> = {
  calories: { label: "Calories", short: "kcal", unit: "kcal", decimals: 0 },
  protein: { label: "Protein", short: "Protein", unit: "g", decimals: 1 },
  carbs: { label: "Carbohydrates", short: "Carbs", unit: "g", decimals: 1 },
  fat: { label: "Fat", short: "Fat", unit: "g", decimals: 1 },
  fiber: { label: "Dietary fiber", short: "Fiber", unit: "g", decimals: 1 },
  iron: { label: "Iron", short: "Iron", unit: "mg", decimals: 1 },
  calcium: { label: "Calcium", short: "Calcium", unit: "mg", decimals: 0 },
  vitaminD: { label: "Vitamin D", short: "Vit D", unit: "mcg", decimals: 1 },
  vitaminB12: { label: "Vitamin B12", short: "Vit B12", unit: "mcg", decimals: 2 },
  vitaminC: { label: "Vitamin C", short: "Vit C", unit: "mg", decimals: 1 },
  zinc: { label: "Zinc", short: "Zinc", unit: "mg", decimals: 1 },
};

const nonNeg = (max: number) => z.number().finite().min(0).max(max);

export const nutrientsSchema = z
  .object({
    calories: nonNeg(10000),
    protein: nonNeg(500),
    carbs: nonNeg(1500),
    fat: nonNeg(500),
    fiber: nonNeg(250).default(0),
    iron: nonNeg(300).default(0),
    calcium: nonNeg(6000).default(0),
    vitaminD: nonNeg(300).default(0),
    vitaminB12: nonNeg(500).default(0),
    vitaminC: nonNeg(3000).default(0),
    zinc: nonNeg(200).default(0),
  })
  .strict();

export type Nutrients = z.infer<typeof nutrientsSchema>;

export const ZERO_NUTRIENTS: Nutrients = {
  calories: 0,
  protein: 0,
  carbs: 0,
  fat: 0,
  fiber: 0,
  iron: 0,
  calcium: 0,
  vitaminD: 0,
  vitaminB12: 0,
  vitaminC: 0,
  zinc: 0,
};

export const calorieItemSchema = z
  .object({
    foodId: z.string().max(80).optional(),
    name: z.string().trim().min(1).max(120),
    quantity: z.number().finite().positive().max(1000),
    unit: z.string().trim().min(1).max(40),
    grams: z.number().finite().positive().max(5000).optional(),
    nutrients: nutrientsSchema,
  })
  .strict();

export type CalorieItem = z.infer<typeof calorieItemSchema>;

const dateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const [y, m, d] = s.split("-").map(Number);
    const dt = new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === (m ?? 1) - 1 && dt.getUTCDate() === d;
  }, "Invalid date");

export const calorieLogInputSchema = z
  .object({
    id: z.string().uuid(),
    date: dateStr,
    recordedAt: z.string().datetime(),
    mealType: z.enum(MEAL_TYPES),
    source: z.enum(["manual", "photo_ai"]),
    items: z.array(calorieItemSchema).min(1).max(30),
    note: z.string().trim().max(240).nullable().optional(),
  })
  .strict();

export type CalorieLogInput = z.infer<typeof calorieLogInputSchema>;

export const calorieLogSchema = calorieLogInputSchema.extend({
  totals: nutrientsSchema,
});

export type CalorieLog = z.infer<typeof calorieLogSchema>;

export const detectedFoodSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    portion: z.string().trim().min(1).max(60),
    grams: z.number().finite().positive().max(5000).optional(),
    calories: nonNeg(5000),
    protein: nonNeg(300),
    carbs: nonNeg(800),
    fat: nonNeg(300),
    fiber: nonNeg(150).catch(0),
    iron: nonNeg(100).catch(0),
    calcium: nonNeg(3000).catch(0),
    vitaminD: nonNeg(150).catch(0),
    vitaminB12: nonNeg(100).catch(0),
    vitaminC: nonNeg(1500).catch(0),
    zinc: nonNeg(100).catch(0),
  })
  .strict();

export type DetectedFood = z.infer<typeof detectedFoodSchema>;

export type FoodCategory =
  | "roti_bread"
  | "rice_grain"
  | "dal_legume"
  | "sabzi_veg"
  | "dairy_paneer"
  | "eggs_protein"
  | "fruit"
  | "breakfast"
  | "nuts_snacks";

export interface FoodItem {
  id: string;
  name: string;
  aliases: string[];
  category: FoodCategory;
  servingLabel: string;
  servingGrams: number;
  diet: readonly Diet[];
  nutrients: Nutrients;
}

const ALL_DIETS: readonly Diet[] = ["vegetarian", "eggetarian", "non_vegetarian", "vegan", "jain"];
const VEG_DAIRY: readonly Diet[] = ["vegetarian", "eggetarian", "non_vegetarian", "jain"];
const VEG_NO_JAIN: readonly Diet[] = ["vegetarian", "eggetarian", "non_vegetarian", "vegan"];
const VEG_DAIRY_NO_JAIN: readonly Diet[] = ["vegetarian", "eggetarian", "non_vegetarian"];
const EGG_DIETS: readonly Diet[] = ["eggetarian", "non_vegetarian"];
const NON_VEG: readonly Diet[] = ["non_vegetarian"];

const n = (
  calories: number,
  protein: number,
  carbs: number,
  fat: number,
  fiber: number,
  iron: number,
  calcium: number,
  vitaminD: number,
  vitaminB12: number,
  vitaminC: number,
  zinc: number,
): Nutrients => ({ calories, protein, carbs, fat, fiber, iron, calcium, vitaminD, vitaminB12, vitaminC, zinc });

/** Common Indian home meals & everyday foods with approximate per-serving values (ICMR-NIN / IFCT style). */
export const FOOD_DATABASE: FoodItem[] = [
  // Roti & Breads
  { id: "roti_wheat", name: "Whole wheat Roti / Chapati", aliases: ["chapati", "phulka", "roti", "wheat"], category: "roti_bread", servingLabel: "1 roti", servingGrams: 40, diet: ALL_DIETS, nutrients: n(104, 3.1, 18.0, 2.2, 2.6, 1.2, 12, 0, 0, 0, 0.7) },
  { id: "jowar_bhakri", name: "Jowar Bhakri", aliases: ["jowar", "sorghum", "bhakri", "roti"], category: "roti_bread", servingLabel: "1 bhakri", servingGrams: 60, diet: ALL_DIETS, nutrients: n(138, 4.2, 28.0, 1.1, 4.0, 1.8, 15, 0, 0, 0, 0.9) },
  { id: "bajra_roti", name: "Bajra Roti", aliases: ["bajra", "millet", "roti"], category: "roti_bread", servingLabel: "1 roti", servingGrams: 60, diet: ALL_DIETS, nutrients: n(145, 4.5, 27.0, 2.2, 4.2, 3.0, 18, 0, 0, 0, 1.2) },
  { id: "methi_thepla", name: "Methi Thepla", aliases: ["thepla", "methi", "fenugreek", "paratha"], category: "roti_bread", servingLabel: "1 thepla", servingGrams: 45, diet: ALL_DIETS, nutrients: n(125, 3.4, 17.5, 4.5, 2.8, 1.8, 42, 0, 0, 4.5, 0.6) },
  { id: "plain_paratha", name: "Plain Wheat Paratha", aliases: ["paratha", "ghee paratha"], category: "roti_bread", servingLabel: "1 paratha", servingGrams: 70, diet: VEG_DAIRY, nutrients: n(210, 4.5, 26.0, 9.5, 3.0, 1.6, 18, 0, 0, 0, 0.8) },

  // Rice & Grains
  { id: "white_rice", name: "Cooked White Rice", aliases: ["rice", "chawal", "steamed rice", "bhat"], category: "rice_grain", servingLabel: "1 bowl / katori", servingGrams: 150, diet: ALL_DIETS, nutrients: n(195, 4.0, 42.0, 0.4, 0.6, 0.4, 15, 0, 0, 0, 0.7) },
  { id: "brown_rice", name: "Cooked Brown Rice", aliases: ["brown rice", "chawal"], category: "rice_grain", servingLabel: "1 bowl / katori", servingGrams: 150, diet: ALL_DIETS, nutrients: n(168, 3.9, 34.5, 1.4, 2.7, 0.8, 15, 0, 0, 0, 1.0) },
  { id: "moong_khichdi", name: "Moong Dal Khichdi", aliases: ["khichdi", "khichadi", "moong"], category: "rice_grain", servingLabel: "1 bowl / katori", servingGrams: 200, diet: ALL_DIETS, nutrients: n(215, 8.2, 34.0, 5.0, 3.4, 1.6, 30, 0, 0, 1.5, 1.1) },
  { id: "jeera_rice", name: "Jeera Rice", aliases: ["jeera", "rice", "cumin rice"], category: "rice_grain", servingLabel: "1 bowl / katori", servingGrams: 150, diet: VEG_DAIRY, nutrients: n(230, 4.0, 40.0, 5.8, 0.8, 0.6, 16, 0, 0, 0, 0.7) },

  // Dal & Legumes
  { id: "moong_dal", name: "Yellow Moong Dal (cooked)", aliases: ["dal", "moong dal", "yellow dal", "tadka dal"], category: "dal_legume", servingLabel: "1 bowl / katori", servingGrams: 150, diet: ALL_DIETS, nutrients: n(145, 8.4, 20.5, 3.2, 4.5, 1.8, 32, 0, 0, 1.5, 1.0) },
  { id: "toor_dal", name: "Toor / Arhar Dal (cooked)", aliases: ["dal", "toor", "arhar", "sambar"], category: "dal_legume", servingLabel: "1 bowl / katori", servingGrams: 150, diet: ALL_DIETS, nutrients: n(150, 7.6, 22.0, 3.4, 4.8, 1.9, 36, 0, 0, 2.0, 0.9) },
  { id: "chana_dal", name: "Chana Dal (cooked)", aliases: ["chana", "dal", "bengal gram"], category: "dal_legume", servingLabel: "1 bowl / katori", servingGrams: 150, diet: ALL_DIETS, nutrients: n(175, 9.2, 24.5, 4.2, 5.8, 2.2, 40, 0, 0, 2.0, 1.1) },
  { id: "rajma", name: "Rajma Masala", aliases: ["rajma", "kidney beans"], category: "dal_legume", servingLabel: "1 bowl / katori", servingGrams: 160, diet: VEG_NO_JAIN, nutrients: n(210, 9.6, 30.0, 5.5, 7.2, 2.8, 48, 0, 0, 5.0, 1.2) },
  { id: "chole", name: "Chole / Kabuli Chana", aliases: ["chole", "chana masala", "chickpeas"], category: "dal_legume", servingLabel: "1 bowl / katori", servingGrams: 160, diet: VEG_NO_JAIN, nutrients: n(220, 9.4, 31.0, 6.2, 7.4, 2.9, 55, 0, 0, 5.5, 1.3) },
  { id: "sprouted_moong", name: "Sprouted Moong Salad", aliases: ["sprouts", "moong sprouts", "usal"], category: "dal_legume", servingLabel: "1 bowl / katori", servingGrams: 100, diet: ALL_DIETS, nutrients: n(92, 6.8, 15.0, 0.6, 4.0, 1.7, 28, 0, 0, 16.0, 0.9) },
  { id: "soya_chunks", name: "Soya Chunks Sabzi (cooked)", aliases: ["soya", "soybean", "nutrela"], category: "dal_legume", servingLabel: "1 bowl / katori", servingGrams: 120, diet: VEG_NO_JAIN, nutrients: n(165, 17.5, 12.0, 4.8, 4.2, 3.2, 110, 0, 0, 2.5, 1.4) },

  // Sabzi & Vegetables
  { id: "mixed_veg_sabzi", name: "Mixed Veg Sabzi", aliases: ["sabzi", "veg", "mixed veg", "vegetable"], category: "sabzi_veg", servingLabel: "1 bowl / katori", servingGrams: 150, diet: VEG_NO_JAIN, nutrients: n(120, 3.0, 14.0, 5.5, 4.2, 1.2, 48, 0, 0, 18.0, 0.5) },
  { id: "bhindi_sabzi", name: "Bhindi (Okra) Sabzi", aliases: ["bhindi", "okra", "ladyfinger", "sabzi"], category: "sabzi_veg", servingLabel: "1 bowl / katori", servingGrams: 130, diet: ALL_DIETS, nutrients: n(110, 2.5, 11.5, 5.8, 4.0, 0.9, 95, 0, 0, 22.0, 0.6) },
  { id: "palak_sabzi", name: "Palak (Spinach) Sabzi", aliases: ["palak", "spinach", "saag", "sabzi"], category: "sabzi_veg", servingLabel: "1 bowl / katori", servingGrams: 150, diet: ALL_DIETS, nutrients: n(98, 4.2, 8.0, 5.4, 3.6, 3.6, 130, 0, 0, 24.0, 0.8) },
  { id: "aloo_gobhi", name: "Aloo Gobhi Sabzi", aliases: ["aloo", "gobhi", "cauliflower", "potato", "sabzi"], category: "sabzi_veg", servingLabel: "1 bowl / katori", servingGrams: 150, diet: VEG_NO_JAIN, nutrients: n(145, 3.2, 19.0, 6.2, 3.4, 1.0, 34, 0, 0, 32.0, 0.5) },
  { id: "lauki_sabzi", name: "Lauki / Bottle Gourd Sabzi", aliases: ["lauki", "doodhi", "bottle gourd", "sabzi"], category: "sabzi_veg", servingLabel: "1 bowl / katori", servingGrams: 150, diet: ALL_DIETS, nutrients: n(78, 1.6, 8.5, 4.2, 2.2, 0.6, 30, 0, 0, 12.0, 0.4) },

  // Dairy & Paneer
  { id: "paneer_raw", name: "Paneer (fresh cottage cheese)", aliases: ["paneer", "cottage cheese"], category: "dairy_paneer", servingLabel: "100 g", servingGrams: 100, diet: VEG_DAIRY, nutrients: n(265, 18.3, 3.4, 20.8, 0, 0.3, 480, 0.6, 0.8, 0, 2.2) },
  { id: "palak_paneer", name: "Palak Paneer", aliases: ["palak", "paneer", "spinach paneer"], category: "dairy_paneer", servingLabel: "1 bowl / katori", servingGrams: 160, diet: VEG_DAIRY, nutrients: n(225, 11.8, 9.0, 15.8, 3.0, 2.6, 310, 0.3, 0.4, 16.0, 1.4) },
  { id: "paneer_bhurji", name: "Paneer Bhurji", aliases: ["paneer", "bhurji"], category: "dairy_paneer", servingLabel: "1 bowl / katori", servingGrams: 130, diet: VEG_DAIRY, nutrients: n(245, 14.5, 5.5, 18.2, 1.0, 0.6, 340, 0.4, 0.6, 8.0, 1.6) },
  { id: "curd_dahi", name: "Plain Curd / Dahi", aliases: ["curd", "dahi", "yogurt", "raita"], category: "dairy_paneer", servingLabel: "1 bowl / katori", servingGrams: 150, diet: VEG_DAIRY, nutrients: n(98, 5.2, 6.8, 5.4, 0, 0.2, 195, 0.2, 0.6, 1.0, 0.8) },
  { id: "chaas", name: "Chaas / Buttermilk", aliases: ["chaas", "buttermilk", "lassi"], category: "dairy_paneer", servingLabel: "1 glass / cup", servingGrams: 200, diet: VEG_DAIRY, nutrients: n(48, 2.6, 3.6, 2.4, 0, 0.1, 120, 0.1, 0.3, 0.5, 0.4) },
  { id: "toned_milk", name: "Toned Milk", aliases: ["milk", "doodh", "chai milk"], category: "dairy_paneer", servingLabel: "1 cup", servingGrams: 200, diet: VEG_DAIRY, nutrients: n(118, 6.2, 9.8, 6.0, 0, 0.1, 240, 2.0, 0.9, 1.0, 0.8) },
  { id: "tofu", name: "Tofu (firm)", aliases: ["tofu", "soy curd", "bean curd"], category: "dal_legume", servingLabel: "100 g", servingGrams: 100, diet: ALL_DIETS, nutrients: n(144, 15.8, 3.2, 8.7, 2.3, 2.7, 350, 0, 0, 0.2, 1.6) },

  // Breakfast Classics
  { id: "poha", name: "Kanda / Veg Poha", aliases: ["poha", "flattened rice", "aval"], category: "breakfast", servingLabel: "1 bowl / plate", servingGrams: 160, diet: VEG_NO_JAIN, nutrients: n(215, 4.8, 35.0, 6.2, 2.8, 2.8, 26, 0, 0, 10.0, 0.8) },
  { id: "upma", name: "Rava / Suji Upma", aliases: ["upma", "suji", "rava"], category: "breakfast", servingLabel: "1 bowl / katori", servingGrams: 160, diet: ALL_DIETS, nutrients: n(205, 5.2, 31.0, 6.5, 2.4, 1.0, 22, 0, 0, 5.0, 0.7) },
  { id: "idli", name: "Idli (steamed)", aliases: ["idli", "rice cake"], category: "breakfast", servingLabel: "2 pieces", servingGrams: 120, diet: ALL_DIETS, nutrients: n(136, 4.4, 27.6, 0.8, 1.4, 0.9, 24, 0, 0, 0, 0.6) },
  { id: "dosa_plain", name: "Plain Dosa", aliases: ["dosa", "sada dosa"], category: "breakfast", servingLabel: "1 dosa", servingGrams: 110, diet: ALL_DIETS, nutrients: n(168, 4.2, 28.0, 4.2, 1.5, 1.0, 24, 0, 0, 0, 0.6) },
  { id: "besan_chilla", name: "Besan Chilla", aliases: ["chilla", "cheela", "besan", "moong chilla"], category: "breakfast", servingLabel: "1 chilla", servingGrams: 90, diet: ALL_DIETS, nutrients: n(170, 8.8, 20.5, 5.8, 4.2, 2.1, 38, 0, 0, 4.5, 1.1) },

  // Eggs & Non-Veg Proteins
  { id: "boiled_egg", name: "Boiled Egg (whole)", aliases: ["egg", "anda", "boiled egg"], category: "eggs_protein", servingLabel: "1 piece", servingGrams: 50, diet: EGG_DIETS, nutrients: n(78, 6.3, 0.6, 5.3, 0, 0.9, 28, 1.1, 0.6, 0, 0.6) },
  { id: "omelette_2egg", name: "Egg Omelette (2 eggs)", aliases: ["omelette", "omlette", "egg"], category: "eggs_protein", servingLabel: "1 omelette (2 eggs)", servingGrams: 115, diet: EGG_DIETS, nutrients: n(195, 12.8, 1.6, 15.2, 0.2, 1.8, 56, 2.2, 1.2, 3.0, 1.2) },
  { id: "grilled_chicken", name: "Grilled Chicken Breast", aliases: ["chicken", "murgh", "chicken breast"], category: "eggs_protein", servingLabel: "100 g", servingGrams: 100, diet: NON_VEG, nutrients: n(165, 31.0, 0, 3.6, 0, 1.0, 15, 0.1, 0.3, 0, 1.0) },
  { id: "fish_curry", name: "Home-style Fish Curry (Rohu)", aliases: ["fish", "machli", "curry", "rohu"], category: "eggs_protein", servingLabel: "1 bowl / katori", servingGrams: 150, diet: NON_VEG, nutrients: n(185, 19.5, 4.5, 9.8, 0.8, 1.2, 120, 3.8, 2.4, 4.0, 0.9) },

  // Fruits
  { id: "banana", name: "Banana", aliases: ["banana", "kela", "fruit"], category: "fruit", servingLabel: "1 medium piece", servingGrams: 100, diet: ALL_DIETS, nutrients: n(96, 1.2, 23.0, 0.3, 2.6, 0.3, 6, 0, 0, 8.7, 0.2) },
  { id: "apple", name: "Apple", aliases: ["apple", "seb", "fruit"], category: "fruit", servingLabel: "1 medium piece", servingGrams: 150, diet: ALL_DIETS, nutrients: n(78, 0.4, 20.6, 0.2, 3.6, 0.2, 9, 0, 0, 7.0, 0.1) },
  { id: "orange", name: "Orange / Mosambi", aliases: ["orange", "santra", "mosambi", "citrus"], category: "fruit", servingLabel: "1 medium piece", servingGrams: 130, diet: ALL_DIETS, nutrients: n(62, 1.2, 15.4, 0.2, 3.1, 0.2, 52, 0, 0, 68.0, 0.1) },
  { id: "guava", name: "Guava (Amrood)", aliases: ["guava", "amrood", "peru", "fruit"], category: "fruit", servingLabel: "1 medium piece", servingGrams: 100, diet: ALL_DIETS, nutrients: n(68, 2.6, 14.3, 1.0, 5.4, 0.3, 18, 0, 0, 228.0, 0.2) },
  { id: "amla", name: "Amla (Indian Gooseberry)", aliases: ["amla", "gooseberry"], category: "fruit", servingLabel: "1 piece", servingGrams: 30, diet: ALL_DIETS, nutrients: n(13, 0.2, 3.1, 0.1, 1.3, 0.4, 15, 0, 0, 145.0, 0.1) },

  // Nuts & Healthy Snacks
  { id: "roasted_chana", name: "Roasted Chana (Bhuna Chana)", aliases: ["chana", "roasted chana", "snack"], category: "nuts_snacks", servingLabel: "1 handful (30 g)", servingGrams: 30, diet: ALL_DIETS, nutrients: n(110, 6.2, 17.5, 1.6, 5.0, 1.6, 20, 0, 0, 0.5, 0.9) },
  { id: "almonds", name: "Almonds (Badam)", aliases: ["almonds", "badam", "nuts"], category: "nuts_snacks", servingLabel: "10 pieces (12 g)", servingGrams: 12, diet: ALL_DIETS, nutrients: n(70, 2.5, 2.6, 6.0, 1.5, 0.5, 32, 0, 0, 0, 0.4) },
  { id: "peanuts", name: "Roasted Peanuts (Singdana)", aliases: ["peanuts", "singdana", "moongphali", "nuts"], category: "nuts_snacks", servingLabel: "1 handful (30 g)", servingGrams: 30, diet: ALL_DIETS, nutrients: n(170, 7.6, 5.2, 14.2, 2.5, 0.9, 27, 0, 0, 0, 1.0) },
];

export const CATEGORY_LABEL: Record<FoodCategory, string> = {
  roti_bread: "Roti & Breads",
  rice_grain: "Rice & Grains",
  dal_legume: "Dal & Legumes",
  sabzi_veg: "Sabzi & Veg",
  dairy_paneer: "Dairy & Paneer",
  eggs_protein: "Eggs & Protein",
  fruit: "Fruits",
  breakfast: "Breakfast",
  nuts_snacks: "Nuts & Snacks",
};

const roundBy = (value: number, decimals: number) => {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
};

/** Multiplies every nutrient cleanly by a serving multiplier (e.g. 0.5, 1.5, 2). */
export function scaleNutrients(base: Nutrients, multiplier: number): Nutrients {
  const m = Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 0;
  return {
    calories: roundBy(base.calories * m, 0),
    protein: roundBy(base.protein * m, 1),
    carbs: roundBy(base.carbs * m, 1),
    fat: roundBy(base.fat * m, 1),
    fiber: roundBy(base.fiber * m, 1),
    iron: roundBy(base.iron * m, 1),
    calcium: roundBy(base.calcium * m, 0),
    vitaminD: roundBy(base.vitaminD * m, 1),
    vitaminB12: roundBy(base.vitaminB12 * m, 2),
    vitaminC: roundBy(base.vitaminC * m, 1),
    zinc: roundBy(base.zinc * m, 1),
  };
}

export function nutrientsForFood(food: FoodItem, mode: "servings" | "grams", amount: number): Nutrients {
  const mult = mode === "grams" ? amount / Math.max(1, food.servingGrams) : amount;
  return scaleNutrients(food.nutrients, mult);
}

export function sumNutrients(items: readonly { nutrients: Nutrients }[]): Nutrients {
  const total: Nutrients = { ...ZERO_NUTRIENTS };
  for (const item of items) {
    for (const k of NUTRIENT_KEYS) total[k] += item.nutrients[k];
  }
  return scaleNutrients(total, 1);
}

export function searchFoods(query: string, diet?: Diet | null): FoodItem[] {
  const q = query.trim().toLowerCase();
  const base = diet ? FOOD_DATABASE.filter((f) => f.diet.includes(diet)) : FOOD_DATABASE;
  if (!q) return base;
  return base.filter(
    (f) =>
      f.name.toLowerCase().includes(q) ||
      f.aliases.some((a) => a.toLowerCase().includes(q)) ||
      CATEGORY_LABEL[f.category].toLowerCase().includes(q),
  );
}

export function buildCalorieLog(input: CalorieLogInput): CalorieLog {
  return { ...input, totals: sumNutrients(input.items) };
}

export function summarizeByMeal(logs: readonly CalorieLog[], date: string) {
  const forDay = logs.filter((l) => l.date === date);
  const byMeal = Object.fromEntries(
    MEAL_TYPES.map((meal) => {
      const mealLogs = forDay.filter((l) => l.mealType === meal);
      return [meal, { logs: mealLogs, totals: sumNutrients(mealLogs.flatMap((l) => l.items)) }];
    }),
  ) as Record<MealType, { logs: CalorieLog[]; totals: Nutrients }>;
  const totals = sumNutrients(forDay.flatMap((l) => l.items));
  return { date, logs: forDay, byMeal, totals };
}

/** Shifts a yyyy-MM-dd civil date by `delta` days. */
export function shiftCivilDate(date: string, delta: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + delta));
  return dt.toISOString().slice(0, 10);
}

/** Returns the rolling N-day average intake across days that actually have logged meals. */
export function rollingAverageNutrients(
  logs: readonly CalorieLog[],
  endDate: string,
  days = 7,
): { average: Nutrients; loggedDays: number; totalDays: number } {
  const startDate = shiftCivilDate(endDate, -(days - 1));
  const inWindow = logs.filter((l) => l.date >= startDate && l.date <= endDate);
  const activeDates = new Set(inWindow.map((l) => l.date));
  const loggedDays = activeDates.size;
  if (loggedDays === 0) return { average: { ...ZERO_NUTRIENTS }, loggedDays: 0, totalDays: days };
  const summed = sumNutrients(inWindow.flatMap((l) => l.items));
  return { average: scaleNutrients(summed, 1 / loggedDays), loggedDays, totalDays: days };
}

/** ICMR-NIN 2020 adult reference daily intake baselines (male, female, general fallback). */
export function rdaFor(sex?: Sex | "other" | null): Nutrients {
  if (sex === "male") {
    return { calories: 2110, protein: 54, carbs: 130, fat: 55, fiber: 32, iron: 19, calcium: 1000, vitaminD: 15, vitaminB12: 2.2, vitaminC: 80, zinc: 17 };
  }
  if (sex === "female") {
    return { calories: 1660, protein: 46, carbs: 130, fat: 45, fiber: 25, iron: 29, calcium: 1000, vitaminD: 15, vitaminB12: 2.2, vitaminC: 65, zinc: 13.2 };
  }
  return { calories: 1900, protein: 50, carbs: 130, fat: 50, fiber: 28, iron: 24, calcium: 1000, vitaminD: 15, vitaminB12: 2.2, vitaminC: 72, zinc: 15 };
}

export type GapStatus = "adequate" | "low" | "risk";

export const GAP_STATUS_LABEL: Record<GapStatus, string> = {
  adequate: "Adequate",
  low: "Low Intake",
  risk: "Deficiency Risk",
};

export interface NutrientGap {
  key: GapNutrientKey;
  label: string;
  unit: string;
  intake: number;
  rda: number;
  percent: number;
  status: GapStatus;
  suggestion: string;
}

function foodSuggestion(key: GapNutrientKey, diet?: Diet | null): string {
  const effective: Diet = diet ?? "vegetarian";
  switch (key) {
    case "protein":
      if (effective === "vegan") return "Add soya chunks, moong/chana dal, tofu, roasted chana, or sprouted moong at each meal.";
      if (effective === "jain") return "Include paneer, dal, curd, roasted chana, or tofu alongside your bhakri or roti.";
      if (effective === "eggetarian") return "Pair dal or paneer with boiled eggs, besan chilla, or roasted chana.";
      if (effective === "non_vegetarian") return "Add dal, eggs, grilled chicken, fish, paneer, or curd to balance daily protein.";
      return "Add dal, paneer, curd, soya chunks, besan chilla, or sprouted moong across meals.";
    case "fiber":
      return "Swap white rice for brown rice or jowar/bajra roti, and add a bowl of sprouts, bhindi, or guava daily.";
    case "iron":
      return "Pair iron-rich palak, rajma, bajra, or chana dal with vitamin C sources like amla, lemon juice, or orange to boost absorption.";
    case "calcium":
      if (effective === "vegan") return "Include tofu, ragi/bajra roti, leafy greens (palak), and sesame or almonds.";
      return "Add a bowl of curd, toned milk, paneer, chaas, or palak sabzi each day.";
    case "vitaminD":
      if (effective === "vegan") return "Safe morning sunlight is the primary natural source; discuss fortified foods or supplements with a doctor if low.";
      if (effective === "eggetarian" || effective === "non_vegetarian") return "Get regular morning sunlight and include fortified milk, eggs, or fish (where allowed).";
      return "Get regular morning sunlight and include toned/fortified milk, curd, or paneer.";
    case "vitaminB12":
      if (effective === "vegan") return "Plant foods rarely supply B12 naturally — consider fortified foods and check levels with your doctor.";
      if (effective === "eggetarian" || effective === "non_vegetarian") return "Include milk, curd, paneer, eggs, or fish regularly; confirm with a blood test if persistently low.";
      return "Include milk, curd, chaas, and paneer daily; vegetarian diets often benefit from checking B12 with a doctor.";
    case "vitaminC":
      return "Add fresh amla, guava, orange/mosambi, or squeeze lemon over dal and sprouted moong.";
    case "zinc":
      if (effective === "vegan") return "Include roasted chana, peanuts, rajma, chole, tofu, and bajra roti.";
      return "Add peanuts, almonds, roasted chana, paneer, dal, or curd to support daily zinc intake.";
  }
}

export function analyzeDietGaps(
  totals: Nutrients,
  sex?: Sex | "other" | null,
  diet?: Diet | null,
): NutrientGap[] {
  const rda = rdaFor(sex);
  return GAP_NUTRIENT_KEYS.map((key) => {
    const intake = totals[key];
    const target = rda[key];
    const percent = target > 0 ? Math.round((intake / target) * 100) : 0;
    const status: GapStatus = percent >= 80 ? "adequate" : percent >= 50 ? "low" : "risk";
    return {
      key,
      label: NUTRIENT_META[key].label,
      unit: NUTRIENT_META[key].unit,
      intake,
      rda: target,
      percent,
      status,
      suggestion: foodSuggestion(key, diet),
    };
  });
}

/** Short summary injected into KayaSaiyam AI background context so answers know logged diet patterns. */
export function calorieAiSummary(
  logs: readonly CalorieLog[],
  today: string,
  sex?: Sex | "other" | null,
  diet?: Diet | null,
): string {
  const day = summarizeByMeal(logs, today);
  const week = rollingAverageNutrients(logs, today, 7);
  if (week.loggedDays === 0) return "";
  const gaps = analyzeDietGaps(week.average, sex, diet).filter((g) => g.status !== "adequate");
  const gapText = gaps.length
    ? gaps.map((g) => `${g.label} ${g.intake}/${g.rda} ${g.unit} (${g.percent}%, ${GAP_STATUS_LABEL[g.status]})`).join("; ")
    : "No major gaps across tracked micronutrients";
  return `Logged nutrition (7-day rolling avg across ${week.loggedDays} logged day${week.loggedDays === 1 ? "" : "s"}): ${week.average.calories} kcal, protein ${week.average.protein} g, carbs ${week.average.carbs} g, fat ${week.average.fat} g, fiber ${week.average.fiber} g. Today (${today}): ${day.totals.calories} kcal across ${day.logs.length} meal log(s). Potential intake gaps vs ICMR-NIN RDA: ${gapText}. (${CALORIE_DISCLAIMER})`;
}
