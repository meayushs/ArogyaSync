import handler from "@tanstack/react-start/server-entry";
import { runEscalationLadderCron, runWeeklyDigestCron } from "./lib/automation.server";

interface ScheduledEvent {
  cron: string;
  scheduledTime: number;
}

interface WorkerEnv {
  [key: string]: unknown;
}

interface ExecutionCtx {
  waitUntil: (promise: Promise<unknown>) => void;
}

function syncEnvBindings(env: WorkerEnv) {
  if (typeof process === "undefined" || !process.env) return;
  for (const [k, v] of Object.entries(env)) {
    if (typeof v === "string" && !process.env[k]) {
      process.env[k] = v;
    }
  }
}

const startHandler = handler as unknown as {
  fetch: (request: Request, env: WorkerEnv, ctx: ExecutionCtx) => Promise<Response> | Response;
};

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: ExecutionCtx) {
    syncEnvBindings(env);
    return startHandler.fetch(request, env, ctx);
  },

  async scheduled(controller: ScheduledEvent, env: WorkerEnv, ctx: ExecutionCtx) {
    syncEnvBindings(env);
    const now = new Date(controller.scheduledTime || Date.now());
    const task =
      controller.cron === "0 16 * * SUN"
        ? runWeeklyDigestCron(now)
        : runEscalationLadderCron(now);
    ctx.waitUntil(
      task.catch((err) => {
        console.error("[cron] scheduled run failed:", err instanceof Error ? err.message : "unknown");
      }),
    );
  },
};
