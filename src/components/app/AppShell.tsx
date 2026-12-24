import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { motion } from "framer-motion";
import {
  LayoutGrid,
  LineChart,
  LogOut,
  NotebookPen,
  ScanLine,
  Settings,
  UserRound,
} from "lucide-react";
import type { ReactNode } from "react";
import { ContentReveal } from "@/components/craft/ContentReveal";
import { HoverPopover } from "@/components/craft/HoverPopover";
import { ThemeToggle } from "@/components/craft/ThemeToggle";
import { supabase } from "@/integrations/supabase/client";
import { useHealth } from "@/lib/health/store";
import { spring } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { Avatar } from "./Avatar";
import { BrandMark } from "./BrandMark";
import { BrandLogo } from "./BrandLogo";
import { ic } from "./styles";

const TABS = [
  { to: "/", label: "Overview", short: "Overview", icon: LayoutGrid },
  { to: "/log", label: "Scan & Log", short: "Scan", icon: ScanLine },
  { to: "/trends", label: "Vitals Trends", short: "Trends", icon: LineChart },
  { to: "/kaya", label: "KayaSaiyam AI", short: "Kaya AI", icon: NotebookPen },
] as const;

const menuItem =
  "flex items-center gap-2.5 rounded-full px-3 py-2 text-sm outline-hidden max-md:py-3 transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground";

const TEAM = [
  "Ayush Bhoopesh Singh",
  "Devang Tayade",
  "Jainil Mahaveer Mutha",
  "Sandesh Chhagan Supe",
];

export function AppShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { profile } = useHealth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const signOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  };
  const current = TABS.find((t) =>
    t.to === "/" ? pathname === "/" : pathname.startsWith(t.to),
  )?.to;

  return (
    <div className="flex min-h-screen flex-col max-md:overflow-x-clip">
      <header className="sticky top-0 z-40 bg-canvas-top/85 backdrop-blur-md">
        <div className="mx-auto grid h-16 w-full max-w-7xl grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 sm:px-6 md:grid-cols-[auto_minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:px-8">
          <Link
            to="/"
            className="flex min-w-0 items-center gap-2.5 justify-self-start rounded-full outline-hidden max-md:min-h-11 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BrandLogo />
          </Link>

          <nav
            aria-label="Main"
            className="hidden justify-self-center rounded-full border bg-card/90 p-1 shadow-card backdrop-blur-md md:block"
          >
            <div className="flex items-center">
              {TABS.map((tab) => {
                const active = tab.to === current;
                return (
                  <Link
                    key={tab.to}
                    to={tab.to}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring md:max-lg:px-2 md:max-lg:text-xs",
                      active ? "text-ink-foreground dark:text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="tab-pill-desktop"
                        transition={spring}
                        className="absolute inset-0 rounded-full bg-ink dark:bg-primary"
                      />
                    )}
                    <span className="relative">{tab.label}</span>
                  </Link>
                );
              })}
            </div>
          </nav>

          <div className="flex items-center gap-2 justify-self-end md:gap-2.5">
            <ThemeToggle />
            <HoverPopover
              label="Account"
              trigger={
                <button
                  type="button"
                  aria-label="Account"
                  className="tap relative rounded-full outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas-top"
                >
                  <Avatar
                    name={profile.name}
                    src={profile.avatar}
                    className="transition-colors hover:border-primary"
                  />
                </button>
              }
            >
              {(close) => (
                <div role="menu" aria-label="Account">
                  <div className="px-3 pb-2.5 pt-2">
                    <div className="truncate text-sm font-medium">{profile.name}</div>
                    <div className="truncate text-xs text-muted-foreground">{profile.email}</div>
                  </div>
                  <div className="border-t pt-1.5">
                    <Link to="/profile" role="menuitem" onClick={close} className={menuItem}>
                      <UserRound {...ic} />
                      Profile
                    </Link>
                    <Link to="/settings" role="menuitem" onClick={close} className={menuItem}>
                      <Settings {...ic} />
                      Settings
                    </Link>
                  </div>
                  <div className="mt-1.5 border-t pt-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        close();
                        void signOut();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-full px-3 py-2 text-left text-sm max-md:py-3 outline-hidden transition-colors hover:bg-zone-danger-tint hover:text-zone-danger focus-visible:bg-zone-danger-tint focus-visible:text-zone-danger"
                    >
                      <LogOut {...ic} />
                      Logout
                    </button>
                  </div>
                </div>
              )}
            </HoverPopover>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <ContentReveal key={pathname}>{children}</ContentReveal>
      </main>

      {/* Phones switch sections from a dock within reach of the thumb. layoutRoot keeps the sliding pill inside the dock while the page scrolls back to the top. */}
      <motion.nav
        layoutRoot
        aria-label="Main"
        className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 rounded-full border bg-card/90 p-1 shadow-pop backdrop-blur-md md:hidden"
      >
        <div className="grid grid-cols-4">
          {TABS.map((tab) => {
            const active = tab.to === current;
            return (
              <Link
                key={tab.to}
                to={tab.to}
                aria-label={tab.label}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-w-0 flex-col items-center gap-0.5 rounded-full px-1 py-1.5 text-[11px] font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "text-ink-foreground dark:text-primary-foreground" : "text-muted-foreground",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="tab-pill-mobile"
                    transition={spring}
                    className="absolute inset-0 rounded-full bg-ink dark:bg-primary"
                  />
                )}
                <tab.icon {...ic} className="relative" />
                <span className="relative max-w-full truncate">{tab.short}</span>
              </Link>
            );
          })}
        </div>
      </motion.nav>

      <footer className="mt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-0">
        <div className="mx-auto grid w-full max-w-7xl gap-10 border-t border-foreground/10 px-4 py-10 text-sm sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8 lg:gap-0 lg:py-12">
          <div>
            <div className="flex items-center gap-2.5">
              <BrandMark />
              <span className="heading text-lg leading-none">ArogyaSync</span>
            </div>
            <p className="mt-4 max-w-xs leading-relaxed text-muted-foreground">
              ArogyaSync supports conversations with your doctor. It does not diagnose or replace
              medical advice.
            </p>
          </div>
          <nav aria-label="Footer" className="lg:border-l lg:border-foreground/10 lg:px-6">
            <div className="eyebrow">Go to</div>
            <ul className="mt-4 grid gap-2.5">
              {TABS.map((tab) => (
                <li key={tab.to}>
                  <Link
                    to={tab.to}
                    className="group inline-flex items-center gap-3 rounded-full pr-3 font-medium outline-hidden max-md:min-h-11 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-ink-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                      <tab.icon {...ic} />
                    </span>
                    {tab.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="lg:border-l lg:border-foreground/10 lg:px-6">
            <div className="eyebrow">Built by ByteForce</div>
            <ul className="mt-4 grid gap-2 leading-relaxed">
              {TEAM.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          </div>
          <div className="lg:border-l lg:border-foreground/10 lg:pl-6">
            <div className="eyebrow">Clinical validation</div>
            <p className="mt-4 font-medium">Dr. Prateek Jain, BHMS</p>
            <p className="mt-1 leading-relaxed text-muted-foreground">
              Senior Homeopathic Consultant. Benchmarks aligned with World Health Organization
              guidelines.
            </p>
          </div>
        </div>
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="border-t border-foreground/10 py-5 text-xs text-muted-foreground">
            ArogyaSync with KayaSaiyam AI · a ByteForce project
          </p>
        </div>
      </footer>
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  lead,
  aside,
}: {
  eyebrow: string;
  title: string;
  lead: string;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <div className="eyebrow">{eyebrow}</div>
        <h1 className="heading mt-2 text-4xl leading-[1.08] sm:text-5xl">{title}</h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">{lead}</p>
      </div>
      {aside && <div className="shrink-0">{aside}</div>}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div aria-busy className="space-y-8">
      <div className="shimmer h-4 w-32" />
      <div className="shimmer h-12 w-full max-w-md" />
      <div className="shimmer h-56 w-full rounded-[28px]" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="shimmer h-32 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
