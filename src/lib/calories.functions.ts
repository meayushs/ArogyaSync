import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { asPgClient } from "./db.server";
import {
  analyzeFoodPhoto,
  calorieExportPage,
  insertCalorieLog,
  listCalorieLogs,
  loadRecentCalorieLogs,
  lookupFoodNutrition,
  removeCalorieLog,
  updateCalorieLog,
} from "./calories.server";
import { calorieLogInputSchema } from "./health/calories";
import { uploadSchema } from "./health/moderation";
import { assertSafeKeys, pageSchema } from "./production";
import { deduplicate, invalidateReadCache } from "./production.server";

// Signed-in server functions for Calorie Counter, Nutrient Breakdown & Diet Gap Analyzer.
// Every query runs against Supabase Postgres using the user's RLS-scoped JWT client.

const idSchema = z.object({ id: z.string().uuid() }).strict();

export const getCalorieLogs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => pageSchema.parse(d))
  .handler(({ context, data }) => listCalorieLogs(asPgClient(context.supabase), context.userId, data?.cursor));

export const getRecentCalorieLogs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => loadRecentCalorieLogs(asPgClient(context.supabase), context.userId, 200));

export const saveCalorieLog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => {
    assertSafeKeys(d);
    return calorieLogInputSchema.parse(d);
  })
  .handler(({ context, data }) =>
    deduplicate(context.userId, "calorie-save", data, async () => {
      const res = await insertCalorieLog(asPgClient(context.supabase), context.userId, data);
      if (res.ok) await invalidateReadCache(context.userId);
      return res;
    }),
  );

export const editCalorieLog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => {
    assertSafeKeys(d);
    return calorieLogInputSchema.parse(d);
  })
  .handler(({ context, data }) =>
    deduplicate(context.userId, "calorie-edit", data, async () => {
      const res = await updateCalorieLog(asPgClient(context.supabase), context.userId, data);
      if (res.ok) await invalidateReadCache(context.userId);
      return res;
    }),
  );

export const deleteCalorieLog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => idSchema.parse(d))
  .handler(({ context, data }) =>
    deduplicate(context.userId, "calorie-delete", data, async () => {
      const res = await removeCalorieLog(asPgClient(context.supabase), context.userId, data.id);
      if (res.ok) await invalidateReadCache(context.userId);
      return res;
    }),
  );

export const scanFoodPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => {
    assertSafeKeys(d);
    return z.object({ upload: uploadSchema }).strict().parse(d);
  })
  .handler(({ data }) => analyzeFoodPhoto(data.upload));

export const getCalorieExport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => pageSchema.parse(d))
  .handler(({ context, data }) => calorieExportPage(asPgClient(context.supabase), context.userId, data?.cursor));

export const searchGlobalFood = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => {
    assertSafeKeys(d);
    return z.object({ query: z.string().trim().min(2).max(120) }).strict().parse(d);
  })
  .handler(({ data }) => lookupFoodNutrition(data.query));
