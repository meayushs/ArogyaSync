import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { asPgClient } from "./db.server";
import {
  insertDoctorSnapshot,
  loadMyEmergencyCard,
  readPublicDoctorSnapshot,
  readPublicEmergencyCard,
  revokeMyEmergencyToken,
  rotateMyEmergencyToken,
  saveMyEmergencyCard,
} from "./emergency.server";
import {
  createDoctorSnapshotSchema,
  emergencyCardUpdateSchema,
  emergencyTokenSchema,
} from "./health/emergency";

export const getEmergencyCard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => loadMyEmergencyCard(asPgClient(context.supabase), context.userId));

export const updateEmergencyCard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => emergencyCardUpdateSchema.parse(d))
  .handler(({ context, data }) =>
    saveMyEmergencyCard(asPgClient(context.supabase), context.userId, data),
  );

export const rotateEmergencyToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => rotateMyEmergencyToken(asPgClient(context.supabase), context.userId));

export const revokeEmergencyToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => revokeMyEmergencyToken(asPgClient(context.supabase), context.userId));

export const createDoctorSnapshot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => createDoctorSnapshotSchema.parse(d))
  .handler(({ context, data }) =>
    insertDoctorSnapshot(asPgClient(context.supabase), context.userId, data),
  );

/** Public read-only Emergency Health Card loader (never leaks unconsented fields or server secrets). */
export const fetchPublicEmergencyCard = createServerFn({ method: "GET" })
  .inputValidator((d) => emergencyTokenSchema.catch("").parse(d))
  .handler(({ data }) => readPublicEmergencyCard(data));

/** Public read-only Doctor Visit PDF verification snapshot loader (metadata & digest only). */
export const fetchPublicDoctorSnapshot = createServerFn({ method: "GET" })
  .inputValidator((d) => emergencyTokenSchema.catch("").parse(d))
  .handler(({ data }) => readPublicDoctorSnapshot(data));
