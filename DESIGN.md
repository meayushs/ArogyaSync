# ArogyaSync Design System (`DESIGN.md`)

ArogyaSync is a calm, clinical-grade personal health record built for Indian households. Every screen prioritizes legibility, numerical alignment, low visual noise, WCAG AA contrast across light and dark modes, and respectful medical clarity — never flashy consumer-AI aesthetics.

---

## 1. Brand & Aesthetic Principles

- **Tone:** Calm, trustworthy, clinical, understated. Supports conversations with a doctor; never diagnoses or dramatizes readings.
- **Clinical attribution & data-flow precision:** Attribute Dr. Prateek Jain, BHMS strictly to health literacy & UX review (never "certified" or "clinically validated"), cite WHO/AHA/ICMR-NIN for reference ranges, and distinguish Supabase Mumbai (`ap-south-1`) storage from external Groq AI inference. Centralize attribution text in `src/lib/clinical-attribution.ts`.
- **Anti-slop discipline:**
  - NO purple, indigo, cyan, or neon gradients.
  - NO aurora meshes, floating glowing orbs, or gratuitous frosted-glass blur stacking. (Keep ambient background tints subtle and purposeful only on Auth/Legal shells and the Overview hero header if explicitly preserved by the product owner.)
  - NO sparkle/magic-wand/robot clichés in icons or chrome. Use uniform `lucide-react` clinical icons (`strokeWidth: 1.5–1.85`, active nav `2`).
  - NO emoji clutter or robotic filler copy.
- **Surface depth discipline:**
  - **Desktop (`>= 768px`):** Subtle 1px hairline borders on elevated cards (`--card`) resting on the periwinkle/midnight canvas (`--background`).
  - **Mobile (`< 768px`):** Strict **max-1 tonal surface layer** above the canvas. Unwrap outer section wrappers (`border-0 bg-transparent p-0`), render repeating sub-items as inset-divided rows inside a single tonal card (`--surface-mobile`). Zero box-in-box borders.

---

## 2. Color System (Exact Hex & CSS Token Mapping)

### Light Mode (`:root`)
| Token | Hex | OKLCH / Source | Usage |
| --- | --- | --- | --- |
| `--background` | `#D4DCF0` | `oklch(0.894 0.029 268.3)` | App canvas base (misty periwinkle) |
| `--canvas-top` | `#CFD8EE` | `oklch(0.882 0.032 267.9)` | Top header & gradient start |
| `--canvas-bottom` | `#DAE1F3` | `oklch(0.91 0.026 268.8)` | Bottom gradient end |
| `--card` / `--surface-mobile` | `#FFFFFF` | `oklch(1 0 0)` | Elevated primary card surface & popovers |
| `--secondary` / `--muted` | `#EEF2FC` | `oklch(0.961 0.014 268.5)` | Recessed tracks, secondary surfaces, subtle badges |
| `--border` | `#E8EDF8` | `oklch(0.946 0.016 266.3)` | Cool hairline dividers (desktop cards, tables) |
| `--input` | `#E2E8F5` | `oklch(0.93 0.019 266)` | Form input & quiet button borders |
| `--foreground` | `#141824` | `oklch(0.211 0.025 270)` | Primary ink (midnight charcoal) |
| `--muted-foreground` | `#4E5668` | Refined cool slate | Secondary text & labels (5.15–5.62:1 on canvas, 7.36:1 on white) |
| `--primary` | `#394988` | French Blue | Primary CTA, active Tier-1 nav pill, focus ring (8.1:1 with `#FFFFFF`) |
| `--primary-hover` | `#2E3B6E` | Deep French Blue | Primary button hover |
| `--primary-foreground` | `#FFFFFF` | White | Text/icon on `--primary` |
| `--nav-pill-border` | `#AED5F5` | Icy Blue | 1px outline around active Tier-1 pill |
| `--royal` | `#2B63D9` | `oklch(0.533 0.191 262.7)` | Decorative/chart accent, links, panel icons |
| `--ink` | `#1C202B` | `oklch(0.245 0.022 269.2)` | High-contrast secondary CTA when needed |
| `--brand-name` | `#0B0F17` | Near-black | `ArogyaSync` wordmark only |

### Dark Mode (`.dark`)
| Token | Hex | OKLCH / Source | Usage |
| --- | --- | --- | --- |
| `--background` | `#0F131E` | `oklch(0.188 0.023 268.7)` | App canvas base (midnight navy) |
| `--canvas-top` | `#0C101A` | `oklch(0.178 0.023 268.7)` | Top header & gradient start |
| `--canvas-bottom` | `#131826` | `oklch(0.2 0.026 269)` | Bottom gradient end |
| `--card` | `#171C2B` | `oklch(0.229 0.03 269.8)` | Elevated primary card surface (desktop) |
| `--surface-mobile` | `#141B29` | Stepped slate navy | Unified mobile tonal surface (`--shadow-mobile`) |
| `--secondary` / `--muted` | `#1E2538` | `oklch(0.267 0.037 268.3)` | Recessed tracks, nested tonal wells |
| `--border` | `#252C42` | `oklch(0.297 0.041 270.2)` | Hairline borders & dividers |
| `--input` | `#2F3853` | `oklch(0.345 0.047 269.2)` | Form input & quiet button borders |
| `--foreground` | `#F0F3FA` | `oklch(0.964 0.01 267.4)` | Primary ink |
| `--muted-foreground` | `#8E98B2` | `oklch(0.681 0.04 268.7)` | Secondary text & labels (~5.6:1 on `#171C2B`) |
| `--primary` | `#AED5F5` | Icy Blue | Primary CTA, active Tier-1 nav pill, focus ring (5.3:1 with `#394988` ink) |
| `--primary-hover` | `#99C8F2` | Soft Icy Blue | Primary button hover |
| `--primary-foreground` | `#394988` | French Blue | Text/icon on `--primary` |
| `--nav-pill-border` | `#394988` | French Blue | 1px outline around active Tier-1 pill |
| `--royal` | `#6FA0FA` | Bright royal blue | Chart accent, panel icons, links (5.87–6.63:1 on dark surfaces) |
| `--brand-name` | `#F8FAFC` | Crisp off-white | `ArogyaSync` wordmark only |

### Clinical Status Zones (Semantic Only)
| Zone | Light Ink | Light Tint | Dark Ink | Dark Tint | Solid Fill w/ White Text (Proposed) |
| --- | --- | --- | --- | --- | --- |
| Normal / Optimal | `#047857` | `#ECFDF5` | `#34D399` | `rgb(16 185 129 / 0.16)` | `#047857` |
| Borderline / Attention | `#A84B07` | `#FEF3C7` | `#FBBF24` | `rgb(245 158 11 / 0.18)` | `#A84B07` |
| High / Danger | `#BE123C` *(refined from `#E11D48` for AA small text: 6.2:1 on `#FFF1F2`)* | `#FFF1F2` | `#FB7185` | `rgb(244 63 94 / 0.18)` | `#BE123C` *(never white on `#FB7185`)* |

> **Accessibility rule:** Never pair white `#FFFFFF` text with dark-mode `#FB7185` (`2.8:1` FAIL). Solid danger action buttons and unread alert badges must use `#BE123C` with `#FFFFFF` ink (or dark `#141824` ink on `#FB7185`).

### Print Mode (`@media print`)
Force strictly light, ink-safe tokens on paper regardless of active `.dark` class:
- Canvas/Cards/Sections: `#FFFFFF`, shadow `none`, borders `#D8DEE9`.
- `--foreground`: `#141824`, `--muted-foreground`: `#475569` *(fixes dark-mode `#8E98B2` low-contrast washout on paper)*.
- Zone inks forced to light values (`#047857`, `#B45309`, `#BE123C`).
- Hide `header[data-shell]`, `footer[data-shell]`, `nav[aria-label="Main"]`, `.auth-wave`, toasters, interactive buttons, and `.no-print` (preserving article `<header>` blocks inside `/privacy`, `/terms`, and `/e/$token`).

---

## 3. Typography

| Role | Family | Weights | Scale / Tracking | Usage |
| --- | --- | --- | --- | --- |
| Brand & UI labels | `Lexend` (`--font-brand`) | 500, 600 | `-0.02em` wordmark, `-0.01em` option labels | Logo wordmark, legal headings, onboarding titles, export options |
| Body & headings | `Plus Jakarta Sans` (`--font-sans`) | 400, 500, 600, 700 | Page `h1`: `clamp(2rem, 4.5vw, 3rem)` / `1.06–1.08` / `-0.03em` to `-0.04em`; Section `h2`: `1.25rem–1.5rem`; Body: `14–15px` / `1.55–1.7`; Labels: `11–13px` | All UI copy, headings, buttons, forms |
| Numeric data (`.num`) | `Manrope` (`--font-num`) | 500, 600, 700 | `tabular-nums lining-nums`, `-0.02em` | **Mandatory** on every reading, BP, dose time, kcal, percentage, countdown, SHA-256 digest, chart tick, and date |

- Minimum label text size: `11px` (`text-[11px]`). Avoid `10px` except strictly constrained compact chart axes.
- Inputs on mobile (`< 768px`): `text-base` (`16px`) minimum to prevent iOS Safari focus auto-zoom.

---

## 4. Layout, Spacing, Radii & Density

- **Container:** `max-w-7xl` (`1280px`), horizontal gutters `px-4 sm:px-6 lg:px-8`.
- **Breakpoints verified:** `360px`, `390px` (mobile), `768px` (tablet), `1280px`, `1440px` (desktop).
- **Primary page vertical rhythm:** `space-y-6 md:space-y-8` between sections; `p-5 sm:p-6 md:p-7` card padding on desktop; `p-4` on mobile single-layer tonal cards.
- **Border radii:**
  - Hero / primary outer surface: `rounded-[28px]` (Overview hero) / `rounded-2xl` (`16px` standard card).
  - Inner wells / rows / secondary tiles: `rounded-xl` (`12px`).
  - Form inputs: `rounded-2xl` (`16px`, `h-11` / `44px`).
  - Primary/quiet buttons, pills, segmented controls, badges: `rounded-full` (`9999px`).
  - Custom checkboxes: `rounded-[6px]` (`18px × 18px` visible box inside `>= 40–44px` clickable label).
- **Touch targets:** Every interactive control on mobile (`< 768px`) must have at least `44px × 44px` hit area (directly `min-h-11` or via `.tap` invisible expanded pseudo-element).
- **Control hierarchy (two-tier pill rule):**
  - **Tier 1 (`tone="theme"`):** Solid `--primary` active thumb (`#394988` Light / `#AED5F5` Dark) reserved strictly for top/bottom navigation bars and page-level sub-section switchers (`Calorie Counter | Smart Pill Reminders`, `Privacy Policy | Terms of Service`).
  - **Tier 2 (`tone="neutral"`):** Recessed `--secondary` track with elevated `--card` thumb for all inline toggles (`Lab report | Rx / Strip`, `Servings | Grams`, `Daily | 7-day avg`, `0.5× | 1× | 1.5× | 2×`, date ranges, prescription patterns, dose actions).
- **Form controls:** Never mix raw native `<input type="checkbox">` or `<select>` inside refined card flows. Reuse Radix `CheckboxPrimitive` (18px box, `1.5px` stroke, `--primary` checked fill) and Radix `Select` across all features.

---

## 5. Elevation & Borders

- `--shadow-card`: Light `0 10px 30px oklch(0.28 0.068 269.9 / 0.06)` · Dark `0 10px 30px oklch(0 0 0 / 0.28)`.
- `--shadow-pop`: Light `0 18px 44px -14px oklch(0.28 0.068 269.9 / 0.22)` · Dark `0 18px 44px -14px oklch(0 0 0 / 0.6)`.
- `--shadow-knob`: Crisp tactile elevation for toggle thumbs and radio knobs.
- Mobile tonal cards use whisper shadow (`0 1px 3px rgba(15,23,42,0.05)` light / `0 1px 3px rgba(0,0,0,0.25)` dark) with zero stacked borders.

---

## 6. Motion & Micro-Interactions

- **GPU-only rule:** Animate exclusively `transform`, `opacity`, and `clip-path`. Never animate `width`, `height`, `margin`, or `padding` on layout transitions.
- **Durations & curves:**
  - Route / content enter (`.main-page-enter`): `210ms cubic-bezier(0.22, 1, 0.36, 1)` (`opacity: 0 → 1`, `translate3d(0, 6px, 0) → 0`). Single canonical definition in `src/styles.css`.
  - Micro feedback (`.press-feedback`): `100ms ease-out`, `scale(0.98)` on press.
  - Liquid nav pill (`LiquidTabPill`): WAAPI `clip-path`, `FRONT_MS 185ms`, `TAIL_DELAY_MS 45ms`, `TAIL_MS 235ms`.
  - Segmented pill sliders (`SquashToggle`): `springSnappy` (`stiffness: 500, damping: 28`).
  - Dialogs / modals / drawers: `<= 320–400ms` fade + subtle vertical settle.
  - Theme toggle (`ThemeToggle`): `420ms cubic-bezier(0.22, 1, 0.36, 1)` dual celestial arc (`Sun ↔ Moon`) keeping both icons mounted.
  - Liquid heart gauge (`LiquidHeart`): `4.8s` / `6s` linear wave drift clipped cleanly inside heart silhouette.
  - Liquid-fill progress bars (adherence, calorie budget, medicine stock gauge): `500ms cubic-bezier(0.22, 1, 0.36, 1)` `transform: scaleX(...)` fill transitions (`origin-left`).
  - Progress button (`ProgressButton`): pill `h-11` → sleek `10px` rounded tube with `scaleX` bar → emerald check pill.
  - Pointer micro-tilt (`DesktopTilt`): clamped `<= 3°` hover tilt strictly on the desktop **Emergency QR preview card** (`@media (hover: hover) and (pointer: fine)` only; zero tilt on touch devices or data/reading cards).
  - Mobile bottom sheets: `MedicationEditor` opens inside a bottom `Sheet` (`max-h-[90dvh] rounded-t-3xl`) on viewports `< 768px`, keeping inline layout on desktop.
- **Accessibility:** Honor `@media (prefers-reduced-motion: reduce)` globally by disabling wave loops, transitions, morphs, and tilt while keeping full instant visual feedback.

---

## 7. Data Visualization & Empty / Loading / Error States

- **Charts:** Always pair direct metric color with legend labels, `tabular-nums` ticks, readable grid contrast, and crisp reference bands (WHO/clinical cutoffs).
- **Sparklines (`LabTrendWatcher`):** Pair mini bar visualizations with an accessible `aria-label` describing count, earliest→latest value, and trend direction.
- **Loading:** Dimension-matched `<Bone />` skeletons (zero CLS) for every async panel (`LabTrendWatcher`, `AutomationPanels`, `EmergencyCareModal`, `TrendInsightCard`, `CalorieCounter`). Never flash "empty" before data finishes loading.
- **Empty states:** Calm dashed/tonal card with clear next action button and single muted clinical icon.
- **Error states:** Crisp `role="alert"` inline banner with `zone-danger` icon, human-readable message, and retry trigger. Never leak raw stack traces or provider secrets.
- **QR codes:** Always render inside a `#FFFFFF` quiet zone with crisp `#141824` modules regardless of dark mode.
