import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { asPgClient } from "./db.server";
import { createFamilyProfile, listFamilyProfiles, revokeFamilyProfile } from "./family.server";
import { createFamilyProfileSchema } from "./health/family";
import { assertSafeKeys } from "./production";
import { invalidateReadCache } from "./production.server";

export const getFamilyProfiles = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => listFamilyProfiles(asPgClient(context.supabase), context.userId, context.claims));

export const addFamilyProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => {
    assertSafeKeys(d);
    return createFamilyProfileSchema.parse(d);
  })
  .handler(async ({ context, data }) => {
    const res = await createFamilyProfile(asPgClient(context.supabase), context.userId, data);
    if (res.ok) await invalidateReadCache(context.userId);
    return res;
  });

export const revokeMemberProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ profileId: z.string().uuid() }).strict().parse(d))
  .handler(async ({ context, data }) => {
    const res = await revokeFamilyProfile(asPgClient(context.supabase), context.userId, data.profileId);
    if (res.ok) await invalidateReadCache(context.userId);
    return res;
  });
