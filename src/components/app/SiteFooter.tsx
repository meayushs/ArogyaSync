import { Link } from "@tanstack/react-router";
import { Github, Linkedin, Mail, Twitter } from "lucide-react";
import { BrandLogo } from "./BrandLogo";
import { FloralDoodle } from "./FloralDoodle";

const heading = "text-sm font-semibold";
const item =
  "inline-flex items-center rounded-full text-sm text-muted-foreground outline-hidden transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11";
// Pages that do not exist yet are shown as plain text so nothing leads to a missing page.
const pending = "inline-flex items-center text-sm text-muted-foreground/60 max-md:min-h-11";

const CONTACT = "mailto:contact@arogyasync.app";
// "#" marks a profile that has no address yet: the icon shows but does not move the page.
const SOCIAL = [
  { label: "GitHub", icon: Github, href: "https://github.com/meayushs/ArogyaSync" },
  { label: "LinkedIn", icon: Linkedin, href: "#" },
  { label: "X / Twitter", icon: Twitter, href: "#" },
  { label: "Email", icon: Mail, href: CONTACT },
] as const;

export function SiteFooter() {
  return (
    <div className="mt-6 max-md:pb-[calc(6rem+env(safe-area-inset-bottom))]">
      <footer className="overflow-hidden border-t border-foreground/10">
        <div className="relative mx-auto w-full max-w-7xl px-4 pb-28 pt-10 sm:px-6 sm:pb-10 lg:grid lg:grid-cols-4 lg:gap-x-12 lg:gap-y-10 lg:px-8 lg:pt-12">
          <div className="min-w-0">
            <Link
              to="/"
              className="inline-flex items-center rounded-full outline-hidden focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11"
            >
              <BrandLogo />
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground">
              ArogyaSync supports conversations with your doctor. It does not diagnose or replace
              medical advice.
            </p>
          </div>

          <nav
            aria-label="Footer"
            className="mt-10 grid grid-cols-2 gap-x-8 gap-y-8 sm:grid-cols-3 lg:col-span-3 lg:mt-0 lg:gap-x-12"
          >
            <div>
              <div className={heading}>Platform</div>
              <ul className="mt-4 grid gap-2.5 max-md:mt-2 max-md:gap-0">
                <li><Link to="/" className={item}>Overview</Link></li>
                <li><Link to="/log" className={item}>Scan &amp; Log</Link></li>
                <li><Link to="/daily-care" className={item}>Daily Care Tools</Link></li>
                <li><Link to="/trends" className={item}>Vitals Trends</Link></li>
                <li><Link to="/kaya" className={item}>KayaSaiyam AI</Link></li>
              </ul>
            </div>
            <div>
              <div className={heading}>Care</div>
              <ul className="mt-4 grid gap-2.5 max-md:mt-2 max-md:gap-0">
                <li><Link to="/profile" className={item}>Health Profile</Link></li>
                <li><Link to="/kaya" hash="lab-explainer" className={item}>Lab Explainer</Link></li>
                <li><Link to="/kaya" hash="diet-plans" className={item}>Diet Plans</Link></li>
              </ul>
            </div>
            <div>
              <div className={heading}>Support</div>
              <ul className="mt-4 grid gap-2.5 max-md:mt-2 max-md:gap-0">
                {["Privacy", "Terms"].map((label) => (
                  <li key={label}>
                    <span aria-disabled="true" className={pending}>{label}</span>
                  </li>
                ))}
                <li><a href={CONTACT} className={item}>Contact</a></li>
              </ul>
            </div>
          </nav>

          <div className="mt-10 border-t border-foreground/10 pt-6 sm:max-lg:ml-72 sm:max-lg:min-h-32 lg:col-span-3 lg:col-start-2 lg:mt-0">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <p className="whitespace-nowrap text-xs text-muted-foreground">
                © 2026 ArogyaSync. All rights reserved.
              </p>
              <ul aria-label="Social" className="flex items-center gap-1 text-muted-foreground">
                {SOCIAL.map(({ label, icon: Icon, href }) => (
                  <li key={label}>
                    <a
                      href={href}
                      aria-label={label}
                      {...(href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                      onClick={href === "#" ? (event) => event.preventDefault() : undefined}
                      className="tap relative grid size-9 place-items-center rounded-full outline-hidden transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Icon aria-hidden size={18} strokeWidth={1.5} />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
            <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
              Built by Team ByteForce: Ayush Bhoopesh Singh, Devang Tayade, Jainil Mahaveer Mutha,
              Sandesh Chhagan Supe. Clinical validation by Dr. Prateek Jain, BHMS, Senior
              Homeopathic Consultant. Benchmarks aligned with World Health Organization guidelines.
            </p>
          </div>

          <FloralDoodle className="absolute bottom-0 left-0 w-40 sm:w-64 lg:w-80" />
        </div>
      </footer>
    </div>
  );
}
