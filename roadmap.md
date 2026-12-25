# Roadmap

- [x] Supplied transparent blue cross and Lexend lettering in header, auth and footer, matching favicon; checked at 375px and 1280px in both themes (signed-in screens used a stand-in session)

- [x] Full-body metrics (ranges, parser, balanced home page)
- [x] PDF upload and editable review step
- [x] Dark/light theme toggle
- [x] Sign up / log in with private records
- [x] KayaSaiyam AI live answers with full metrics, no stock replies
- [x] Bug sweep
- [ ] Sign up with a real email once to confirm accounts and live AI end to end (needs the owner's inbox)
- [x] Report reader: blood pressure and heart rate only when present, Total / HDL ratio with or without spaces
- [x] Records, profile and AI exchanges stored in MongoDB Atlas
- [ ] Sign in once and confirm records load and save on the preview and on the published site (signed-in checks are not available to the agent on this project)
- [x] Panel Detail pop-up (opens from a panel card)
- [x] Edit Metric pop-up (correct a saved value from history)
- [x] Manrope numbers and the seven kit controls (stepper, ticked progress, slider, pop-up window, pointer pop-up, pagination, radio)
- [x] Profile avatar with hover menu (Profile, Settings, Logout)
- [x] Health profile page saved to MongoDB and sent to KayaSaiyam AI
- [x] Settings page: theme, units, AI style, password, data export, clear AI history, delete account
- [ ] Owner to confirm with a real account: change password, and delete a throwaway account end to end (signed-in checks are not available to the agent on this project)
- [x] Heart balance gauge, single sticky top bar with pill nav, phone bottom dock, wider container and section headers
- [x] Restore email verification link, inbox state and 60-second resend cooldown
- [x] Sync MongoDB profile on confirmed sign-in through the existing signed-in server function
- [ ] Owner to restore ConfirmationURL in the Supabase Confirm signup email if changed to Token, and verify with a real inbox
- [x] KayaSaiyam AI as a free conversation: proportional replies, earlier turns sent along, real error messages
- [ ] Owner to check the Groq key's access to llama-3.3-70b-versatile (Groq answers 404 for it, so openai/gpt-oss-120b is answering)
- [x] Phone audit (320–767px): no sideways scrolling, 44px tap areas, dock 12px from the edges, stacked review cards, phone chart, full-width history search, pinned AI question bar, pop-ups that fit the screen; desktop layout unchanged
- [ ] Owner to try the phone layout once on a real iPhone and Android phone (checked here in a simulated touch browser only)

- [x] Subtle enter-only page and section reveals with reduced-motion support; navigation, scroll and form state checked with a stand-in session

- [x] Opacity-only fades, stable scrollbar gutter, and supplied responsive header logo; checked at 320–1280px and with reduced motion using a stand-in session

- [x] Transparent inline header branding, theme colors and matching favicon; checked both themes at 320–1280px with a stand-in session

- [x] Footer with link columns and flower doodle, Sun/Moon theme button
- [x] Footer icons: GitHub, LinkedIn, X, Email (owner's links)
- [ ] LinkedIn and X addresses, and Privacy and Terms pages, still to come from the owner

- [x] Smartwatch card (Google Health): connect, sync, sample watch data, Overview status, watch chart on Trends
- [ ] Owner to add GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI, then connect a real Google account once (the live Google sync has not been run against Google)

- [x] Instant switching between the four main pages: sign-in confirmed once instead of on every switch, pages fetched ahead, tab pill in step with the page, short fade that never goes blank
- [ ] Owner to try the switching once on the demo site with a real account and on a real phone (timed here with a stand-in session only)

- [x] Radio dots re-centred everywhere (16px face, 8px dot) and Sun/Moon button in amber and indigo with a quicker side-by-side swap

- [x] Deep navy tab pill with a light-blue edge, on the top bar and the phone dock
- [x] Safety and document check before every report or prescription scan, and on KayaSaiyam AI attachments
- [x] KayaSaiyam AI attachments: paperclip, preview, checking state, attachment badge, refusal notice
- [x] Vitals Trends: 24H to All plus Custom Range, filters by metric, source and status, Reset, empty state
- [ ] Owner to try one real report, one prescription and one unrelated photo while signed in (the check was run against Groq directly and the screens with a stand-in session)
- [ ] Owner to add the new Groq key on Vercel too, and note Groq's free tier allows about two image checks a minute

- [x] Controls in Charcoal Blue (light) and Icy Blue (dark); tab pill with the matching 1px border

- [x] Profile photo: safety-only check on the server before it is saved, shrunk on the device, "Checking photo..." state, refusal notice
- [ ] Owner to try a real profile photo while signed in (the check was run against Groq directly and the screen with a stand-in session; no nude, sexual, gory or self-harm test image was used)

- [x] Smartwatch steps from Google's daily totals, sleep reconciled, days on the user's own clock; a repeat sync replaces a day's values
- [ ] Owner to press Sync Now once with a real Google account and compare today's steps with the Google Health app (checked here with a stand-in for Google only)

- [x] Overview polish: eighth summary card, no panel hearts, one primary CTA, matching stat cards, typed AI draft handoff; verified at 375px, 768px and 1280px in both themes with a stand-in session

- [x] Overview: all 14 contrast, copy, consolidation, chevron and secondary-button refinements; verified at 375px and 1280px in both themes with an isolated sample session, Axe amber contrast passes, 88 tests pass.

- [x] Overview: all 15 targeted Normal contrast, copy, footer, trust-card, reference-info, secondary-sync and amber-stat refinements verified at 375px and 1280px in both themes with an isolated sample session; Normal/amber Axe contrast passes, zero-count stat stays neutral, 88 tests pass.

- [x] Login/sign-up split-card redesign; checked 375px and 1280px in both themes, password visibility, validation, independent gender/email controls, verification cooldown and reset notices (simulated responses); authentication unchanged.

- [x] Edge-to-edge login with distinct light/dark cards; verified 375px, 1280×720 and 1440×900 in both themes, complete laptop form without clipping, mobile scrolling, gender/email independence, password visibility, validation and simulated verification/reset notices; 88 tests pass.

## Production readiness
- [x] Bounded record and saved-conversation pages, injection guards, WebP/JPEG copies, progressive controls, strong new-password checks; existing optimistic rollback and skeletons preserved.
- [x] Headers, metadata-only logging, admin-only metrics, readiness/liveness, deadlines, user-scoped durable deduplication and optional OTLP hook.
- [x] Optional Redis REST cache/circuit with direct/browser fallback, focused tests, operational README and deployment smoke check. Raw TCP Redis, pooled/global request state and manual compression intentionally excluded for this runtime.
- [x] Verified 375/768/1280 in both themes with an isolated sample session: layouts, gender/email, strong-password validation, older pages, WebP preparation, chat failure feedback and complete paginated JSON downloads. Live readiness and anonymous internal-route denial pass; 117 tests pass. Real account, Redis, collector and Vercel deployment checks unavailable.
- [x] Encrypted on-demand snapshot streams complete authenticated chunks in tests; CRON_SECRET saved, no external bucket. Atlas policy/restore drill remain the owner’s deployment check; live cluster snapshot download was not exercised.
- [x] Keep current processing, as confirmed: browser OCR/PDF and foreground watch sync. Optional Redis/OTLP remain inactive until configured.
- [x] Keep provider limits, as confirmed; no custom request limiter or auth throttling.

## Daily care tools
- [x] Reviewed Hindi/Hinglish/English voice logging and editable AI voice drafts, with unsupported-browser text fallback.
- [x] Private pill CRUD, moderated prescription review, optimistic dose actions/rollback, quiet open-app reminders and recurring calendar export.
- [x] Overview live cards, medicine/adherence AI context, optional PDF and paginated JSON export, backup and complete account cleanup.
- [x] 143 tests pass; isolated 375px/1280px checks pass in both themes, including listening simulation, text fallback, pill CRUD/adherence/rollback, calendar/JSON/PDF downloads and synthetic prescription PDF review. Build clean.
- [ ] Owner to verify actual microphone recognition, live Groq prescription extraction and AI context, persistent signed-in saves, OS notifications and calendar import on real phones. User-managed Supabase cannot issue an agent session; no publication or real-device delivery verification performed.

## Interaction polish
- [ ] Shared confirmation feedback, icon morphs, selected mask reveals and reduced-motion safeguards.
- [ ] Task continuity, focus overlays, mobile hit areas and progressive medicine controls; preserve services and navigation.
- [ ] Full tests and 375px/1280px light/dark browser checks, including reduced motion and failed saves.
