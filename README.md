# ArogyaSync

TanStack Start application with Supabase Auth, MongoDB Atlas health records, Groq AI and Google Health v4. Existing medical bands, moderation decisions and OAuth day-total logic are preserved.

## Development and checks

```sh
bun install
bun run dev
bun run test --maxWorkers=2
DEPLOY_URL=https://your-deployment.example bun run verify:deploy
```

Lovable hosting uses a request-isolated runtime. Vercel deployments must be validated independently; this upgrade does not change Vite, Nitro or deployment presets. Compression belongs to hosting: do not compress responses twice. Public hashed assets retain hosting-managed immutable caching; authenticated responses use `no-store`.

## Secrets and optional capabilities

Keep all private values in Project Settings → Secrets (and the Vercel environment for a separately managed deployment). Never use `VITE_*` for Groq, MongoDB, Google client secrets or service-role credentials.

- Required existing services: `MONGODB_URI`, Supabase server public config, `GROQ_API_KEY`, Google OAuth settings.
- Optional cache/circuit: `UPSTASH_REDIS_REST_URL` plus `UPSTASH_REDIS_REST_TOKEN`. Only a configured REST endpoint is supported; raw TCP `REDIS_URL` is intentionally not used on this runtime. Configuring a cache destination permits it to hold short-lived user-scoped read results. Version invalidation occurs after record writes and watch sync. During an outage, reads fall back to MongoDB and the browser query cache. Invalidation is best effort; TTL is 60 seconds. No patient-data memory cache, global connection pool, pending promise cache or in-process queue.
- Optional persistent timing samples: `ENABLE_REQUEST_METRICS=true`. Stores categorical route, duration, status and time only in a separate TTL collection (24-hour retention). Adds database usage per request; off by default. `/api/internal/metrics` reports nearest-rank P50/P95/P99 for up to 5,000 recent samples from the past hour. This is a bounded operational sample, not exhaustive fleet telemetry.
- `CRON_SECRET`: shared private token for the on-demand encrypted snapshot endpoint. Never print it. A separate passphrase is supplied by the caller for each snapshot and is never persisted.
- Optional OTLP/HTTP JSON hook: `OTEL_EXPORTER_OTLP_ENDPOINT` (HTTPS only) sends categorical request/Mongo/provider spans with W3C trace correlation, no PHI or payloads. Export has a one-second deadline and fails silently; no export occurs when unset. Configure a trusted collector before enabling. This is a lightweight hook, not full SDK auto-instrumentation.
- Optional `VITE_ENABLE_WEB_VITALS=true` logs LCP/CLS/INP numeric diagnostics locally in the browser, without URL/DOM/user attribution or external transmission.
- A durable external queue is not configured or implemented. Existing OCR and doctor PDFs continue to run on the device, and watch sync remains awaited and deadline-bounded; there is no fake queued-success response. Connect a durable worker before moving heavy work off-device.

## Security and authorization

All health server functions verify the Supabase bearer identity; Mongo queries and mutations include that verified user ID. Elevated roles live in the separate MongoDB `user_roles` collection, never in editable profiles or request bodies. Missing role means patient. The only elevated endpoints currently require admin; clinician grants do not confer fleet metrics or cluster backup access. A trusted Atlas operator can assign `{ userId: <verified Supabase UUID>, role: "admin" }` after verifying identity. There is deliberately no public role-grant endpoint.

Input schemas reject unexpected pagination/record fields and Mongo operator/prototype keys. Account-password hashing still belongs to Supabase. `secrets.server.ts` provides a pure-JS Argon2id utility for future app-managed secrets; nothing silently rehashes existing account passwords. The UI requires 12–72 characters with uppercase, lowercase and a number for new passwords. Enforce the equivalent password policy in Supabase Auth settings too: client validation is not a security boundary.

Provider limits are retained by the owner's choice; no custom request limiter or auth throttling. Provider 429 responses remain visible. All outbound service calls have explicit deadlines, and app RPC requests have a 90-second deadline. API responses carry `nosniff`, `DENY`, strict-origin referrer policy and `no-store`. `DENY` is intentionally not attached to HTML pages because the Lovable preview embeds those pages. Google OAuth state is a one-use server-side ticket, not a new cookie; existing OAuth and auth session flows are unchanged.

Structured server logs allow only categorical error codes, route categories, request IDs, durations and statuses; no provider reply, query string, prompt, email, health value, credential or body is logged. Incoming request IDs are validated; app calls generate IDs. Private API responses return correlation IDs and `Server-Timing`.

## Pagination and retry safety

Health reads use 100-row cursor pages, ordered by date and ID with a compound index. History and trends display a clear partial-history notice and a Load more control. Search is over loaded rows; load older records to search/include them. The browser query cache is keyed by account and invalidated on writes. Saved conversations load 20 at a time, separately from the current chat. Settings export fetches every page, rather than truncating at 5,000 health records or 2,000 exchanges.

Mutations for vital/scan records, edits, deletes, profile/settings, photo saves, watch sync and AI chat accept UUID `Idempotency-Key` headers. The server stores a user-and-operation-scoped reservation and completed result for 24 hours. Changed payload with the same key or a pending reservation returns 409. A completed replay never repeats the mutation. The vitals ID and each chat submission retain their key across retry. Other actions generate a new key per invocation: callers implementing automatic retries must preserve their original key.

An uncertain interrupted mutation is intentionally left pending: do not retry it with a different key until its outcome is reconciled. This is conservative deduplication, not a claim of distributed exactly-once transactions. Billing does not exist and no billing behavior was added. Account deletion also removes new user role/idempotency documents.

## Backups and recovery

Use **MongoDB Atlas scheduled cluster backups** for automatic durable backups. In Atlas, select the cluster → Backup and verify the backup policy, snapshot schedule, retention and restore availability for your cluster tier. These settings cannot be enabled or verified from this app. Perform a restore drill into a separate cluster before relying on a backup policy.

`POST /api/internal/backup` accepts either a verified admin bearer session or `Authorization: Bearer <CRON_SECRET>`, and requires `X-Backup-Passphrase` (16–1024 characters). It streams a private encrypted JSON snapshot for download, never uploads it elsewhere and does not replace Atlas backups. Store the file and passphrase securely and separately. Password-based recovery uses PBKDF2-SHA256, 210,000 iterations, a random 16-byte salt, AES-256-GCM with a random 12-byte IV per chunk. Each authenticated chunk carries associated data `ArogyaSync-backup-v1:<sequence>`; the decrypted JSON contains collection/document. Only accept a snapshot with `complete: true` and matching `chunkCount`. Interrupted streams must be discarded.

Snapshot collections: users, checkups, AI consultations, server-owned roles, medications and medication logs. OAuth access/refresh credentials, OAuth tickets, sessions, idempotency results and telemetry are excluded. Supabase identities require their own provider recovery process. Snapshots are not transactionally frozen across collections: use Atlas snapshots for consistent cluster recovery. No automatic cron schedule or external storage bucket is added.

The Settings JSON export remains a signed-in user's own unencrypted download, not an administrator backup.

## Liveness, smoke checks and rollback

- `/api/health?mode=live`: cheap liveness without DB access.
- `/api/health`: connectivity readiness, returns only ready/unavailable with HTTP 200/503 and `no-store`.
- `/api/public/health`: equivalent externally reachable endpoint when a published-site access gate is enabled.

CI can run `bun run verify:deploy` with `DEPLOY_URL` and, if needed, `VERCEL_AUTOMATION_BYPASS_SECRET`. A nonzero exit blocks release promotion. Authenticated workflows need separate account-level checks. The script does **not** automatically invoke Vercel Instant Rollback; wire rollback in the deployment pipeline with its own credentials and approval policy. No deployment or publish was performed here.

## Daily care tools

- Scan & Log has Voice mode (`/log?mode=voice`): browser SpeechRecognition in en-IN/hi-IN, interim transcript, 60-second sessions, editable text and three explicitly labelled sample phrases. Unsupported/denied capture uses text, not fake recognition. Structured Groq extraction is bounded and conservative; every value is reviewed, validated and saved through the existing checkup mapper. Voice questions stay editable in the notebook and are never auto-sent.
- `/pills` manages up to 100 user-owned medications (at most four times per day), validates schedules, supports pause/edit/delete and idempotent Taken/Skip/Snooze. Daily planned-dose snapshots preserve adherence after later schedule changes. Seven-day summaries include historical logs; older unobserved days are inferred from the current schedule, so this is a personal tracking aid, not a certified clinical adherence measure. Schedule lists show 20 at a time; full exports use 100-row cursor pages.
- Prescription medication transcription runs only after the existing moderation gate accepts the upload. Unknown fields remain blank and require confirmation in a separate review form; no medicine is auto-added.
- Browser notifications require explicit permission, respect quiet hours and run only while the app is open. No push subscription or background delivery is claimed. Calendar downloads use RFC 5545 CRLF, UTF-8 line folding, local floating start times, daily recurrence with prescribed duration and display alarms. Import and enable notifications in the phone's calendar; re-import after schedule changes and remove obsolete imported events. Calendar apps control alarm delivery.
- Medication schedules/adherence are part of the AI background reference, optional doctor PDF, JSON export, private encrypted backup and account deletion. Sample schedules stay marked. No new job service, rate limiter, auth, moderation, Google Health or deployment configuration changes.
- Checks use isolated synthetic responses because this is user-managed Supabase project and cannot issue an agent sign-in session. Real microphone recognition, live prescription transcription, persistent signed-in saves and OS/calendar delivery require the owner's real account/device verification before calling this a production launch.
