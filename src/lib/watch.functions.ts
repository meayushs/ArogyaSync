import { createServerFn } from "@tanstack/react-start";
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

export const syncGoogleHealthVitals = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => syncWatch(context.userId));

export const loadSampleWatchData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => loadSampleWatch(context.userId));

export const disconnectGoogleHealth = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => disconnectWatch(context.userId));
