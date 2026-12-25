<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Health records, profiles and AI exchanges live in MongoDB Atlas (`checkups`, `users`, `ai_consultations`), reached only through signed-in server functions in `src/lib/records.functions.ts`; `src/lib/mongo.server.ts` opens one connection per request with `MONGODB_URI` from `process.env` and closes it, and every query filters by the verified user id. Why: the user chose MongoDB, the connection string must never reach the browser, and requests cannot share a connection on this runtime.
- New Supabase Edge Functions cannot be created in this project, so the MongoDB API is server functions, not a `mongodb-api` Edge Function. Why: the platform blocks writes under `supabase/functions/`.
- `src/lib/health/rows.ts` is the only mapping between app entries and stored checkups (`panels.coreVitals`, `glycemic`, `lipid`, `liver`, `kidney`, `cbc`, `thyroidVitamins`); an unmeasured value is absent, never 0. Why: browser and server share one shape. Supabase is used for sign-in only; its `health_entries` and `profiles` tables are no longer read.
- Signed-in pages live under `src/routes/_authenticated/` (client-only gate); `/auth` and `/reset-password` are the only public pages. Why: the session lives in the browser.
- The gate reads the user through `signedInUser()` in `src/lib/session-user.ts`, which confirms with Supabase once per identity and is cleared by the one auth listener in `__root.tsx`; child routes have no `beforeLoad` or blocking loader, and `AppShell` takes the active tab and the page fade key from the rendered match, not the pending location. Why: a network check on every navigation held the old page for about a second while the tab pill had already moved.
- Clinical rules (bands, reference ranges, parsing, diet picks) are pure functions in `src/lib/health/`, tested in `src/test/health-rules.test.ts`. Why: one source of truth for chart, badges and PDF.
- Micro-interactions are reusable pieces in `src/components/craft/`, all using the springs in `src/lib/motion.ts`. Why: consistent physics.
- AI calls go through signed-in server functions in `src/lib/kaya.functions.ts`, not Supabase Edge Functions; the server reads the user's latest values from MongoDB itself, calls Groq with the key from `process.env`, and returns `{ ok: false, reason, detail }` on failure, which the page shows as an error together with the provider's own message. The notebook conversation is free text with the recent turns sent from the page (`recentTurns` in `src/lib/health/kaya.ts`); only the report explainer and meal swaps ask for JSON. There are no stock answers. Why: this stack does not run Edge Functions, and the user asked for no demo replies.
- The theme is a `dark` class on `<html>`, set before paint by the script in `src/lib/theme.ts`; colours come only from the tokens in `src/styles.css`. Why: no flash, and charts follow the theme.
- `tesseract.js`, `pdfjs-dist` and `jspdf` are imported dynamically inside click handlers only. Why: they are browser-only and heavy.
- `src/lib/health/profile.ts` is the only place for health-profile fields, app preferences, unit conversion and the profile text sent to the AI; profile and preferences live in the user's `users` document. Blood sugar is always stored in mg/dL and converted only for display through `useGlucose()`. Why: one shape for browser, server and AI, and stored values never depend on a display choice.
- Account deletion is the `deleteAccount` server function calling `src/lib/account.server.ts`: it takes the user id from the verified token only, deletes the MongoDB documents first and the Supabase sign-in last with the admin client. Why: Edge Functions cannot be created here, and a half-finished delete must not leave health data without an owner.
- Phone fixes add `max-md:` / `max-sm:` classes (or `useIsMobile`) and never edit classes that apply from 768px; small controls get the `tap` utility (invisible 44px tap area). Why: desktop must stay exactly as it is.
- Google Health (smartwatch) is custom per-user OAuth in `src/lib/watch.server.ts`, called from signed-in server functions in `src/lib/watch.functions.ts` and the two server routes under `src/routes/api/auth/google-health/`; the user is carried through Google by a one-time ticket in `state` (MongoDB `oauth_states`), tokens are stored AES-GCM encrypted in `health_connections`, and watch days are saved as `checkups` with `source: "watch"` and an id derived from user and day. Normalising Google's data points is pure code in `src/lib/health/watch.ts`. Steps are read with `dataPoints:dailyRollUp` and sleep with `dataPoints:reconcile`, over the seven civil days ending on the date the browser sends; each watch value is written by field so a re-sync replaces it. Why: the session lives in the browser so a plain link carries no identity, tokens must never reach the browser, and a repeat sync must update a day rather than duplicate it.
- Every uploaded report, prescription or KayaSaiyam AI attachment passes `moderateUpload` (`src/lib/moderation.server.ts`) before it is read or answered: file checks, then a strict JSON classification by a Groq vision model. The browser sends only a shrunk WebP/JPEG copy (`src/lib/health/attachment.ts`); acceptance rules are pure code in `src/lib/health/moderation.ts`. It fails closed and stores nothing. Why: the owner asked for a mandatory server-side check, and request bodies must stay under the hosting limit.
- The profile photo is written only by `writeAvatar`, called from `setProfilePhoto` after `moderatePhoto` (safety only, never relevance) passes; `updateProfile` ignores the `avatar` field. Why: the photo that is checked must be the one that is stored, and a form save must not bypass the check.
- Vitals Trends ranges, date labels and filters are pure functions in `src/lib/health/trends.ts`; the chosen range and filters live in the URL. Why: page, charts and tests must agree.

- Readiness uses request-local I/O, Redis REST, Mongo deduplication and cursor pages; encrypted backups stream, Atlas owns schedules, logs are metadata-only. Why: bounded private operations.
- Care: signed-in Mongo. Why: privacy.
