import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { groqAnswer, groqExplain } from "./kaya.server";

// Both functions return { ok: false } when no Groq key is set or the call fails;
// the page then answers from its built-in reference notes.

export const askKaya = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ question: z.string().trim().min(2).max(500), context: z.string().max(1500) }).parse(d),
  )
  .handler(async ({ data }) => {
    const answer = await groqAnswer(data.question, data.context);
    return answer ? ({ ok: true, answer } as const) : ({ ok: false } as const);
  });

export const explainLab = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ values: z.string().min(2).max(1500) }).parse(d))
  .handler(async ({ data }) => {
    const explanation = await groqExplain(data.values);
    return explanation ? ({ ok: true, explanation } as const) : ({ ok: false } as const);
  });
