import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { motion } from "framer-motion";
import { FlaskConical, LogOut, MoreHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { OriginMenu } from "@/components/craft/OriginMenu";
import { ThemeToggle } from "@/components/craft/ThemeToggle";
import { supabase } from "@/integrations/supabase/client";
import { useHealth } from "@/lib/health/store";
import { spring } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { BrandMark } from "./BrandMark";
import { ic, iconBtn } from "./styles";

const TABS = [
  { to: "/", label: "Overview" },
  { to: "/log", label: "Scan & Log" },
  { to: "/trends", label: "Vitals Trends" },
  { to: "/kaya", label: "KayaSaiyam AI" },
] as const;

const TEAM = ["Ayush Bhoopesh Singh", "Devang Tayade", "Jainil Mahaveer Mutha", "Sandesh Chhagan Supe"];

export function AppShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { profile, loadSample } = useHealth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const signOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  };
  const current = TABS.find((t) => (t.to === "/" ? pathname === "/" : pathname.startsWith(t.to)))?.to;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b bg-background">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Link to="/" className="flex min-w-0 items-center gap-2.5 rounded-lg outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
            <BrandMark />
            <span className="min-w-0">
              <span className="block font-serif text-[22px] leading-none">ArogyaSync</span>
              <span className="eyebrow mt-1 block truncate text-[9.5px]">with KayaSaiyam AI</span>
            </span>
          </Link>

          <nav aria-label="Main" className="mx-auto hidden md:block">
            <TabRow current={current} group="desktop" />
          </nav>

          <div className="ml-auto flex items-center gap-2 md:ml-0">
            <ThemeToggle />
            <div className="hidden max-w-40 text-right lg:block">
              <div className="truncate text-sm font-medium leading-tight">{profile.name}</div>
              <div className="num truncate text-[11px] text-muted-foreground">
                {[profile.age ? `${profile.age} y` : null, profile.sex === "female" ? "Female" : profile.sex === "male" ? "Male" : null].filter(Boolean).join(" · ") || profile.email}
              </div>
            </div>
            <OriginMenu
              label="Account options"
              trigger={
                <button type="button" aria-label="Account options" className={iconBtn}>
                  <MoreHorizontal {...ic} />
                </button>
              }
              items={[
                {
                  label: "Load sample records",
                  icon: <FlaskConical {...ic} />,
                  onSelect: () => {
                    void loadSample().then((ok) =>
                      ok
                        ? toast("Sample records added", { description: "30 days of readings and three lab reports are now in your history." })
                        : toast.error("The sample records could not be added. Try again."),
                    );
                  },
                },
                { label: "Sign out", icon: <LogOut {...ic} />, onSelect: () => void signOut() },
              ]}
            />
          </div>
        </div>
        <nav aria-label="Main" className="overflow-x-auto border-t px-3 py-2 md:hidden">
          <TabRow current={current} group="mobile" />
        </nav>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">{children}</main>

      <footer className="border-t">
        <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-8 text-sm text-muted-foreground sm:px-6 md:grid-cols-[1fr_auto]">
          <div>
            <div className="eyebrow">Built by ByteForce</div>
            <p className="mt-2 max-w-xl leading-relaxed text-foreground">{TEAM.join(" · ")}</p>
          </div>
          <p className="max-w-sm leading-relaxed md:text-right">
            ArogyaSync supports conversations with your doctor. It does not diagnose or replace medical advice.
          </p>
        </div>
      </footer>
    </div>
  );
}

function TabRow({ current, group }: { current: string | undefined; group: string }) {
  return (
    <div className="inline-flex gap-0.5 rounded-full sm:gap-1">
      {TABS.map((tab) => {
        const active = tab.to === current;
        return (
          <Link
            key={tab.to}
            to={tab.to}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative whitespace-nowrap rounded-full px-2.5 py-2 text-[12.5px] sm:px-3.5 font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring sm:text-sm",
              active ? "text-primary" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {active && (
              <motion.span
                layoutId={`tab-pill-${group}`}
                transition={spring}
                className="absolute inset-0 rounded-full border border-primary/15 bg-zone-normal-tint"
              />
            )}
            <span className="relative">{tab.label}</span>
          </Link>
        );
      })}
    </div>
  );
}

export function PageHeader({ eyebrow, title, lead, aside }: { eyebrow: string; title: string; lead: string; aside?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <div className="eyebrow">{eyebrow}</div>
        <h1 className="mt-2 font-serif text-4xl leading-[1.05] sm:text-5xl">{title}</h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">{lead}</p>
      </div>
      {aside && <div className="shrink-0">{aside}</div>}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div aria-busy className="space-y-6">
      <div className="shimmer h-4 w-32" />
      <div className="shimmer h-12 w-full max-w-md" />
      <div className="shimmer h-56 w-full rounded-xl" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="shimmer h-32 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
