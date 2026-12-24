import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { beginConnect, disconnectWatch, loadSampleWatch, syncWatch, watchStatus } from "./watch.server";

// Google Health smartwatch connection. Every function needs a signed-in user and only touches that user's data.

export const getWatchStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => watchStatus(context.userId));

/** Returns the address that sends this user to Google's consent screen. */
export const startWatchConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => beginConnect(context.userId));

/** What the device says about its own clock, so a day runs from the wearer's midnight to midnight. */
const deviceClock = z
  .object({
    today: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    offsetMinutes: z.number().int().min(-840).max(840).optional(),
  })
  .optional();

export const syncGoogleHealthVitals = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => deviceClock.parse(d))
  .handler(({ data, context }) => syncWatch(context.userId, data));

export const loadSampleWatchData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => loadSampleWatch(context.userId));

export const disconnectGoogleHealth = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => disconnectWatch(context.userId));
