import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { asPgClient } from "./db.server";
import {
  getWhatsAppLinkStatus,
  startWhatsAppVerification,
  verifyWhatsAppOtp,
} from "./whatsapp.server";

export const loadWhatsAppStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => getWhatsAppLinkStatus(context.userId));

export const requestWhatsAppCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        phone: z.string().trim().min(8).max(24),
        profileId: z.string().uuid().optional(),
      })
      .strict()
      .parse(d),
  )
  .handler(({ context, data }) =>
    startWhatsAppVerification(asPgClient(context.supabase), context.userId, data.phone, data.profileId),
  );

export const confirmWhatsAppCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        phone: z.string().trim().min(8).max(24),
        code: z.string().regex(/^\d{6}$/),
      })
      .strict()
      .parse(d),
  )
  .handler(({ context, data }) => verifyWhatsAppOtp(context.userId, data.phone, data.code));
