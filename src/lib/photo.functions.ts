import { deduplicate } from "./production.server";
import { createServerFn } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { asPgClient } from "./db.server";
import { imageDataUrl, photoSchema } from "./health/moderation";
import { moderatePhoto } from "./moderation.server";
import { writeAvatar } from "./records.server";

/**
 * Checks a profile photo for safety and, only when it passes, saves it to the signed-in user's profile.
 * A refused photo answers 400 (not an allowed image) or 422 (unsafe); the earlier photo stays and nothing is stored.
 */
export const setProfilePhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => photoSchema.parse(d))
  .handler(async ({ data, context }) => deduplicate(context.userId, "photo", data, async () => {
    const res = await moderatePhoto(data);
    if (!res.ok) {
      if (res.kind === "unavailable") {
        setResponseStatus(503);
        return { ok: false, refused: false, reason: res.reason, detail: res.detail } as const;
      }
      setResponseStatus(res.status);
      return { ok: false, refused: true, message: res.message } as const;
    }
    const saved = await writeAvatar(asPgClient(context.supabase), context.userId, context.claims, imageDataUrl(data.images[0] ?? ""));
    if (!saved.ok) {
      setResponseStatus(503);
      return { ok: false, refused: false, reason: "records", detail: null } as const;
    }
    return { ok: true, profile: saved.profile } as const;
  }));

export const removeProfilePhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => writeAvatar(asPgClient(context.supabase), context.userId, context.claims, null));
