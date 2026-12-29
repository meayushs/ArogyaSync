import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { asPgClient } from "./db.server";
import {
  claimCaregiverInvite,
  emitCaregiverDoseAlert,
  issueCaregiverInvite,
  loadCaregiverState,
  markAlertAcknowledged,
  removeCaregiverLink,
} from "./caregiver.server";
import { pairCodeSchema } from "./health/emergency";
import { dateSchema, timeSchema } from "./health/medications";

export const getCaregiverState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => loadCaregiverState(asPgClient(context.supabase), context.userId));

export const createCaregiverInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ patientLabel: z.string().trim().min(1).max(60) }).strict().parse(d),
  )
  .handler(({ context, data }) => issueCaregiverInvite(context.userId, data.patientLabel));

export const acceptCaregiverInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        pairCode: pairCodeSchema,
        caregiverLabel: z.string().trim().min(1).max(60),
      })
      .strict()
      .parse(d),
  )
  .handler(({ context, data }) =>
    claimCaregiverInvite(context.userId, data.pairCode, data.caregiverLabel),
  );

export const revokeCaregiverLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ linkId: z.string().uuid() }).strict().parse(d))
  .handler(({ context, data }) =>
    removeCaregiverLink(asPgClient(context.supabase), context.userId, data.linkId),
  );

export const acknowledgeCaregiverAlert = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ alertId: z.string().min(1).max(300) }).strict().parse(d))
  .handler(({ context, data }) =>
    markAlertAcknowledged(asPgClient(context.supabase), context.userId, data.alertId),
  );

export const notifyCaregiversMissedDose = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        medicationId: z.string().uuid(),
        medicationName: z.string().trim().min(1).max(80),
        scheduledDate: dateSchema,
        scheduledTime: timeSchema,
        alertType: z.enum(["missed", "skipped"]),
      })
      .strict()
      .parse(d),
  )
  .handler(({ context, data }) =>
    emitCaregiverDoseAlert({ patientId: context.userId, ...data }),
  );
