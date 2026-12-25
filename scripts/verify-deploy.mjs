const base = process.env.DEPLOY_URL;
if (!base || !/^https?:\/\//.test(base)) throw new Error("Set DEPLOY_URL to the deployment you want to verify.");
for (const path of ["/api/health", "/auth", "/reset-password", "/", "/log", "/trends", "/kaya"]) {
  const res = await fetch(new URL(path, base), { redirect: "follow", signal: AbortSignal.timeout(20000), headers: process.env.VERCEL_AUTOMATION_BYPASS_SECRET ? { "x-vercel-protection-bypass": process.env.VERCEL_AUTOMATION_BYPASS_SECRET } : {} });
  if (!res.ok) throw new Error(`Smoke check failed: ${path} (${res.status})`);
  if (path === "/api/health") {
    const body = await res.json();
    if (body.status !== "ready" || res.headers.get("cache-control") !== "no-store") throw new Error("Deployment is not database-ready.");
  } else if (!(await res.text()).includes("ArogyaSync")) throw new Error(`Missing app shell: ${path}`);
  console.log(`PASS ${path}`);
}
console.log("Smoke checks passed. Authenticated workflows still require an account-level check.");
