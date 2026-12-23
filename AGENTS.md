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

- Health records live in the browser (`src/lib/health/store.tsx`, localStorage) and are empty during server render; every page waits for `ready` before showing dated content. Why: the demo has no sign-in and dates format in the visitor's timezone.
- Clinical rules (bands, reference ranges, parsing, diet picks) are pure functions in `src/lib/health/`, tested in `src/test/health-rules.test.ts`. Why: one source of truth for chart, badges and PDF.
- Micro-interactions are reusable pieces in `src/components/craft/`, all using the springs in `src/lib/motion.ts`. Why: consistent physics.
- AI calls go through server functions in `src/lib/kaya.functions.ts` (Groq key read on the server only) and return `{ ok: false }` on any failure; the page then uses the local fallback in `src/lib/health/kaya.ts`. Why: the demo must work without a key.
- `tesseract.js` and `jspdf` are imported dynamically inside click handlers only. Why: they are browser-only and heavy.
