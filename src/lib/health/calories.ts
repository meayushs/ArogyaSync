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
  | "street_chaat"
  | "indo_chinese"
  | "global_fast"
  | "sweets"
  | "beverages"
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
  { id: "walnuts", name: "Walnuts (Akhrot)", aliases: ["walnut", "akhrot", "nuts"], category: "nuts_snacks", servingLabel: "7 halves (14 g)", servingGrams: 14, diet: ALL_DIETS, nutrients: n(92, 2.1, 1.9, 9.1, 0.9, 0.4, 14, 0, 0, 0.2, 0.4) },
  { id: "cashews", name: "Cashews (Kaju)", aliases: ["cashew", "kaju", "nuts"], category: "nuts_snacks", servingLabel: "10 pieces (16 g)", servingGrams: 16, diet: ALL_DIETS, nutrients: n(89, 2.9, 4.8, 7.0, 0.5, 1.1, 6, 0, 0, 0, 0.9) },
  { id: "pistachios", name: "Pistachios (Pista)", aliases: ["pistachio", "pista", "nuts"], category: "nuts_snacks", servingLabel: "20 pieces (15 g)", servingGrams: 15, diet: ALL_DIETS, nutrients: n(84, 3.0, 4.1, 6.8, 1.6, 0.6, 16, 0, 0, 0.8, 0.3) },
  { id: "dates", name: "Dates (Khajoor)", aliases: ["date", "khajoor", "dry fruit"], category: "nuts_snacks", servingLabel: "2 pieces (16 g)", servingGrams: 16, diet: ALL_DIETS, nutrients: n(45, 0.4, 12.0, 0, 1.2, 0.2, 10, 0, 0, 0, 0.1) },
  { id: "raisins", name: "Raisins (Kishmish)", aliases: ["raisin", "kishmish", "dry fruit"], category: "nuts_snacks", servingLabel: "1 tbsp (15 g)", servingGrams: 15, diet: ALL_DIETS, nutrients: n(45, 0.5, 11.9, 0.1, 0.6, 0.3, 8, 0, 0, 0.3, 0.1) },
  { id: "makhana", name: "Roasted Makhana (Fox Nuts)", aliases: ["makhana", "fox nuts", "lotus seeds", "snack"], category: "nuts_snacks", servingLabel: "1 bowl (25 g)", servingGrams: 25, diet: ALL_DIETS, nutrients: n(88, 2.4, 19.0, 0.3, 1.8, 0.4, 15, 0, 0, 0, 0.3) },
  { id: "popcorn", name: "Popcorn (salted)", aliases: ["popcorn", "corn", "snack"], category: "nuts_snacks", servingLabel: "1 large bowl (30 g)", servingGrams: 30, diet: ALL_DIETS, nutrients: n(130, 3.2, 19.5, 4.8, 3.8, 0.9, 3, 0, 0, 0, 0.8) },
  { id: "potato_chips", name: "Potato Chips / Wafers", aliases: ["chips", "wafers", "lays", "crisps"], category: "nuts_snacks", servingLabel: "1 small packet (30 g)", servingGrams: 30, diet: VEG_NO_JAIN, nutrients: n(162, 2.0, 15.8, 10.2, 1.2, 0.5, 7, 0, 0, 5.0, 0.3) },

  // Indian Street Food & Chaat
  { id: "vada_pav", name: "Vada Pav", aliases: ["vadapav", "wada pav", "wadapav", "batata vada", "mumbai street food"], category: "street_chaat", servingLabel: "1 piece", servingGrams: 130, diet: VEG_NO_JAIN, nutrients: n(290, 6.2, 39.0, 12.2, 3.4, 1.6, 36, 0, 0, 8.0, 0.6) },
  { id: "samosa", name: "Punjabi Samosa", aliases: ["samosa", "aloo samosa", "singhara", "chat", "chaat"], category: "street_chaat", servingLabel: "1 piece", servingGrams: 100, diet: VEG_NO_JAIN, nutrients: n(262, 4.6, 32.0, 13.0, 2.8, 1.4, 24, 0, 0, 6.0, 0.5) },
  { id: "samosa_chaat", name: "Samosa Chaat", aliases: ["samosa chat", "samosa chaat", "chaat", "chat"], category: "street_chaat", servingLabel: "1 plate", servingGrams: 220, diet: VEG_DAIRY_NO_JAIN, nutrients: n(385, 8.4, 48.0, 17.5, 5.4, 2.3, 88, 0.1, 0.2, 12.0, 0.9) },
  { id: "pani_puri", name: "Pani Puri / Golgappe", aliases: ["panipuri", "pani puri", "golgappa", "golgappe", "puchka", "phuchka", "chaat", "chat"], category: "street_chaat", servingLabel: "6 pieces (1 plate)", servingGrams: 120, diet: VEG_NO_JAIN, nutrients: n(180, 3.4, 28.0, 6.2, 2.6, 1.4, 22, 0, 0, 10.0, 0.5) },
  { id: "bhel_puri", name: "Bhel Puri", aliases: ["bhelpuri", "bhel", "bhel puri", "chaat", "chat"], category: "street_chaat", servingLabel: "1 plate", servingGrams: 150, diet: VEG_NO_JAIN, nutrients: n(245, 5.2, 38.0, 8.2, 3.8, 1.9, 32, 0, 0, 14.0, 0.8) },
  { id: "sev_puri", name: "Sev Puri", aliases: ["sevpuri", "sev puri", "chaat", "chat"], category: "street_chaat", servingLabel: "6 pieces (1 plate)", servingGrams: 150, diet: VEG_NO_JAIN, nutrients: n(295, 5.8, 35.0, 14.5, 3.2, 1.6, 28, 0, 0, 12.0, 0.6) },
  { id: "dahi_puri", name: "Dahi Puri", aliases: ["dahipuri", "dahi puri", "dahi batata puri", "chaat", "chat"], category: "street_chaat", servingLabel: "6 pieces (1 plate)", servingGrams: 170, diet: VEG_DAIRY_NO_JAIN, nutrients: n(310, 7.6, 39.0, 13.8, 3.0, 1.6, 115, 0.1, 0.3, 10.0, 0.8) },
  { id: "papdi_chaat", name: "Papdi Chaat / Dahi Bhalla", aliases: ["papdi chat", "papdi chaat", "dahi bhalla", "chaat", "chat"], category: "street_chaat", servingLabel: "1 plate", servingGrams: 200, diet: VEG_DAIRY_NO_JAIN, nutrients: n(340, 8.8, 44.0, 14.2, 4.0, 2.0, 135, 0.1, 0.3, 11.0, 0.9) },
  { id: "aloo_tikki_chaat", name: "Aloo Tikki Chaat", aliases: ["aloo tikki", "tikki chat", "tikki chaat", "chaat", "chat"], category: "street_chaat", servingLabel: "1 plate (2 tikkis)", servingGrams: 200, diet: VEG_DAIRY_NO_JAIN, nutrients: n(355, 7.0, 46.0, 16.0, 4.8, 2.1, 90, 0.1, 0.2, 14.0, 0.8) },
  { id: "pav_bhaji", name: "Pav Bhaji (with butter)", aliases: ["pavbhaji", "pav bhaji", "pao bhaji", "bhaji pav", "street food"], category: "street_chaat", servingLabel: "1 plate (2 pav)", servingGrams: 300, diet: VEG_DAIRY_NO_JAIN, nutrients: n(420, 9.8, 56.0, 17.5, 6.2, 2.5, 68, 0.1, 0.1, 28.0, 1.0) },
  { id: "dabeli", name: "Kutchi Dabeli", aliases: ["dabeli", "kutchi dabeli", "street food", "chaat", "chat"], category: "street_chaat", servingLabel: "1 piece", servingGrams: 130, diet: VEG_NO_JAIN, nutrients: n(275, 5.6, 40.0, 10.5, 3.2, 1.5, 30, 0, 0, 9.0, 0.6) },
  { id: "misal_pav", name: "Misal Pav", aliases: ["misal", "misal pav", "usals", "street food"], category: "street_chaat", servingLabel: "1 plate (2 pav)", servingGrams: 320, diet: VEG_NO_JAIN, nutrients: n(455, 13.5, 62.0, 17.0, 7.8, 3.4, 58, 0, 0, 14.0, 1.5) },
  { id: "ragda_pattice", name: "Ragda Pattice", aliases: ["ragda", "ragda patties", "ragda pattice", "chaat", "chat"], category: "street_chaat", servingLabel: "1 plate", servingGrams: 220, diet: VEG_NO_JAIN, nutrients: n(320, 8.6, 46.0, 11.2, 6.4, 2.6, 42, 0, 0, 11.0, 1.1) },
  { id: "kachori", name: "Kachori (Dal / Pyaaz)", aliases: ["kachori", "pyaz kachori", "khasta kachori", "dal kachori"], category: "street_chaat", servingLabel: "1 piece", servingGrams: 90, diet: VEG_NO_JAIN, nutrients: n(295, 5.4, 30.0, 17.2, 2.8, 1.7, 25, 0, 0, 2.0, 0.7) },
  { id: "pakora", name: "Pakora / Bhajiya (Kanda / Mix)", aliases: ["pakora", "pakoda", "bhajiya", "bhaji", "fritter", "pyaz pakora"], category: "street_chaat", servingLabel: "1 plate (5 pieces)", servingGrams: 100, diet: VEG_NO_JAIN, nutrients: n(285, 6.4, 26.0, 17.5, 3.2, 1.9, 34, 0, 0, 6.0, 0.9) },
  { id: "bread_pakora", name: "Bread Pakora (stuffed)", aliases: ["bread pakora", "bread pakoda"], category: "street_chaat", servingLabel: "1 piece", servingGrams: 120, diet: VEG_NO_JAIN, nutrients: n(310, 6.8, 34.0, 16.5, 2.6, 1.6, 38, 0, 0, 5.0, 0.7) },
  { id: "dhokla", name: "Khaman Dhokla", aliases: ["dhokla", "khaman", "gujarati snack"], category: "street_chaat", servingLabel: "2 pieces (100 g)", servingGrams: 100, diet: ALL_DIETS, nutrients: n(160, 5.8, 24.0, 4.5, 2.8, 1.6, 32, 0, 0, 3.5, 0.8) },
  { id: "khandvi", name: "Khandvi", aliases: ["khandvi", "gujarati snack"], category: "street_chaat", servingLabel: "4 rolls (100 g)", servingGrams: 100, diet: VEG_DAIRY, nutrients: n(145, 5.6, 17.0, 6.0, 2.0, 1.2, 72, 0.1, 0.2, 2.0, 0.7) },
  { id: "chole_bhature", name: "Chole Bhature", aliases: ["chole bhature", "chana bhatura", "bhature", "punjabi"], category: "street_chaat", servingLabel: "1 plate (2 bhature)", servingGrams: 340, diet: VEG_NO_JAIN, nutrients: n(590, 14.5, 72.0, 27.0, 8.2, 3.8, 95, 0, 0, 8.0, 1.7) },
  { id: "veg_frankie", name: "Veg Frankie / Kathi Roll", aliases: ["frankie", "kathi roll", "veg roll", "wrap"], category: "street_chaat", servingLabel: "1 roll", servingGrams: 180, diet: VEG_NO_JAIN, nutrients: n(315, 7.8, 42.0, 12.8, 4.2, 1.8, 44, 0, 0, 10.0, 0.8) },
  { id: "egg_roll", name: "Egg Kathi Roll", aliases: ["egg roll", "anda roll", "kathi roll"], category: "street_chaat", servingLabel: "1 roll", servingGrams: 200, diet: EGG_DIETS, nutrients: n(365, 13.5, 39.0, 17.0, 3.0, 2.2, 68, 1.1, 0.6, 6.0, 1.2) },
  { id: "bun_maska", name: "Bun Maska", aliases: ["bun maska", "irani cafe", "butter bun"], category: "street_chaat", servingLabel: "1 bun", servingGrams: 85, diet: VEG_DAIRY, nutrients: n(285, 5.5, 34.0, 14.2, 1.4, 1.0, 28, 0.1, 0.1, 0, 0.4) },

  // Additional Indian Meals, South Indian & Mughlai
  { id: "masala_dosa", name: "Masala Dosa", aliases: ["masala dosa", "dosa", "south indian"], category: "breakfast", servingLabel: "1 dosa", servingGrams: 200, diet: VEG_NO_JAIN, nutrients: n(345, 7.2, 52.0, 12.0, 4.0, 1.9, 36, 0, 0, 8.0, 0.9) },
  { id: "uttapam", name: "Onion Tomato Uttapam", aliases: ["uttapam", "oothappam", "south indian"], category: "breakfast", servingLabel: "1 uttapam", servingGrams: 150, diet: VEG_NO_JAIN, nutrients: n(210, 5.4, 34.0, 5.8, 2.6, 1.3, 30, 0, 0, 9.0, 0.7) },
  { id: "medu_vada", name: "Medu Vada", aliases: ["medu vada", "vada", "uzhunnu vada", "south indian"], category: "breakfast", servingLabel: "2 pieces", servingGrams: 110, diet: ALL_DIETS, nutrients: n(285, 8.4, 28.0, 15.5, 3.6, 1.8, 42, 0, 0, 0, 1.0) },
  { id: "sambar", name: "Sambar (South Indian)", aliases: ["sambar", "sambhar", "dal"], category: "dal_legume", servingLabel: "1 bowl / katori", servingGrams: 180, diet: VEG_NO_JAIN, nutrients: n(115, 5.2, 16.5, 3.2, 4.0, 1.5, 42, 0, 0, 8.0, 0.6) },
  { id: "curd_rice", name: "Curd Rice (Thayir Sadam)", aliases: ["curd rice", "dahi chawal", "thayir sadam"], category: "rice_grain", servingLabel: "1 bowl / katori", servingGrams: 200, diet: VEG_DAIRY, nutrients: n(215, 6.4, 33.0, 6.2, 1.0, 0.6, 130, 0.1, 0.4, 2.0, 0.8) },
  { id: "lemon_rice", name: "Lemon Rice", aliases: ["lemon rice", "chitranna"], category: "rice_grain", servingLabel: "1 bowl / katori", servingGrams: 180, diet: ALL_DIETS, nutrients: n(245, 4.8, 39.0, 7.6, 1.8, 0.9, 24, 0, 0, 12.0, 0.7) },
  { id: "veg_biryani", name: "Veg Biryani", aliases: ["veg biryani", "biryani", "vegetable biryani"], category: "rice_grain", servingLabel: "1 plate", servingGrams: 250, diet: VEG_NO_JAIN, nutrients: n(340, 7.2, 52.0, 11.4, 4.2, 1.9, 54, 0, 0, 9.0, 1.0) },
  { id: "paneer_biryani", name: "Paneer Biryani", aliases: ["paneer biryani", "biryani"], category: "rice_grain", servingLabel: "1 plate", servingGrams: 270, diet: VEG_DAIRY_NO_JAIN, nutrients: n(430, 15.2, 50.0, 18.5, 3.2, 1.6, 220, 0.3, 0.4, 7.0, 1.8) },
  { id: "egg_biryani", name: "Egg Biryani", aliases: ["egg biryani", "anda biryani", "biryani"], category: "rice_grain", servingLabel: "1 plate", servingGrams: 270, diet: EGG_DIETS, nutrients: n(410, 14.0, 52.0, 16.0, 2.4, 2.0, 52, 1.1, 0.6, 5.0, 1.3) },
  { id: "chicken_biryani", name: "Chicken Biryani (Hyderabadi)", aliases: ["chicken biryani", "biryani", "dum biryani"], category: "rice_grain", servingLabel: "1 plate", servingGrams: 280, diet: NON_VEG, nutrients: n(460, 22.0, 52.0, 18.0, 2.6, 2.0, 48, 0.1, 0.3, 6.0, 1.6) },
  { id: "dal_makhani", name: "Dal Makhani", aliases: ["dal makhani", "black dal", "makhni", "dal"], category: "dal_legume", servingLabel: "1 bowl / katori", servingGrams: 180, diet: VEG_DAIRY_NO_JAIN, nutrients: n(275, 9.6, 26.0, 14.8, 6.0, 2.6, 86, 0.2, 0.2, 3.0, 1.2) },
  { id: "butter_chicken", name: "Butter Chicken (Murgh Makhani)", aliases: ["butter chicken", "murgh makhani", "chicken curry"], category: "eggs_protein", servingLabel: "1 bowl / katori", servingGrams: 200, diet: NON_VEG, nutrients: n(385, 24.0, 12.0, 27.0, 1.8, 1.6, 68, 0.2, 0.3, 8.0, 1.4) },
  { id: "kadai_paneer", name: "Kadai / Shahi Paneer", aliases: ["kadai paneer", "shahi paneer", "paneer butter masala", "paneer"], category: "dairy_paneer", servingLabel: "1 bowl / katori", servingGrams: 180, diet: VEG_DAIRY_NO_JAIN, nutrients: n(310, 13.5, 11.0, 23.8, 2.4, 1.0, 320, 0.4, 0.5, 14.0, 1.6) },
  { id: "paneer_tikka", name: "Paneer Tikka", aliases: ["paneer tikka", "tikka", "paneer"], category: "dairy_paneer", servingLabel: "6 pieces (150 g)", servingGrams: 150, diet: VEG_DAIRY_NO_JAIN, nutrients: n(295, 19.0, 7.5, 21.0, 1.6, 0.9, 410, 0.5, 0.7, 15.0, 2.0) },
  { id: "butter_naan", name: "Butter Naan", aliases: ["naan", "butter naan", "garlic naan", "roti"], category: "roti_bread", servingLabel: "1 naan", servingGrams: 95, diet: VEG_DAIRY, nutrients: n(285, 7.5, 42.0, 9.6, 2.0, 1.5, 38, 0.1, 0.1, 0, 0.7) },
  { id: "tandoori_roti", name: "Tandoori Roti", aliases: ["tandoori roti", "roti", "tandoori"], category: "roti_bread", servingLabel: "1 roti", servingGrams: 55, diet: ALL_DIETS, nutrients: n(132, 4.0, 24.5, 1.8, 3.0, 1.5, 18, 0, 0, 0, 0.8) },
  { id: "aloo_paratha", name: "Aloo Paratha (with butter/ghee)", aliases: ["aloo paratha", "alu paratha", "paratha"], category: "roti_bread", servingLabel: "1 paratha", servingGrams: 130, diet: VEG_DAIRY_NO_JAIN, nutrients: n(295, 6.2, 41.0, 12.0, 3.8, 1.9, 28, 0.1, 0, 7.0, 0.9) },
  { id: "paneer_paratha", name: "Paneer Paratha", aliases: ["paneer paratha", "paratha"], category: "roti_bread", servingLabel: "1 paratha", servingGrams: 140, diet: VEG_DAIRY_NO_JAIN, nutrients: n(330, 12.4, 34.0, 16.0, 3.2, 1.6, 175, 0.2, 0.3, 2.0, 1.4) },
  { id: "boondi_raita", name: "Boondi Raita", aliases: ["raita", "boondi raita", "curd"], category: "dairy_paneer", servingLabel: "1 bowl / katori", servingGrams: 130, diet: VEG_DAIRY, nutrients: n(125, 4.8, 10.5, 7.0, 0.8, 0.4, 155, 0.1, 0.4, 1.0, 0.7) },
  { id: "roasted_papad", name: "Roasted Papad", aliases: ["papad", "papadam", "appalam"], category: "nuts_snacks", servingLabel: "1 piece", servingGrams: 15, diet: ALL_DIETS, nutrients: n(48, 3.2, 7.8, 0.4, 1.8, 1.0, 16, 0, 0, 0, 0.3) },

  // Indo-Chinese
  { id: "veg_momos", name: "Steamed Veg Momos", aliases: ["momos", "momo", "dumplings", "veg momos"], category: "indo_chinese", servingLabel: "6 pieces (1 plate)", servingGrams: 180, diet: VEG_NO_JAIN, nutrients: n(250, 7.2, 40.0, 6.8, 3.4, 1.6, 36, 0, 0, 12.0, 0.8) },
  { id: "chicken_momos", name: "Steamed Chicken Momos", aliases: ["chicken momos", "momos", "dumplings"], category: "indo_chinese", servingLabel: "6 pieces (1 plate)", servingGrams: 180, diet: NON_VEG, nutrients: n(295, 16.5, 34.0, 10.2, 1.8, 1.4, 24, 0.1, 0.2, 4.0, 1.1) },
  { id: "hakka_noodles", name: "Veg Hakka Noodles", aliases: ["noodles", "chowmein", "hakka noodles", "chinese"], category: "indo_chinese", servingLabel: "1 plate", servingGrams: 220, diet: VEG_NO_JAIN, nutrients: n(340, 7.8, 52.0, 11.2, 3.6, 1.8, 30, 0, 0, 14.0, 0.9) },
  { id: "veg_fried_rice", name: "Veg Fried Rice", aliases: ["fried rice", "chinese rice", "rice"], category: "indo_chinese", servingLabel: "1 plate", servingGrams: 220, diet: VEG_NO_JAIN, nutrients: n(330, 6.4, 51.0, 11.0, 3.2, 1.3, 28, 0, 0, 12.0, 0.9) },
  { id: "veg_manchurian", name: "Veg Manchurian (gravy/dry)", aliases: ["manchurian", "gobi manchurian", "chinese"], category: "indo_chinese", servingLabel: "1 plate", servingGrams: 200, diet: VEG_NO_JAIN, nutrients: n(315, 6.8, 38.0, 15.0, 4.0, 1.5, 42, 0, 0, 18.0, 0.8) },
  { id: "chilli_paneer", name: "Chilli Paneer", aliases: ["chilli paneer", "chili paneer", "paneer", "chinese"], category: "indo_chinese", servingLabel: "1 plate", servingGrams: 200, diet: VEG_DAIRY_NO_JAIN, nutrients: n(365, 16.0, 18.0, 25.5, 2.0, 0.8, 360, 0.4, 0.5, 28.0, 1.8) },

  // Global Foods & Fast Food
  { id: "pizza_margherita", name: "Margherita Pizza", aliases: ["pizza", "cheese pizza", "italian"], category: "global_fast", servingLabel: "1 regular slice", servingGrams: 110, diet: VEG_DAIRY, nutrients: n(275, 11.2, 33.0, 10.8, 2.0, 1.4, 195, 0.2, 0.3, 2.0, 1.2) },
  { id: "veg_burger", name: "Veg Burger (Aloo Tikki)", aliases: ["burger", "veg burger", "aloo tikki burger"], category: "global_fast", servingLabel: "1 burger", servingGrams: 165, diet: VEG_NO_JAIN, nutrients: n(345, 7.6, 46.0, 14.5, 3.6, 1.7, 45, 0, 0, 5.0, 0.8) },
  { id: "chicken_burger", name: "Chicken Burger", aliases: ["chicken burger", "burger"], category: "global_fast", servingLabel: "1 burger", servingGrams: 175, diet: NON_VEG, nutrients: n(410, 21.0, 39.0, 18.5, 2.2, 1.9, 68, 0.2, 0.4, 3.0, 1.4) },
  { id: "french_fries", name: "French Fries (medium)", aliases: ["fries", "french fries", "finger chips"], category: "global_fast", servingLabel: "1 medium serving (110 g)", servingGrams: 110, diet: VEG_NO_JAIN, nutrients: n(330, 3.8, 41.0, 16.5, 3.8, 0.9, 18, 0, 0, 6.0, 0.5) },
  { id: "pasta_red", name: "Red Sauce Pasta (Arrabbiata)", aliases: ["pasta", "penne", "spaghetti", "italian"], category: "global_fast", servingLabel: "1 bowl", servingGrams: 220, diet: VEG_NO_JAIN, nutrients: n(315, 9.5, 52.0, 7.8, 4.0, 1.8, 45, 0, 0, 16.0, 1.0) },
  { id: "pasta_white", name: "White Sauce Pasta (Alfredo)", aliases: ["white sauce pasta", "pasta", "alfredo", "mac and cheese"], category: "global_fast", servingLabel: "1 bowl", servingGrams: 230, diet: VEG_DAIRY_NO_JAIN, nutrients: n(420, 12.5, 48.0, 19.5, 2.4, 1.4, 195, 0.3, 0.4, 4.0, 1.2) },
  { id: "veg_sandwich", name: "Grilled Veg Sandwich", aliases: ["sandwich", "veg sandwich", "toast sandwich"], category: "global_fast", servingLabel: "1 sandwich (2 slices)", servingGrams: 150, diet: VEG_DAIRY_NO_JAIN, nutrients: n(265, 7.5, 35.0, 10.5, 3.2, 1.5, 95, 0.1, 0.1, 14.0, 0.8) },
  { id: "oatmeal", name: "Cooked Oatmeal / Masala Oats", aliases: ["oats", "oatmeal", "masala oats", "porridge"], category: "breakfast", servingLabel: "1 bowl", servingGrams: 200, diet: ALL_DIETS, nutrients: n(165, 5.8, 28.0, 3.4, 4.4, 1.8, 24, 0, 0, 0, 1.2) },
  { id: "bread_toast", name: "Whole Wheat Bread Toast", aliases: ["bread", "toast", "brown bread"], category: "breakfast", servingLabel: "2 slices", servingGrams: 60, diet: ALL_DIETS, nutrients: n(148, 5.6, 27.0, 1.8, 3.8, 1.6, 48, 0, 0, 0, 0.8) },
  { id: "peanut_butter", name: "Peanut Butter", aliases: ["peanut butter", "pb"], category: "nuts_snacks", servingLabel: "1 tbsp (16 g)", servingGrams: 16, diet: ALL_DIETS, nutrients: n(94, 4.0, 3.1, 8.0, 1.0, 0.3, 8, 0, 0, 0, 0.4) },
  { id: "cheese_slice", name: "Cheese Slice (Cheddar/Processed)", aliases: ["cheese", "cheddar", "cheese slice"], category: "dairy_paneer", servingLabel: "1 slice (20 g)", servingGrams: 20, diet: VEG_DAIRY, nutrients: n(68, 4.0, 0.8, 5.5, 0, 0.1, 140, 0.1, 0.2, 0, 0.6) },
  { id: "sushi_veg", name: "Veg Sushi Roll (Cucumber/Avocado)", aliases: ["sushi", "maki", "japanese"], category: "global_fast", servingLabel: "6 pieces", servingGrams: 160, diet: ALL_DIETS, nutrients: n(215, 4.2, 41.0, 3.8, 3.4, 0.9, 26, 0, 0, 4.0, 0.6) },
  { id: "falafel_hummus", name: "Falafel with Hummus", aliases: ["falafel", "hummus", "middle eastern"], category: "global_fast", servingLabel: "1 serving (3 falafel + 2 tbsp)", servingGrams: 130, diet: VEG_NO_JAIN, nutrients: n(280, 9.8, 28.0, 14.5, 6.2, 2.4, 52, 0, 0, 4.0, 1.2) },
  { id: "ramen", name: "Ramen / Instant Noodles", aliases: ["ramen", "maggi", "instant noodles", "noodles"], category: "global_fast", servingLabel: "1 bowl (1 pack)", servingGrams: 240, diet: VEG_NO_JAIN, nutrients: n(310, 7.2, 44.0, 11.8, 2.0, 1.4, 24, 0, 0, 0, 0.6) },
  { id: "shawarma", name: "Chicken Shawarma Roll", aliases: ["shawarma", "wrap", "arabian"], category: "global_fast", servingLabel: "1 roll", servingGrams: 220, diet: NON_VEG, nutrients: n(420, 24.0, 38.0, 19.0, 2.8, 2.0, 62, 0.1, 0.3, 6.0, 1.5) },
  { id: "taco_veg", name: "Veg Taco / Burrito", aliases: ["taco", "burrito", "mexican"], category: "global_fast", servingLabel: "1 piece", servingGrams: 150, diet: VEG_NO_JAIN, nutrients: n(240, 6.8, 30.0, 10.2, 4.4, 1.6, 85, 0, 0, 8.0, 0.9) },
  { id: "pancake", name: "Pancakes (plain)", aliases: ["pancake", "flapjack"], category: "breakfast", servingLabel: "2 medium pieces", servingGrams: 110, diet: EGG_DIETS, nutrients: n(250, 7.0, 38.0, 7.8, 1.2, 1.6, 120, 0.4, 0.3, 0, 0.6) },

  // Sweets & Desserts
  { id: "gulab_jamun", name: "Gulab Jamun", aliases: ["gulab jamun", "sweet", "mithai"], category: "sweets", servingLabel: "1 piece", servingGrams: 50, diet: VEG_DAIRY, nutrients: n(150, 2.2, 22.5, 5.8, 0.2, 0.2, 42, 0.1, 0.1, 0, 0.2) },
  { id: "rasgulla", name: "Rasgulla", aliases: ["rasgulla", "rosogolla", "sweet", "mithai"], category: "sweets", servingLabel: "1 piece", servingGrams: 50, diet: VEG_DAIRY, nutrients: n(125, 2.6, 24.5, 1.8, 0, 0.1, 55, 0.1, 0.1, 0, 0.2) },
  { id: "jalebi", name: "Jalebi", aliases: ["jalebi", "sweet", "mithai"], category: "sweets", servingLabel: "2 pieces (60 g)", servingGrams: 60, diet: ALL_DIETS, nutrients: n(210, 1.4, 34.0, 7.8, 0.4, 0.3, 8, 0, 0, 0, 0.1) },
  { id: "besan_ladoo", name: "Besan Ladoo", aliases: ["ladoo", "laddu", "besan ladoo", "sweet", "mithai"], category: "sweets", servingLabel: "1 piece (40 g)", servingGrams: 40, diet: VEG_DAIRY, nutrients: n(185, 3.6, 21.0, 9.8, 1.4, 0.8, 16, 0, 0, 0, 0.4) },
  { id: "kaju_katli", name: "Kaju Katli", aliases: ["kaju katli", "barfi", "sweet", "mithai"], category: "sweets", servingLabel: "1 piece (25 g)", servingGrams: 25, diet: VEG_DAIRY, nutrients: n(115, 2.2, 13.0, 6.2, 0.4, 0.6, 12, 0, 0, 0, 0.5) },
  { id: "gajar_halwa", name: "Gajar ka Halwa", aliases: ["gajar halwa", "halwa", "sweet", "mithai"], category: "sweets", servingLabel: "1 bowl / katori (100 g)", servingGrams: 100, diet: VEG_DAIRY_NO_JAIN, nutrients: n(240, 3.8, 30.0, 11.8, 1.8, 0.6, 95, 0.2, 0.2, 3.0, 0.5) },
  { id: "ice_cream", name: "Vanilla Ice Cream", aliases: ["ice cream", "dessert", "gelato"], category: "sweets", servingLabel: "1 scoop (75 g)", servingGrams: 75, diet: VEG_DAIRY, nutrients: n(155, 2.6, 17.5, 8.4, 0.4, 0.1, 96, 0.1, 0.3, 0.5, 0.5) },
  { id: "dark_chocolate", name: "Dark Chocolate (70%)", aliases: ["chocolate", "dark chocolate"], category: "sweets", servingLabel: "2 squares (20 g)", servingGrams: 20, diet: ALL_DIETS, nutrients: n(118, 1.6, 9.2, 8.6, 2.2, 2.4, 15, 0, 0, 0, 0.7) },
  { id: "chocolate_cake", name: "Chocolate Cake", aliases: ["cake", "pastry", "dessert"], category: "sweets", servingLabel: "1 slice (80 g)", servingGrams: 80, diet: EGG_DIETS, nutrients: n(295, 4.2, 41.0, 13.2, 1.8, 1.6, 52, 0.2, 0.2, 0, 0.6) },
  { id: "biscuits", name: "Digestive / Marie Biscuits", aliases: ["biscuit", "cookie", "marie", "parle g"], category: "sweets", servingLabel: "2 biscuits (25 g)", servingGrams: 25, diet: ALL_DIETS, nutrients: n(112, 1.9, 17.5, 3.8, 1.2, 0.6, 12, 0, 0, 0, 0.2) },

  // Beverages
  { id: "masala_chai", name: "Masala Chai (with milk & sugar)", aliases: ["chai", "tea", "masala tea", "milk tea"], category: "beverages", servingLabel: "1 cup (150 ml)", servingGrams: 150, diet: VEG_DAIRY, nutrients: n(72, 2.0, 10.5, 2.4, 0, 0.1, 72, 0.2, 0.2, 0, 0.2) },
  { id: "milk_coffee", name: "Milk Coffee / Filter Coffee", aliases: ["coffee", "filter coffee", "cappuccino", "latte"], category: "beverages", servingLabel: "1 cup (180 ml)", servingGrams: 180, diet: VEG_DAIRY, nutrients: n(88, 3.2, 11.0, 3.4, 0, 0.1, 110, 0.3, 0.3, 0, 0.3) },
  { id: "sweet_lassi", name: "Sweet Lassi", aliases: ["lassi", "sweet lassi", "curd drink"], category: "beverages", servingLabel: "1 glass (250 ml)", servingGrams: 250, diet: VEG_DAIRY, nutrients: n(185, 5.8, 28.0, 5.4, 0, 0.2, 210, 0.2, 0.6, 1.0, 0.8) },
  { id: "mango_shake", name: "Mango Milkshake", aliases: ["mango shake", "milkshake", "shake"], category: "beverages", servingLabel: "1 glass (250 ml)", servingGrams: 250, diet: VEG_DAIRY, nutrients: n(220, 6.2, 36.0, 5.8, 1.6, 0.3, 200, 0.4, 0.6, 28.0, 0.7) },
  { id: "coconut_water", name: "Fresh Coconut Water (Nariyal Pani)", aliases: ["coconut water", "nariyal pani", "tender coconut"], category: "beverages", servingLabel: "1 glass (250 ml)", servingGrams: 250, diet: ALL_DIETS, nutrients: n(48, 1.8, 9.2, 0.5, 2.6, 0.7, 60, 0, 0, 6.0, 0.3) },
  { id: "sugarcane_juice", name: "Sugarcane Juice (Ganne ka Ras)", aliases: ["sugarcane", "ganne ka ras", "juice"], category: "beverages", servingLabel: "1 glass (250 ml)", servingGrams: 250, diet: ALL_DIETS, nutrients: n(180, 0.5, 44.0, 0.2, 0, 1.1, 22, 0, 0, 2.0, 0.2) },
  { id: "nimbu_pani", name: "Nimbu Pani (Fresh Lime Water)", aliases: ["nimbu pani", "lemonade", "shikanji"], category: "beverages", servingLabel: "1 glass (250 ml)", servingGrams: 250, diet: ALL_DIETS, nutrients: n(64, 0.2, 16.0, 0, 0.2, 0.2, 14, 0, 0, 18.0, 0.1) },
  { id: "soft_drink", name: "Cola / Sweet Soft Drink", aliases: ["cola", "coke", "pepsi", "soda", "soft drink", "cold drink"], category: "beverages", servingLabel: "1 glass / can (250 ml)", servingGrams: 250, diet: ALL_DIETS, nutrients: n(105, 0, 27.0, 0, 0, 0, 5, 0, 0, 0, 0) },
  { id: "whey_shake", name: "Whey Protein Shake (1 scoop)", aliases: ["protein shake", "whey", "protein powder"], category: "beverages", servingLabel: "1 scoop (30 g)", servingGrams: 30, diet: VEG_DAIRY, nutrients: n(120, 24.0, 3.0, 1.5, 0.5, 0.4, 130, 0.2, 1.0, 0, 0.8) },

  // Additional Fruits
  { id: "mango", name: "Mango (Aam)", aliases: ["mango", "aam", "fruit"], category: "fruit", servingLabel: "1 cup diced (165 g)", servingGrams: 165, diet: ALL_DIETS, nutrients: n(99, 1.4, 24.8, 0.6, 2.6, 0.3, 18, 0, 0, 60.0, 0.2) },
  { id: "papaya", name: "Papaya (Papita)", aliases: ["papaya", "papita", "fruit"], category: "fruit", servingLabel: "1 bowl (150 g)", servingGrams: 150, diet: ALL_DIETS, nutrients: n(65, 0.7, 16.2, 0.4, 2.6, 0.4, 30, 0, 0, 91.0, 0.1) },
  { id: "watermelon", name: "Watermelon (Tarbooz)", aliases: ["watermelon", "tarbooz", "fruit"], category: "fruit", servingLabel: "1 bowl (200 g)", servingGrams: 200, diet: ALL_DIETS, nutrients: n(60, 1.2, 15.0, 0.3, 0.8, 0.5, 14, 0, 0, 16.0, 0.2) },
  { id: "pomegranate", name: "Pomegranate (Anar)", aliases: ["pomegranate", "anar", "fruit"], category: "fruit", servingLabel: "1 bowl (100 g)", servingGrams: 100, diet: ALL_DIETS, nutrients: n(83, 1.7, 18.7, 1.2, 4.0, 0.3, 10, 0, 0, 10.2, 0.4) },
  { id: "grapes", name: "Grapes (Angoor)", aliases: ["grapes", "angoor", "fruit"], category: "fruit", servingLabel: "1 bowl (150 g)", servingGrams: 150, diet: ALL_DIETS, nutrients: n(104, 1.1, 27.0, 0.2, 1.4, 0.5, 15, 0, 0, 6.0, 0.1) },
  { id: "chikoo", name: "Chikoo / Sapota", aliases: ["chikoo", "chiku", "sapota", "fruit"], category: "fruit", servingLabel: "1 medium piece (100 g)", servingGrams: 100, diet: ALL_DIETS, nutrients: n(83, 0.4, 20.0, 1.1, 5.3, 0.8, 21, 0, 0, 14.7, 0.1) },
  { id: "pineapple", name: "Pineapple (Ananas)", aliases: ["pineapple", "ananas", "fruit"], category: "fruit", servingLabel: "1 bowl (150 g)", servingGrams: 150, diet: ALL_DIETS, nutrients: n(75, 0.8, 19.6, 0.2, 2.1, 0.4, 20, 0, 0, 72.0, 0.2) },
  { id: "kiwi", name: "Kiwi", aliases: ["kiwi", "fruit"], category: "fruit", servingLabel: "1 medium piece (75 g)", servingGrams: 75, diet: ALL_DIETS, nutrients: n(46, 0.9, 11.0, 0.4, 2.3, 0.2, 26, 0, 0, 70.0, 0.1) },
];

export const CATEGORY_LABEL: Record<FoodCategory, string> = {
  roti_bread: "Roti & Breads",
  rice_grain: "Rice & Grains",
  dal_legume: "Dal & Legumes",
  sabzi_veg: "Sabzi & Veg",
  dairy_paneer: "Dairy & Paneer",
  eggs_protein: "Eggs & Protein",
  street_chaat: "Street Food & Chaat",
  indo_chinese: "Indo-Chinese",
  global_fast: "Global & Fast Food",
  sweets: "Sweets & Desserts",
  beverages: "Beverages",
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

/**
 * Validates raw meal quantity text without mutating mid-typing characters
 * (so typing "-5" fails cleanly instead of clamping "-" to "0.1" and becoming "0.15").
 */
export function parseMealQuantity(
  raw: string,
  mode: "servings" | "grams" = "servings",
): { value: number | null; error: string | null } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: null, error: "Quantity must be greater than 0." };
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return { value: null, error: "Enter a valid number." };
  if (n <= 0) return { value: null, error: "Quantity must be greater than 0." };
  const max = mode === "grams" ? 2000 : 20;
  if (n > max) return { value: null, error: `Quantity cannot exceed ${max}${mode === "grams" ? " g" : ""}.` };
  return { value: n, error: null };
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
  const compact = q.replace(/[\s\-_/]+/g, "");
  const base = diet ? FOOD_DATABASE.filter((f) => f.diet.includes(diet)) : FOOD_DATABASE;
  if (!q) return base;
  const matches = (value: string) => {
    const low = value.toLowerCase();
    return low.includes(q) || (compact.length >= 2 && low.replace(/[\s\-_/]+/g, "").includes(compact));
  };
  return base.filter(
    (f) => matches(f.name) || f.aliases.some(matches) || matches(CATEGORY_LABEL[f.category]),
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
