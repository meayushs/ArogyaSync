import { createServerFn } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { uploadSchema } from "./health/moderation";
import { prescriptionSchedules } from "./prescription.server";
import { moderateUpload } from "./moderation.server";

/**
 * The safety and document check that must pass before a report or prescription is read.
 * A refused file answers 400 (not an allowed file) or 422 (unsafe, or not what this scan accepts); nothing about it is stored.
 */
export const checkScanUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ purpose: z.enum(["lab", "prescription"]), upload: uploadSchema }).parse(d))
  .handler(async ({ data }) => {
    const res = await moderateUpload(data.purpose, data.upload, { findings: data.purpose === "prescription" });
    if (res.ok) {
      const schedule = data.purpose === "prescription" ? await prescriptionSchedules(res.findings) : { medications: [], scheduleMessage: "" };
      return { ok: true, documentType: res.documentType, ...schedule } as const;
    }
    if (res.kind === "unavailable") {
      setResponseStatus(503);
      return { ok: false, refused: false, reason: res.reason, detail: res.detail } as const;
    }
    setResponseStatus(res.status);
    return { ok: false, refused: true, message: res.message, documentType: res.documentType } as const;
  });
