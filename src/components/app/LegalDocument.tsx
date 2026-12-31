import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { Link, useNavigate } from "@tanstack/react-router";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, Check, FileText, Mail, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { SquashToggle } from "@/components/craft/SquashToggle";
import { ThemeToggle } from "@/components/craft/ThemeToggle";
import {
  GROQ_DISCLOSURE,
  MEDICAL_REVIEWER,
  REFERENCE_GUIDELINES,
  REVIEWER_FOOTER_SHORT,
  UX_LITERACY_REVIEWER,
} from "@/lib/clinical-attribution";
import {
  COOKIE_POLICY_ROWS,
  DATA_RIGHTS_ROWS,
  INDIAN_LEGAL_REFERENCES,
  LEGAL_ADDRESS,
  LEGAL_DATE,
  LEGAL_EMAIL,
  LEGAL_GRIEVANCE_OFFICER,
  LEGAL_JURISDICTION,
  LEGAL_VERSION,
  isLegalDocAccepted,
  markLegalAccepted,
  markLegalVisited,
  readLegalConsent,
  resolveLegalBackTarget,
  type LegalDoc,
  type LegalOrigin,
} from "@/lib/legal";
import { signedInUser } from "@/lib/session-user";
import { cn } from "@/lib/utils";
import { BrandLogo } from "./BrandLogo";
import { btnPrimary, ic } from "./styles";

const EASE = [0.22, 1, 0.36, 1] as const;

const sectionHeading =
  "font-brand text-xl font-semibold leading-snug tracking-tight text-foreground sm:text-[1.35rem]";
const subHeading =
  "mt-6 font-brand text-[15px] font-semibold leading-snug text-foreground sm:text-base";
const bodyText =
  "mt-2.5 text-[14.5px] leading-[1.7] text-muted-foreground sm:text-[15px]";
const listCls =
  "mt-3 list-disc space-y-2.5 pl-5 text-[14.5px] leading-[1.68] text-muted-foreground marker:text-foreground/35 sm:text-[15px]";
const editorialCard =
  "min-w-0 rounded-2xl border-0 bg-card p-5 text-sm leading-relaxed text-foreground shadow-mobile dark:bg-surface-mobile md:border md:border-border md:bg-card/90 md:shadow-none dark:md:bg-card/70";
const emailLink =
  "rounded-xs font-medium text-primary underline underline-offset-4 transition-opacity [overflow-wrap:anywhere] hover:opacity-80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

function Section({
  number,
  title,
  children,
}: {
  number: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-border/80 pt-7 first:border-t-0 first:pt-0 sm:pt-8">
      <h2 className={sectionHeading}>
        <span className="num mr-2 text-primary">{number}.</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * Persistent shared layout for /privacy and /terms.
 * Stays mounted across Privacy ↔ Terms transitions so the background, header,
 * `← Back` link, and sliding pill switcher never reset or flicker.
 */
export function LegalShell({
  doc,
  from,
  children,
}: {
  doc: LegalDoc;
  from: LegalOrigin | undefined;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const sentinelRef = useRef<HTMLDivElement>(null);

  const [progress, setProgress] = useState(0);
  const [reachedBottom, setReachedBottom] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [alreadyAccepted, setAlreadyAccepted] = useState(false);

  // Immediately record that this legal page has been opened/visited so the auth checkbox unlocks.
  useEffect(() => {
    const next = markLegalVisited(doc);
    const done = isLegalDocAccepted(doc, next);
    setAlreadyAccepted(done);
    setAccepted(done);
    setReachedBottom(done);
  }, [doc]);

  // Smooth GPU-composited reading progress bar driven by scroll position.
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (max <= 8) {
        setProgress(1);
        setReachedBottom(true);
        return;
      }
      const next = Math.min(1, Math.max(0, window.scrollY / max));
      setProgress(next);
      if (next >= 0.96) setReachedBottom(true);
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [doc]);

  // Reliable IntersectionObserver bottom sentinel to unlock the acknowledgment checkbox & button.
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setReachedBottom(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setReachedBottom(true);
      },
      { rootMargin: "0px 0px 48px 0px", threshold: 0.01 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [doc]);

  // Direct single-click return to origin destination (never multi-step history.back loops).
  const goToOrigin = async () => {
    if (
      (from === "signup" || from === "signin" || from === "auth") &&
      typeof window !== "undefined" &&
      window.opener &&
      !window.opener.closed
    ) {
      window.close();
      return;
    }
    const user = from ? null : await signedInUser().catch(() => null);
    const target = resolveLegalBackTarget(from, Boolean(user));
    if (target.to === "/auth") {
      void navigate({ to: "/auth", search: target.search, replace: true });
    } else {
      void navigate({ to: target.to, replace: true });
    }
  };

  const handleAccept = () => {
    if (!accepted || !reachedBottom) return;
    markLegalAccepted(doc);
    setAlreadyAccepted(true);
    toast.success(
      doc === "privacy" ? "Privacy Policy accepted" : "Terms of Service accepted",
    );
    if (typeof window !== "undefined" && window.opener && !window.opener.closed) {
      window.close();
      return;
    }
    void goToOrigin();
  };

  // Switch between Privacy ↔ Terms with replace:true so browser history never stacks.
  const switchDoc = (next: LegalDoc) => {
    if (next === doc) return;
    setProgress(0);
    setReachedBottom(isLegalDocAccepted(next, readLegalConsent()));
    void navigate({
      to: next === "privacy" ? "/privacy" : "/terms",
      search: from ? { from } : {},
      replace: true,
    });
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    }
  };

  const isPrivacy = doc === "privacy";

  return (
    <div className="auth-canvas relative isolate flex min-h-dvh w-full flex-col overflow-x-clip">
      <div
        aria-hidden="true"
        className="auth-wave pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      />

      {/* Subtle GPU-composited top reading-progress bar */}
      <div
        aria-hidden="true"
        className="no-print pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px] bg-transparent"
      >
        <div
          className="h-full origin-left bg-primary transition-transform duration-100 ease-out motion-reduce:transition-none"
          style={{ transform: `scaleX(${progress})` }}
        />
      </div>

      <header data-shell className="relative mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-5 py-4 sm:px-10 sm:py-5 lg:px-16">
        <Link
          to="/"
          className="inline-flex min-h-11 items-center rounded-xl outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        >
          <BrandLogo />
        </Link>
        <ThemeToggle />
      </header>

      <main className="relative mx-auto w-full max-w-[780px] flex-1 px-4 pb-12 pt-2 sm:px-6 sm:pb-16">
        <article className="auth-form legal-article min-w-0 rounded-2xl border p-6 sm:p-10">
          {/* Persistent top bar: clean minimal `← Back` link + sliding pill switcher */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={() => void goToOrigin()}
              className="group inline-flex min-h-10 w-fit items-center gap-1.5 rounded-sm bg-transparent px-0.5 text-sm font-medium text-muted-foreground outline-hidden transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11"
            >
              <ArrowLeft
                {...ic}
                className="transition-transform duration-150 group-hover:-translate-x-0.5 motion-reduce:transition-none"
              />
              <span>Back</span>
            </button>

            <SquashToggle
              tone="theme"
              role="tablist"
              size="sm"
              label="Legal documents"
              value={doc}
              onChange={switchDoc}
              className="max-sm:grid max-sm:w-full max-sm:grid-cols-2"
              itemClassName="min-w-0 px-4 max-sm:px-2.5 max-md:h-11"
              options={[
                {
                  value: "privacy",
                  label: "Privacy Policy",
                  icon: <ShieldCheck size={14} strokeWidth={1.75} />,
                },
                {
                  value: "terms",
                  label: "Terms of Service",
                  icon: <FileText size={14} strokeWidth={1.75} />,
                },
              ]}
            />
          </div>

          {/* Only the inner document body transitions cleanly (instant exit, crisp enter; outer shell stays static) */}
          <motion.div
            key={doc}
            data-content-reveal
            initial={reduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reduced ? { duration: 0 } : { duration: 0.21, ease: EASE }}
          >
            <header className="mt-7">
              <p className="font-brand text-xs font-medium uppercase tracking-[0.1em] text-muted-foreground">
                ArogyaSync Legal &amp; Compliance
              </p>
              <h1 className="mt-2 font-brand text-[clamp(1.75rem,4vw,2.35rem)] font-semibold leading-[1.12] tracking-tight text-foreground">
                {isPrivacy
                  ? "Privacy Policy & Health Consent Notice"
                  : "Terms of Service & Medical Disclaimer"}
              </h1>
              <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
                {isPrivacy
                  ? "How ArogyaSync collects, safeguards, retains, and honours your statutory rights over personal and health information under applicable Indian law, including the Digital Personal Data Protection Act, 2023 (DPDP Act)."
                  : "The terms governing your access to ArogyaSync, acceptable use responsibilities, intellectual property, and our non-medical-device and emergency disclaimers."}
              </p>

              {/* Clean hairline metadata strip */}
              <dl className="mt-5 grid min-w-0 grid-cols-1 gap-3 rounded-2xl border-0 bg-card p-4 text-xs shadow-mobile dark:bg-surface-mobile md:grid-cols-3 md:gap-4 md:border md:border-border md:bg-card/85 md:shadow-none dark:md:bg-card/70">
                <div>
                  <dt className="text-muted-foreground">Document Version</dt>
                  <dd className="num mt-0.5 font-semibold text-foreground">{LEGAL_VERSION}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Last Updated</dt>
                  <dd className="num mt-0.5 font-semibold text-foreground">{LEGAL_DATE}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Governing Jurisdiction</dt>
                  <dd className="mt-0.5 font-semibold text-foreground">{LEGAL_JURISDICTION}</dd>
                </div>
              </dl>
            </header>

            <div className="mt-8 space-y-8">{children}</div>
          </motion.div>

          {/* Scroll-end sentinel observed by IntersectionObserver */}
          <div ref={sentinelRef} aria-hidden="true" className="h-1 w-full" />

          {/* Clean editorial acknowledgment bar */}
          <footer
            aria-label="Document acknowledgment"
            className="no-print mt-9 rounded-2xl border-0 bg-card p-4 shadow-mobile transition-colors dark:bg-surface-mobile md:border md:border-border md:bg-card/90 md:p-5 md:shadow-none dark:md:bg-card/70"
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-3">
                  <CheckboxPrimitive.Root
                    id={`legal-ack-${doc}`}
                    checked={accepted}
                    disabled={!reachedBottom}
                    onCheckedChange={(v) => setAccepted(v === true)}
                    className={cn(
                      "tap relative mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-[6px] border-[1.5px] outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:cursor-not-allowed disabled:opacity-45",
                      accepted
                        ? "border-[var(--auth-control)] bg-[var(--auth-control)] text-[var(--auth-control-ink)]"
                        : "border-[var(--auth-control)]/45 bg-card hover:border-[var(--auth-control)]",
                    )}
                  >
                    <CheckboxPrimitive.Indicator className="grid place-items-center text-current">
                      <Check aria-hidden size={12} strokeWidth={2.75} />
                    </CheckboxPrimitive.Indicator>
                  </CheckboxPrimitive.Root>
                  <label
                    htmlFor={`legal-ack-${doc}`}
                    className={cn(
                      "select-none font-brand text-[13.5px] font-medium leading-snug text-foreground",
                      reachedBottom ? "cursor-pointer" : "cursor-not-allowed opacity-60",
                    )}
                  >
                    {isPrivacy
                      ? "I have read and acknowledge the ArogyaSync Privacy Policy & Health Information Consent Notice."
                      : "I have read and agree to the ArogyaSync Terms of Service & Medical Disclaimer."}
                  </label>
                </div>
                <p aria-live="polite" className="mt-2 pl-[30px] text-xs text-muted-foreground">
                  {alreadyAccepted
                    ? "Accepted — you can return to your account anytime."
                    : reachedBottom
                      ? "Check the box above and continue to record your acceptance."
                      : "Scroll to the bottom to review and accept."}
                </p>
              </div>
              <button
                type="button"
                disabled={!reachedBottom || !accepted}
                onClick={handleAccept}
                className={cn(
                  btnPrimary,
                  "h-11 shrink-0 rounded-full px-5 disabled:cursor-not-allowed disabled:opacity-45 max-sm:w-full",
                )}
              >
                {alreadyAccepted ? "Back to Account" : "Accept & Continue"}
              </button>
            </div>
          </footer>
        </article>
      </main>

      <p className="mx-auto w-full max-w-7xl px-5 pb-5 pt-2 text-xs leading-relaxed text-auth-soft sm:px-10 lg:px-16">
        {REVIEWER_FOOTER_SHORT}
      </p>
    </div>
  );
}

export function PrivacyContent() {
  return (
    <>
      <Section number="1" title="Privacy Policy">
        <p className={bodyText}>
          ArogyaSync (“we”, “us”, “our”) operates a digital healthcare tracking website designed to
          help individuals record, organise, and monitor personal health metrics. We are committed
          to protecting the confidentiality, integrity, and security of all personal data and
          sensitive personal health information processed through our platform, in accordance with
          applicable Indian law including the{" "}
          <strong className="font-semibold text-foreground">
            Digital Personal Data Protection Act, 2023 (DPDP Act)
          </strong>
          .
        </p>

        <h3 className={subHeading}>1.1 Categories of Personal Data Collected</h3>
        <p className={bodyText}>
          Depending on how you interact with ArogyaSync, we may collect and process the following
          categories of data directly provided by you or generated through your authorised use of
          the platform:
        </p>
        <ul className={listCls}>
          <li>
            <strong className="font-semibold text-foreground">Identity &amp; Account Information:</strong>{" "}
            Full name, date of birth or age bracket, gender, email address, phone number, and
            encrypted account credentials.
          </li>
          <li>
            <strong className="font-semibold text-foreground">Personal Health &amp; Wellness Data:</strong>{" "}
            Vital signs (such as blood pressure, heart rate, blood glucose, SpO₂, weight, and
            temperature), symptom logs, medication schedules, lifestyle notes, and user-uploaded
            diagnostic or prescription documents.
          </li>
          <li>
            <strong className="font-semibold text-foreground">Technical &amp; Usage Information:</strong>{" "}
            IP address, browser type, device characteristics, session timestamps, security audit
            logs, and cookie identifiers strictly necessary for service operation and security.
          </li>
          <li>
            <strong className="font-semibold text-foreground">Support &amp; Communication Data:</strong>{" "}
            Inquiries, feedback, consent records, and grievance redressal correspondence submitted
            to our support team.
          </li>
        </ul>

        <h3 className={subHeading}>1.2 Purpose of Processing</h3>
        <p className={bodyText}>
          ArogyaSync processes personal data solely for clearly specified, lawful purposes
          communicated to you at the time of collection:
        </p>
        <ul className={listCls}>
          <li>Creating, authenticating, and maintaining your personal ArogyaSync account.</li>
          <li>
            Storing, displaying, and generating visual trend summaries of the health metrics you
            choose to log.
          </li>
          <li>Delivering user-configured reminders, notifications, and account security alerts.</li>
          <li>Preventing fraud, unauthorised access, abuse, and technical vulnerabilities.</li>
          <li>
            Complying with legal obligations, regulatory directions, and lawful requests from
            competent authorities in India.
          </li>
        </ul>

        <h3 className={subHeading}>1.3 Data Storage, Groq AI Processing &amp; Security Safeguards</h3>
        <p className={bodyText}>
          We do <strong className="font-semibold text-foreground">not</strong> sell, rent, or trade
          your personal health data to advertisers, data brokers, or third-party marketing
          networks.
        </p>
        <div className={cn(editorialCard, "mt-3 space-y-2")}>
          <p className="font-brand text-[13.5px] font-semibold text-foreground">
            {GROQ_DISCLOSURE.title}
          </p>
          <p className="text-[14px] leading-relaxed text-muted-foreground">
            <strong className="font-semibold text-foreground">Stored Records (India): </strong>
            {GROQ_DISCLOSURE.storedSummary}
          </p>
          <p className="text-[14px] leading-relaxed text-muted-foreground">
            <strong className="font-semibold text-foreground">External AI Inference (Groq): </strong>
            {GROQ_DISCLOSURE.aiSummary} {GROQ_DISCLOSURE.neverSent}
          </p>
        </div>
        <p className={bodyText}>
          Other authorised Data Processors are limited strictly to core infrastructure providers
          (encrypted database/file hosting via Supabase, edge compute via Cloudflare Workers, and
          optional user-configured notification relays such as Meta WhatsApp Cloud API, Telegram,
          or email delivery) bound by confidentiality and security controls, or where disclosure
          is mandated by law.
        </p>
        <p className={bodyText}>
          To safeguard personal data against unauthorised access, alteration, or breach, ArogyaSync
          implements reasonable security safeguards including transport-layer encryption (TLS),
          encryption at rest for sensitive health records, Row Level Security (RLS) scoped per
          profile, short-lived signed URLs for private report files, and metadata-only audit
          logging.
        </p>

        <h3 className={subHeading}>1.4 Data Retention, Cross-Border Processing &amp; Review Scope</h3>
        <p className={bodyText}>
          Personal data is retained only for as long as your account remains active or as necessary
          to fulfil the specified purpose for which it was collected, unless a longer retention
          period is required by applicable law. Core database and file storage reside in Supabase
          Mumbai (<span className="num">ap-south-1</span>). Transient AI inference requests routed
          to Groq&apos;s inference API are processed outside the Mumbai Supabase database strictly
          to return the requested response, and any cross-border transfer complies with
          restrictions notified under Section 16 of the DPDP Act, 2023.
        </p>
        <p className={bodyText}>
          <strong className="font-semibold text-foreground">Clinical Attribution Scope: </strong>
          {UX_LITERACY_REVIEWER.scope} is provided by {UX_LITERACY_REVIEWER.name},{" "}
          {UX_LITERACY_REVIEWER.credentials} ({UX_LITERACY_REVIEWER.role}).
          {MEDICAL_REVIEWER
            ? ` Medical review is provided by ${MEDICAL_REVIEWER.name}, ${MEDICAL_REVIEWER.credentials} (${MEDICAL_REVIEWER.role}).`
            : " Reference ranges and scoring bands are sourced directly from published " +
              REFERENCE_GUIDELINES +
              " guidelines, not from a homeopathic clinical certification."}
        </p>

        <h3 className={subHeading}>1.5 Grievance Officer &amp; Contact</h3>
        <p className={bodyText}>
          In compliance with Indian data protection rules, ArogyaSync designates a Grievance
          Officer / Data Protection contact to address privacy inquiries, rights requests, and
          complaints:
        </p>
        <div className={cn(editorialCard, "mt-3 space-y-1.5")}>
          <div>
            <span className="text-muted-foreground">Grievance Officer: </span>
            <span className="font-medium text-foreground">{LEGAL_GRIEVANCE_OFFICER}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-1.5">
            <span className="text-muted-foreground">Email:</span>
            <a
              href={`mailto:${LEGAL_EMAIL}`}
              className={cn(emailLink, "inline-flex min-w-0 max-w-full items-center gap-1 [overflow-wrap:anywhere]")}
            >
              <Mail aria-hidden size={14} strokeWidth={1.75} className="shrink-0" />
              <span className="min-w-0">{LEGAL_EMAIL}</span>
            </a>
          </div>
          <div>
            <span className="text-muted-foreground">Address: </span>
            <span className="font-medium text-foreground">{LEGAL_ADDRESS}</span>
          </div>
        </div>
      </Section>

      <Section number="2" title="Health Information Consent Notice">
        <div className={cn(editorialCard, "mt-4")}>
          <p className="font-brand text-[13.5px] font-semibold text-foreground">
            Notice Pursuant to Section 5 of the DPDP Act, 2023
          </p>
          <p className="mt-1.5 text-[14.5px] leading-relaxed text-muted-foreground">
            Before collecting or processing your personal health data on ArogyaSync, we require your
            free, specific, informed, unconditional, and unambiguous consent provided through a
            clear affirmative action.
          </p>
        </div>
        <p className={bodyText}>
          By creating an account, ticking the consent checkbox during onboarding, or actively
          uploading health logs to ArogyaSync, you confirm that you have read and understood the
          following disclosures:
        </p>
        <ul className={listCls}>
          <li>
            <strong className="font-semibold text-foreground">What Is Processed:</strong> Account
            identifiers and the health, wellness, symptom, medication, and diagnostic records you
            explicitly choose to enter or upload.
          </li>
          <li>
            <strong className="font-semibold text-foreground">Why It Is Processed:</strong> Strictly
            to provide personal health tracking dashboards, historical logs, trend visualisations,
            and user-requested reminders on ArogyaSync.
          </li>
          <li>
            <strong className="font-semibold text-foreground">Voluntary Nature:</strong> Providing
            health information is voluntary. Choosing not to provide specific health metrics may
            limit the corresponding tracking feature, without preventing access to unrelated
            account settings.
          </li>
          <li>
            <strong className="font-semibold text-foreground">Right to Withdraw Consent:</strong> You
            may withdraw your consent at any time with the same ease with which it was granted, via
            your Account Privacy Settings or by contacting{" "}
            <a href={`mailto:${LEGAL_EMAIL}`} className={emailLink}>
              {LEGAL_EMAIL}
            </a>
            . Withdrawal does not affect the lawfulness of processing carried out prior to
            withdrawal.
          </li>
          <li>
            <strong className="font-semibold text-foreground">Children &amp; Persons with Disabilities:</strong>{" "}
            ArogyaSync is intended for adults aged 18 years and above. Processing of personal data
            of a child (under 18 years) requires verifiable consent from a parent or lawful
            guardian in accordance with Section 9 of the DPDP Act, 2023.
          </li>
          <li>
            <strong className="font-semibold text-foreground">Grievance Redressal:</strong> You have
            the right to lodge a grievance with our Grievance Officer and, if unresolved, to
            escalate a complaint to the Data Protection Board of India.
          </li>
        </ul>
      </Section>

      <Section number="3" title="Cookie Policy">
        <p className={bodyText}>
          Cookies are small text files stored in your browser when you visit a website. ArogyaSync
          uses cookies minimally and transparently to support core functionality, session security,
          and user preferences.
        </p>

        {/* Desktop table */}
        <div className="mt-4 hidden overflow-x-auto rounded-2xl border border-border bg-card/85 dark:bg-card/70 md:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border/80 bg-secondary/35 text-xs font-semibold uppercase tracking-[0.04em] text-foreground">
              <tr>
                <th className="px-4 py-3">Cookie Category</th>
                <th className="px-4 py-3">Purpose</th>
                <th className="whitespace-nowrap px-4 py-3">Duration</th>
                <th className="whitespace-nowrap px-4 py-3">Consent Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/80">
              {COOKIE_POLICY_ROWS.map((row) => (
                <tr key={row.category} className="align-top">
                  <td className="px-4 py-3.5 font-medium text-foreground">{row.category}</td>
                  <td className="px-4 py-3.5 text-muted-foreground">{row.purpose}</td>
                  <td className="num whitespace-nowrap px-4 py-3.5 text-muted-foreground">
                    {row.duration}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 font-medium text-foreground">
                    {row.consentStatus}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile stacked cards */}
        <div className="mt-4 grid gap-3 md:hidden">
          {COOKIE_POLICY_ROWS.map((row) => (
            <div key={row.category} className={cn(editorialCard, "p-4")}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-foreground">{row.category}</span>
                <span className="rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-medium text-foreground">
                  {row.consentStatus}
                </span>
              </div>
              <p className="mt-2 leading-relaxed text-muted-foreground">{row.purpose}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">Duration: </span>
                <span className="num">{row.duration}</span>
              </p>
            </div>
          ))}
        </div>

        <p className={bodyText}>
          <strong className="font-semibold text-foreground">Advertising &amp; Third-Party Trackers:</strong>{" "}
          ArogyaSync does not deploy third-party behavioural advertising cookies or sell
          cookie-derived health profiles to ad networks. You may modify or withdraw optional cookie
          preferences at any time via your browser settings or the platform&apos;s Cookie
          Preferences control. Disabling strictly necessary cookies may prevent sign-in and core
          tracking functionality.
        </p>
      </Section>

      <Section number="4" title="Data Access, Withdrawal & Deletion Policy">
        <p className={bodyText}>
          In accordance with Chapter III of the{" "}
          <strong className="font-semibold text-foreground">DPDP Act, 2023</strong>, ArogyaSync
          enables users (Data Principals) to exercise their statutory rights clearly and
          efficiently.
        </p>

        {/* Desktop table */}
        <div className="mt-4 hidden overflow-x-auto rounded-2xl border border-border bg-card/85 dark:bg-card/70 md:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border/80 bg-secondary/35 text-xs font-semibold uppercase tracking-[0.04em] text-foreground">
              <tr>
                <th className="px-4 py-3">User Right</th>
                <th className="px-4 py-3">Description &amp; Scope</th>
                <th className="px-4 py-3">How to Exercise</th>
                <th className="whitespace-nowrap px-4 py-3">Target Timeline</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/80">
              {DATA_RIGHTS_ROWS.map((row) => (
                <tr key={row.right} className="align-top">
                  <td className="px-4 py-3.5 font-medium text-foreground">{row.right}</td>
                  <td className="px-4 py-3.5 text-muted-foreground">{row.description}</td>
                  <td className="px-4 py-3.5 text-muted-foreground">{row.howToExercise}</td>
                  <td className="num whitespace-nowrap px-4 py-3.5 font-medium text-foreground">
                    {row.timeline}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile stacked cards */}
        <div className="mt-4 grid gap-3 md:hidden">
          {DATA_RIGHTS_ROWS.map((row) => (
            <div key={row.right} className={cn(editorialCard, "p-4")}>
              <div className="font-semibold text-foreground">{row.right}</div>
              <p className="mt-1.5 leading-relaxed text-muted-foreground">{row.description}</p>
              <div className="mt-2.5 grid gap-1 border-t border-border/80 pt-2.5 text-xs">
                <p className="text-muted-foreground">
                  <span className="font-medium text-foreground">How to exercise: </span>
                  {row.howToExercise}
                </p>
                <p className="text-muted-foreground">
                  <span className="font-medium text-foreground">Target timeline: </span>
                  <span className="num">{row.timeline}</span>
                </p>
              </div>
            </div>
          ))}
        </div>

        <p className={bodyText}>
          <strong className="font-semibold text-foreground">Identity Verification &amp; Legal Retention Exceptions:</strong>{" "}
          Before processing access or erasure requests, ArogyaSync may verify your identity to
          prevent unauthorised disclosure or malicious deletion. Certain minimal audit logs,
          security records, or legal compliance records may be retained strictly where required
          under Indian law or lawful court directions.
        </p>
      </Section>

      <Section number="5" title="Indian Legal References (DPDP Act & Allied Frameworks)">
        <p className={bodyText}>
          This Privacy Policy &amp; Legal Compliance Suite is structured to align with key Indian
          statutory and regulatory frameworks governing digital personal data, sensitive health
          information, and cybersecurity:
        </p>
        <ol className="mt-3 list-decimal space-y-3 pl-5 text-[14.5px] leading-[1.68] text-muted-foreground marker:font-semibold marker:text-foreground/60 sm:text-[15px]">
          {INDIAN_LEGAL_REFERENCES.map((ref) => (
            <li key={ref.title}>
              <strong className="font-semibold text-foreground">{ref.title}:</strong> {ref.body}
            </li>
          ))}
        </ol>
      </Section>
    </>
  );
}

export function TermsContent() {
  return (
    <>
      <Section number="1" title="Terms & Conditions">
        <p className={bodyText}>
          These Terms &amp; Conditions govern your access to and use of the ArogyaSync website and
          related healthcare tracking features. By accessing or registering on the platform, you
          agree to be bound by these Terms.
        </p>

        <h3 className={subHeading}>1.1 Eligibility &amp; Account Responsibilities</h3>
        <p className={bodyText}>
          You must be at least 18 years of age and legally competent to enter into a binding
          contract under the Indian Contract Act, 1872, or use the platform under verifiable
          parental/guardian supervision. You are responsible for maintaining the confidentiality of
          your login credentials and for all activities occurring under your account. You must
          notify us immediately upon suspecting any unauthorised access.
        </p>

        <h3 className={subHeading}>1.2 Acceptable Use</h3>
        <p className={bodyText}>
          You agree to use ArogyaSync solely for lawful personal health tracking and
          record-keeping. You must not:
        </p>
        <ul className={listCls}>
          <li>
            Upload unlawful, defamatory, infringing, or malicious content, or attempt to introduce
            viruses or harmful code.
          </li>
          <li>
            Impersonate another individual or submit health records belonging to another person
            without lawful authority and explicit consent.
          </li>
          <li>
            Reverse-engineer, scrape, probe, or attempt to bypass authentication or security
            controls on the platform.
          </li>
          <li>
            Use the platform to provide unauthorised clinical diagnosis, prescribing, or commercial
            medical services.
          </li>
        </ul>

        <h3 className={subHeading}>1.3 Intellectual Property &amp; User Content</h3>
        <p className={bodyText}>
          All software, visual design, trademarks, logos, and platform documentation belonging to
          ArogyaSync remain our exclusive intellectual property. You retain ownership of the
          personal health data and records you upload. You grant ArogyaSync a limited,
          non-exclusive, revocable licence solely to store, format, and display that content back
          to you as required to operate the service.
        </p>

        <h3 className={subHeading}>1.4 Availability, Limitation of Liability &amp; Governing Law</h3>
        <p className={bodyText}>
          While we strive for reliable availability, ArogyaSync is provided on an “as is” and “as
          available” basis without warranties of uninterrupted operation. To the maximum extent
          permitted by applicable law, ArogyaSync shall not be liable for any indirect, incidental,
          or consequential damages arising from reliance on user-entered tracking data or temporary
          service interruptions. These Terms are governed by the laws of India, and disputes shall
          be subject to the exclusive jurisdiction of the competent courts at{" "}
          <strong className="font-semibold text-foreground">{LEGAL_ADDRESS}</strong>.
        </p>
      </Section>

      <Section number="2" title="Medical & Emergency Disclaimer">
        <div className={cn(editorialCard, "mt-4")}>
          <p className="font-brand text-[15px] font-semibold leading-snug text-foreground">
            ArogyaSync is strictly a personal health information tracking and organisation tool. It
            is NOT a medical device, healthcare provider, hospital, telemedicine clinic, or
            emergency response service.
          </p>
          <ul className="mt-3.5 list-disc space-y-2.5 pl-5 text-[14.5px] leading-[1.68] text-muted-foreground marker:text-foreground/35">
            <li>
              <strong className="font-semibold text-foreground">No Medical Advice:</strong> Nothing
              presented on ArogyaSync—including charts, trend summaries, reminders, reference ranges,
              or educational text—constitutes professional medical advice, clinical diagnosis,
              prognosis, or treatment recommendation.
            </li>
            <li>
              <strong className="font-semibold text-foreground">Consult Qualified Professionals:</strong>{" "}
              Always seek the advice of a registered medical practitioner or qualified healthcare
              provider regarding any medical condition, symptom change, diagnostic result, or
              medication adjustment. Never disregard or delay seeking professional medical advice
              based on information logged or displayed on ArogyaSync.
            </li>
            <li>
              <span className="inline-flex flex-wrap items-center gap-2">
                <strong className="font-semibold text-foreground">Emergency Notice:</strong>
                <span className="num inline-flex items-center rounded-full bg-zone-borderline-tint px-2 py-0.5 text-[11px] font-semibold text-zone-borderline">
                  Emergency: 112 / 108
                </span>
              </span>{" "}
              If you believe you are experiencing a medical emergency, do NOT rely on ArogyaSync.
              Immediately call your local emergency medical services (in India, dial{" "}
              <strong className="num font-semibold text-foreground">112</strong> or{" "}
              <strong className="num font-semibold text-foreground">108</strong> for ambulance
              assistance) or proceed to the nearest hospital emergency department.
            </li>
            <li>
              <strong className="font-semibold text-foreground">Accuracy of User-Entered Data:</strong>{" "}
              Insights displayed on the platform depend entirely on the accuracy and completeness of
              the data you enter. ArogyaSync does not independently verify, audit, or clinically
              validate user-submitted entries.
            </li>
          </ul>
        </div>
      </Section>

      <Section number="3" title="Contact & Privacy">
        <p className={bodyText}>
          For questions about these Terms of Service or to exercise your privacy rights, please
          review our{" "}
          <Link to="/privacy" replace className={emailLink}>
            Privacy Policy &amp; Health Consent Notice
          </Link>{" "}
          or contact{" "}
          <a href={`mailto:${LEGAL_EMAIL}`} className={emailLink}>
            {LEGAL_EMAIL}
          </a>
          .
        </p>
      </Section>
    </>
  );
}
