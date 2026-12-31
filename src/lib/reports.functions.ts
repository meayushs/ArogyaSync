import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { asPgClient } from "./db.server";
import { assertSafeKeys } from "./production";
import { createPrivateReportSignedUrl, uploadPrivateReport } from "./reports.server";

export const storeReportAsset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => {
    assertSafeKeys(d);
    return z
      .object({
        reportId: z.string().uuid(),
        mimeType: z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]),
        dataBase64: z.string().min(16).max(14_000_000),
        profileId: z.string().uuid().optional(),
      })
      .strict()
      .parse(d);
  })
  .handler(({ context, data }) => uploadPrivateReport(asPgClient(context.supabase), context.userId, data));

export const getReportSignedUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => {
    assertSafeKeys(d);
    return z.object({ storagePath: z.string().min(10).max(240) }).strict().parse(d);
  })
  .handler(({ context, data }) =>
    createPrivateReportSignedUrl(asPgClient(context.supabase), context.userId, data.storagePath),
  );
