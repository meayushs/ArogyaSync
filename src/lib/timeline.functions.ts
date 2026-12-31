import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { asPgClient } from "./db.server";
import { createTimelineEventSchema } from "./health/timeline-markers";
import { assertSafeKeys } from "./production";
import { insertTimelineEvent, loadTimelineEvents, removeTimelineEvent } from "./timeline.server";

export const getTimelineEvents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ profileId: z.string().uuid().optional() }).strict().optional().parse(d),
  )
  .handler(({ context, data }) =>
    loadTimelineEvents(asPgClient(context.supabase), context.userId, data?.profileId),
  );

export const createTimelineEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => {
    assertSafeKeys(d);
    return createTimelineEventSchema.parse(d);
  })
  .handler(({ context, data }) =>
    insertTimelineEvent(asPgClient(context.supabase), context.userId, data),
  );

export const deleteTimelineEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).strict().parse(d))
  .handler(({ context, data }) =>
    removeTimelineEvent(asPgClient(context.supabase), context.userId, data.id),
  );
