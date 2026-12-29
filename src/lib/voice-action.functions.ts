import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { parseVoiceAction } from "./voice-action.server";

export const interpretVoiceCommand = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        transcript: z.string().trim().min(1).max(600),
        localHour: z.number().int().min(0).max(23).optional(),
      })
      .strict()
      .parse(d),
  )
  .handler(({ data }) => parseVoiceAction(data.transcript, data.localHour));
