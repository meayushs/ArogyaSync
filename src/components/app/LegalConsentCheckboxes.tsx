import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight, Check } from "lucide-react";
import { useEffect, useState } from "react";
import {
  EMPTY_LEGAL_CONSENT,
  LEGAL_STORAGE_KEY,
  LEGAL_UPDATED_EVENT,
  canToggleLegalCheckbox,
  isLegalDocAccepted,
  isLegalDocVisited,
  markLegalVisited,
  readLegalConsent,
  type LegalConsentState,
  type LegalDoc,
  type LegalOrigin,
} from "@/lib/legal";
import { cn } from "@/lib/utils";

const META: Record<LegalDoc, { href: string; label: string; prompt: string }> = {
  privacy: {
    href: "/privacy",
    label: "Privacy Policy",
    prompt: "Open Privacy Policy first to review and accept.",
  },
  terms: {
    href: "/terms",
    label: "Terms of Service",
    prompt: "Open Terms of Service first to review and accept.",
  },
};

/**
 * Visited-first unbundled legal consent checkboxes for Sign In and Sign Up.
 * - Links open in a new tab so typed Email/Password stay preserved in React state (never written to storage).
 * - Cross-tab `storage` + focus listeners unlock checkboxes immediately on visit and auto-check on accept.
 * - Clicking a locked checkbox runs a calm micro-shake and highlights its `↗` link instead of ticking.
 */
export function LegalConsentCheckboxes({
  origin = "signup",
  privacyChecked,
  termsChecked,
  onPrivacyChange,
  onTermsChange,
}: {
  origin?: LegalOrigin;
  privacyChecked: boolean;
  termsChecked: boolean;
  onPrivacyChange: (checked: boolean) => void;
  onTermsChange: (checked: boolean) => void;
}) {
  const reduced = useReducedMotion();
  // Start from the SSR-safe empty state and hydrate localStorage inside useEffect to prevent mismatches.
  const [consent, setConsent] = useState<LegalConsentState>(() => ({ ...EMPTY_LEGAL_CONSENT }));
  const [lockedHint, setLockedHint] = useState<LegalDoc | null>(null);
  const [shakeKey, setShakeKey] = useState<{ doc: LegalDoc; n: number } | null>(null);

  // Sync live across tabs whenever /privacy or /terms marks visited or accepted.
  useEffect(() => {
    const sync = () => {
      const next = readLegalConsent();
      setConsent(next);
      if (isLegalDocAccepted("privacy", next)) onPrivacyChange(true);
      if (isLegalDocAccepted("terms", next)) onTermsChange(true);
      setLockedHint((prev) => (prev && isLegalDocVisited(prev, next) ? null : prev));
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === LEGAL_STORAGE_KEY || e.key === null) sync();
    };
    sync();
    window.addEventListener("storage", onStorage);
    window.addEventListener(LEGAL_UPDATED_EVENT, sync);
    window.addEventListener("focus", sync);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(LEGAL_UPDATED_EVENT, sync);
      window.removeEventListener("focus", sync);
    };
  }, [onPrivacyChange, onTermsChange]);

  const handleToggle = (doc: LegalDoc, current: boolean, setChecked: (v: boolean) => void) => {
    const latest = readLegalConsent();
    setConsent(latest);
    if (!canToggleLegalCheckbox(doc, latest)) {
      setLockedHint(doc);
      setShakeKey((prev) => ({ doc, n: (prev?.n ?? 0) + 1 }));
      return;
    }
    setLockedHint((prev) => (prev === doc ? null : prev));
    setChecked(!current);
  };

  const handleOpenLink = (doc: LegalDoc) => {
    const next = markLegalVisited(doc);
    setConsent(next);
    setLockedHint((prev) => (prev === doc ? null : prev));
  };

  return (
    <div className="grid gap-1 pt-0.5">
      {(["privacy", "terms"] as const).map((doc) => {
        const meta = META[doc];
        const checked = doc === "privacy" ? privacyChecked : termsChecked;
        const setChecked = doc === "privacy" ? onPrivacyChange : onTermsChange;
        const unlocked = canToggleLegalCheckbox(doc, consent);
        const shaking = shakeKey?.doc === doc;
        const highlighted = lockedHint === doc;

        return (
          <motion.div
            key={shaking ? `${doc}-${shakeKey.n}` : doc}
            initial={false}
            animate={
              shaking && !reduced
                ? { x: [0, -5, 5, -3, 3, 0] }
                : { x: 0 }
            }
            transition={reduced ? { duration: 0 } : { duration: 0.26, ease: "easeInOut" }}
            className={cn(
              "flex min-h-9 items-start gap-2.5 rounded-xl px-1.5 py-1.5 transition-colors max-md:min-h-11",
              highlighted && "bg-secondary/60",
            )}
          >
            {/* Custom Radix checkbox: uses CSS var directly so `.auth-form button.bg-primary` never overrides rounded-[6px]. */}
            <CheckboxPrimitive.Root
              id={`auth-legal-${doc}`}
              checked={checked}
              aria-describedby={highlighted ? `auth-legal-hint-${doc}` : undefined}
              onCheckedChange={() => handleToggle(doc, checked, setChecked)}
              className={cn(
                "tap relative mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-[6px] border-[1.5px] outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
                checked
                  ? "border-[var(--auth-control)] bg-[var(--auth-control)] text-[var(--auth-control-ink)]"
                  : unlocked
                    ? "border-[var(--auth-control)]/45 bg-card hover:border-[var(--auth-control)]"
                    : "cursor-not-allowed border-border bg-card/60",
              )}
            >
              <CheckboxPrimitive.Indicator className="grid place-items-center text-current">
                <Check aria-hidden size={12} strokeWidth={2.75} />
              </CheckboxPrimitive.Indicator>
            </CheckboxPrimitive.Root>

            <span className="min-w-0 flex-1 font-brand text-[13px] font-normal leading-snug text-[var(--auth-ink)]">
              <span
                onClick={() => handleToggle(doc, checked, setChecked)}
                className={cn("select-none", unlocked ? "cursor-pointer" : "cursor-not-allowed")}
              >
                I have read and agree to the{" "}
              </span>
              <a
                href={`${meta.href}?from=${origin}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => handleOpenLink(doc)}
                className={cn(
                  "auth-switch group inline-flex items-center gap-0.5 rounded-xs py-0.5 font-semibold underline underline-offset-4 outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                  highlighted && "text-[var(--auth-control)] ring-2 ring-[var(--auth-control)]/30",
                )}
              >
                {meta.label}
                <ArrowUpRight
                  aria-hidden="true"
                  size={14}
                  strokeWidth={1.75}
                  className="shrink-0 transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transition-none"
                />
              </a>
            </span>
          </motion.div>
        );
      })}

      {lockedHint && (
        <p
          id={`auth-legal-hint-${lockedHint}`}
          role="status"
          aria-live="polite"
          className="px-1.5 pt-0.5 text-xs font-medium text-zone-borderline"
        >
          {META[lockedHint].prompt}
        </p>
      )}
    </div>
  );
}
