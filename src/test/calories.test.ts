import { describe, expect, it } from "vitest";
import {
  CALORIE_DISCLAIMER,
  FOOD_DATABASE,
  analyzeDietGaps,
  buildCalorieLog,
  calorieAiSummary,
  calorieLogInputSchema,
  nutrientsForFood,
  parseMealQuantity,
  rdaFor,
  rollingAverageNutrients,
  scaleNutrients,
  searchFoods,
  summarizeByMeal,
} from "@/lib/health/calories";
import { SEEN, verdict } from "@/lib/health/moderation";

describe("Calorie Counter food database and portion scaling", () => {
  it("includes everyday Indian home foods with serving metadata", () => {
    const names = FOOD_DATABASE.map((f) => f.name.toLowerCase());
    expect(names.some((n) => n.includes("roti"))).toBe(true);
    expect(names.some((n) => n.includes("moong dal"))).toBe(true);
    expect(names.some((n) => n.includes("rice"))).toBe(true);
    expect(names.some((n) => n.includes("paneer"))).toBe(true);
    expect(names.some((n) => n.includes("egg"))).toBe(true);
  });

  it("filters foods by search query, street food aliases and user dietary preference", () => {
    expect(searchFoods("dal").length).toBeGreaterThanOrEqual(3);
    expect(searchFoods("vadapav").some((f) => f.id === "vada_pav")).toBe(true);
    expect(searchFoods("samosa").some((f) => f.id === "samosa")).toBe(true);
    expect(searchFoods("chat").length).toBeGreaterThanOrEqual(6);
    expect(searchFoods("panipuri").some((f) => f.id === "pani_puri")).toBe(true);
    expect(searchFoods("momos").length).toBeGreaterThanOrEqual(2);
    expect(searchFoods("pizza").some((f) => f.id === "pizza_margherita")).toBe(true);
    expect(searchFoods("biryani").length).toBeGreaterThanOrEqual(4);
    expect(searchFoods("egg", "vegetarian")).toEqual([]);
    expect(searchFoods("egg", "eggetarian").length).toBeGreaterThanOrEqual(2);
    expect(searchFoods("paneer", "vegan")).toEqual([]);
  });

  it("scales macros and micronutrients dynamically by servings or custom grams", () => {
    const roti = FOOD_DATABASE.find((f) => f.id === "roti_wheat")!;
    expect(nutrientsForFood(roti, "servings", 2).calories).toBe(208);
    expect(nutrientsForFood(roti, "servings", 0.5).calories).toBe(52);
    expect(nutrientsForFood(roti, "grams", 80).calories).toBe(208);
    expect(scaleNutrients(roti.nutrients, 1.5).protein).toBe(4.7);
  });

  it("validates raw quantity strings cleanly so -5 never becomes 0.15", () => {
    expect(parseMealQuantity("-5", "servings")).toEqual({
      value: null,
      error: "Quantity must be greater than 0.",
    });
    expect(parseMealQuantity("0", "servings")).toEqual({
      value: null,
      error: "Quantity must be greater than 0.",
    });
    expect(parseMealQuantity("", "servings")).toEqual({
      value: null,
      error: "Quantity must be greater than 0.",
    });
    expect(parseMealQuantity("abc", "servings")).toEqual({
      value: null,
      error: "Enter a valid number.",
    });
    expect(parseMealQuantity("0.5", "servings")).toEqual({ value: 0.5, error: null });
    expect(parseMealQuantity("1", "servings")).toEqual({ value: 1, error: null });
    expect(parseMealQuantity("2.5", "servings")).toEqual({ value: 2.5, error: null });
    expect(parseMealQuantity("25", "servings").error).toMatch(/exceed 20/);
    expect(parseMealQuantity("150", "grams")).toEqual({ value: 150, error: null });
    expect(parseMealQuantity("-10", "grams")).toEqual({
      value: null,
      error: "Quantity must be greater than 0.",
    });
  });

  it("rejects extraneous client-owned fields like userId", () => {
    const bad = calorieLogInputSchema.safeParse({
      id: "00000000-0000-4000-8000-000000000001",
      userId: "someone-else",
      date: "2026-12-27",
      recordedAt: "2026-12-27T08:00:00.000Z",
      mealType: "breakfast",
      source: "manual",
      items: [{ name: "Roti", quantity: 1, unit: "1 roti", nutrients: FOOD_DATABASE[0]!.nutrients }],
    });
    expect(bad.success).toBe(false);
  });
});

describe("Daily summary, rolling average and diet gap analyzer", () => {
  const roti = FOOD_DATABASE.find((f) => f.id === "roti_wheat")!;
  const dal = FOOD_DATABASE.find((f) => f.id === "moong_dal")!;
  const guava = FOOD_DATABASE.find((f) => f.id === "guava")!;

  const log1 = buildCalorieLog({
    id: "00000000-0000-4000-8000-000000000010",
    date: "2026-12-27",
    recordedAt: "2026-12-27T08:00:00.000Z",
    mealType: "breakfast",
    source: "manual",
    items: [{ name: roti.name, quantity: 2, unit: roti.servingLabel, nutrients: scaleNutrients(roti.nutrients, 2) }],
  });
  const log2 = buildCalorieLog({
    id: "00000000-0000-4000-8000-000000000011",
    date: "2026-12-27",
    recordedAt: "2026-12-27T13:00:00.000Z",
    mealType: "lunch",
    source: "photo_ai",
    items: [
      { name: dal.name, quantity: 1, unit: dal.servingLabel, nutrients: dal.nutrients },
      { name: guava.name, quantity: 1, unit: guava.servingLabel, nutrients: guava.nutrients },
    ],
  });
  const logPrev = buildCalorieLog({
    id: "00000000-0000-4000-8000-000000000012",
    date: "2026-12-25",
    recordedAt: "2026-12-25T19:00:00.000Z",
    mealType: "dinner",
    source: "manual",
    items: [{ name: dal.name, quantity: 2, unit: dal.servingLabel, nutrients: scaleNutrients(dal.nutrients, 2) }],
  });

  it("aggregates totals meal-wise and across a 7-day rolling window", () => {
    const day = summarizeByMeal([log1, log2, logPrev], "2026-12-27");
    expect(day.byMeal.breakfast.totals.calories).toBe(208);
    expect(day.byMeal.lunch.totals.calories).toBe(213);
    expect(day.byMeal.dinner.totals.calories).toBe(0);
    expect(day.totals.calories).toBe(421);

    const week = rollingAverageNutrients([log1, log2, logPrev], "2026-12-27", 7);
    expect(week.loggedDays).toBe(2);
    expect(week.average.calories).toBe(Math.round((421 + 290) / 2));
  });

  it("classifies Adequate, Low Intake and Deficiency Risk against ICMR-NIN RDA", () => {
    const day = summarizeByMeal([log1, log2], "2026-12-27");
    const gaps = analyzeDietGaps(day.totals, "female", "vegetarian");
    const vitC = gaps.find((g) => g.key === "vitaminC")!;
    const b12 = gaps.find((g) => g.key === "vitaminB12")!;
    const protein = gaps.find((g) => g.key === "protein")!;
    expect(vitC.status).toBe("adequate");
    expect(b12.status).toBe("risk");
    expect(protein.status).toBe("risk");
    expect(protein.suggestion.toLowerCase()).not.toContain("chicken");
    expect(rdaFor("female").iron).toBe(29);
    expect(rdaFor("male").iron).toBe(19);
  });

  it("generates KayaSaiyam AI background nutrition summary with disclaimer", () => {
    const summary = calorieAiSummary([log1, log2], "2026-12-27", "female", "vegetarian");
    expect(summary).toContain("421 kcal");
    expect(summary).toContain(CALORIE_DISCLAIMER);
  });
});

describe("food photo moderation gate", () => {
  it("accepts only food photos and nutrition labels, refusing unrelated or unsafe uploads", () => {
    const accepted = SEEN.filter((s) => verdict("food", { safe: true, seen: s }).allowed);
    expect(accepted).toEqual(["nutrition_label", "food_photo"]);
    expect(verdict("food", { safe: false, seen: "food_photo" }).allowed).toBe(false);
    expect(verdict("food", { safe: true, seen: "person_photo" }).allowed).toBe(false);
    expect(verdict("food", { safe: true, seen: "irrelevant" }).allowed).toBe(false);
  });
});
