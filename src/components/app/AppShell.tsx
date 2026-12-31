import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useReducedMotion } from "framer-motion";
import {
  Activity,
  CalendarCheck2,
  LayoutGrid,
  LogOut,
  MessageSquareText,
  ScanLine,
  Settings,
  UserRound,
} from "lucide-react";
import { memo, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { toast } from "sonner";
import { HoverPopover } from "@/components/craft/HoverPopover";
import { ThemeToggle } from "@/components/craft/ThemeToggle";
import { supabase } from "@/integrations/supabase/client";
import { clearHealthSwrCache } from "@/lib/health/swr-cache";
import { exitDemoMode } from "@/lib/health/demo";
import { useHealth } from "@/lib/health/store";
import { clearAllOfflineData } from "@/lib/offline-queue";
import { cn } from "@/lib/utils";
import { Avatar } from "./Avatar";
import { BrandLogo } from "./BrandLogo";
import { FamilyProfileSwitcher } from "./FamilyProfileSwitcher";
import { SiteFooter } from "./SiteFooter";
import { ic } from "./styles";

const TABS = [
  { to: "/", label: "Overview", short: "Overview", compact: "Overview", icon: LayoutGrid },
  { to: "/log", label: "Scan & Log", short: "Scan", compact: "Scan", icon: ScanLine },
  { to: "/daily-care", label: "Daily Care Tools", short: "Daily Care", compact: "Care", icon: CalendarCheck2 },
  { to: "/trends", label: "Vitals Trends", short: "Trends", compact: "Trends", icon: Activity },
  { to: "/kaya", label: "KayaSaiyam AI", short: "Kaya AI", compact: "Kaya AI", icon: MessageSquareText },
] as const;

const menuItem =
  "flex items-center gap-2.5 rounded-full px-3 py-2 text-sm outline-hidden max-md:py-3 transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground";

const MemoBrandLogo = memo(BrandLogo);
const MemoSiteFooter = memo(SiteFooter);

type PillEdges = { left: number; right: number };
type ActiveRun = { from: PillEdges; to: PillEdges; forward: boolean; anims: Animation[] };

const FRONT_MS = 185;
const TAIL_DELAY_MS = 45;
const TAIL_MS = 235;
const TOTAL_MS = TAIL_DELAY_MS + TAIL_MS;
const KEYFRAME_STEPS = 32;

function cubicBezier(x1: number, y1: number, x2: number, y2: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let t = x;
  for (let i = 0; i < 6; i++) {
    const u = 1 - t;
    const bx = 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t;
    const dx = 3 * u * u * x1 + 6 * u * t * (x2 - x1) + 3 * t * t * (1 - x2);
    if (Math.abs(dx) < 1e-6) break;
    t = Math.min(1, Math.max(0, t - (bx - x) / dx));
  }
  const u = 1 - t;
  return 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t;
}

function edgeAt(from: PillEdges, to: PillEdges, forward: boolean, elapsedMs: number): PillEdges {
  const frontP = cubicBezier(0.22, 1, 0.36, 1, elapsedMs / FRONT_MS);
  const tailP = cubicBezier(0.38, 0, 0.14, 1, (elapsedMs - TAIL_DELAY_MS) / TAIL_MS);
  const leftP = forward ? tailP : frontP;
  const rightP = forward ? frontP : tailP;
  return {
    left: from.left + (to.left - from.left) * leftP,
    right: from.right + (to.right - from.right) * rightP,
  };
}

const clipInset = ({ left, right }: PillEdges) =>
  `inset(0 ${right.toFixed(2)}px 0 ${left.toFixed(2)}px round 9999px)`;

// Compositor-driven liquid pill: animates clip-path via WAAPI (zero layout/reflow per frame).
// The destination-facing edge leads, then the trailing edge catches up and snaps into place.
function LiquidTabPill({ current, variant }: { current: string; variant: "mobile" | "desktop" }) {
  // The pill is three stacked layers that move as one: a light-blue ring one pixel outside the tab, a sky-blue
  // edge on the tab's outline, and the navy fill one pixel inside. Each layer's box is offset by a pixel, so the
  // same clip-path gives all three the right size.
  const ref = useRef<HTMLSpanElement>(null);
  const rectsRef = useRef(new Map<string, PillEdges>());
  const edgesRef = useRef<PillEdges | null>(null);
  const runRef = useRef<ActiveRun | null>(null);
  const rafRef = useRef<number | null>(null);
  const currentRef = useRef(current);
  currentRef.current = current;
  const reducedMotion = useReducedMotion();

  const layersOf = (el: HTMLSpanElement) => Array.from(el.children) as HTMLElement[];

  const cancelRun = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (runRef.current) {
      const { from, to, forward, anims } = runRef.current;
      const time = anims[0]?.currentTime;
      edgesRef.current = edgeAt(from, to, forward, typeof time === "number" ? time : 0);
      for (const anim of anims) anim.cancel();
      runRef.current = null;
    }
  };

  const place = (el: HTMLSpanElement, edges: PillEdges) => {
    const clip = clipInset(edges);
    for (const layer of layersOf(el)) layer.style.clipPath = clip;
    el.style.opacity = "1";
  };

  const snapTo = (el: HTMLSpanElement, edges: PillEdges) => {
    cancelRun();
    edgesRef.current = edges;
    place(el, edges);
  };

  const measureAll = (parent: HTMLElement) => {
    if (!parent.clientWidth) return false;
    const bounds = parent.getBoundingClientRect();
    const map = rectsRef.current;
    map.clear();
    for (const link of parent.querySelectorAll<HTMLElement>("a[data-tab-to]")) {
      const to = link.dataset["tabTo"];
      if (!to) continue;
      const r = link.getBoundingClientRect();
      map.set(to, { left: r.left - bounds.left, right: bounds.right - r.right });
    }
    return map.size > 0;
  };

  // Measure tab positions once on mount and on resize only — never force reflow during tab switches.
  useLayoutEffect(() => {
    const el = ref.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    if (measureAll(parent)) {
      const initial = rectsRef.current.get(currentRef.current);
      if (initial) snapTo(el, initial);
    }
    const observer = new ResizeObserver(() => {
      if (!measureAll(parent)) return;
      const target = rectsRef.current.get(currentRef.current);
      if (target) snapTo(el, target);
    });
    observer.observe(parent);
    return () => {
      cancelRun();
      observer.disconnect();
    };
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    if (!rectsRef.current.has(current)) measureAll(parent);
    const target = rectsRef.current.get(current);
    if (!target) return;
    const prev = edgesRef.current;
    const layers = layersOf(el);
    if (!prev || reducedMotion || layers.some((layer) => typeof layer.animate !== "function")) {
      snapTo(el, target);
      return;
    }
    if (Math.abs(prev.left - target.left) < 0.25 && Math.abs(prev.right - target.right) < 0.25) {
      snapTo(el, target);
      return;
    }
    cancelRun();
    const from = edgesRef.current ?? prev;
    const forward = target.left >= from.left;
    place(el, from);
    const keyframes: Keyframe[] = [];
    for (let i = 0; i <= KEYFRAME_STEPS; i++) {
      const elapsed = (TOTAL_MS * i) / KEYFRAME_STEPS;
      keyframes.push({ clipPath: clipInset(edgeAt(from, target, forward, elapsed)) });
    }
    // Start on the first paintable frame so route-mount layout never eats the leading-edge stretch.
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      // The layers start in the same frame with the same keyframes, so the edge never separates from the fill.
      const anims = layers.map((layer) => layer.animate(keyframes, { duration: TOTAL_MS, easing: "linear", fill: "forwards" }));
      const run: ActiveRun = { from, to: target, forward, anims };
      runRef.current = run;
      const first = anims[0];
      if (!first) return;
      first.onfinish = () => {
        if (runRef.current !== run) return;
        edgesRef.current = target;
        place(el, target);
        for (const anim of anims) anim.cancel();
        runRef.current = null;
      };
    });
  }, [current, reducedMotion]);

  return (
    <span ref={ref} aria-hidden="true" data-tab-pill={variant} style={{ opacity: 0 }} className="pointer-events-none absolute inset-0">
      <span style={{ willChange: "clip-path" }} className="absolute -inset-px rounded-full bg-nav-pill-ring" />
      <span data-tab-highlight={variant} style={{ willChange: "clip-path" }} className="absolute inset-0 rounded-full bg-nav-pill-border" />
      <span style={{ willChange: "clip-path" }} className="absolute inset-px rounded-full bg-nav-pill" />
    </span>
  );
}

export function AppShell({ banner, children }: { banner?: ReactNode; children: ReactNode }) {
  // The page that is on screen now, not the address being opened: the tab pill and the page fade
  // follow it, so neither runs ahead of the page.
  const shown = useRouterState({ select: (s) => s.matches[s.matches.length - 1]?.routeId ?? "" });
  const router = useRouter();
  const { profile, isDemo } = useHealth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const signOut = async () => {
    try {
      clearHealthSwrCache();
      await clearAllOfflineData();
      try {
        navigator.serviceWorker?.controller?.postMessage({ type: "CLEAR_PRIVATE_CACHES" });
      } catch {
        // Ignore SW messaging failures.
      }
      if (isDemo) exitDemoMode();
      await queryClient.cancelQueries();
      queryClient.clear();
      if (!isDemo) {
        const { error } = await supabase.auth.signOut();
        if (error) {
          toast.error("Could not sign out. Please try again.");
          return;
        }
      }
      void navigate({ to: "/auth", replace: true });
    } catch {
      toast.error("Could not sign out. Check your connection and try again.");
    }
  };
  const current = TABS.find((t) => shown === (t.to === "/" ? "/_authenticated/" : `/_authenticated${t.to}`))?.to;

  // Idle-time route prefetching (hover/focus/touch already preload instantly via defaultPreload: "intent").
  // Avoids pulling heavy routes like Recharts (/trends) on initial first paint or Data-Saver mobile links.
  useEffect(() => {
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (conn?.saveData || conn?.effectiveType === "slow-2g" || conn?.effectiveType === "2g") return;
    let cancelled = false;
    const warm = () => {
      if (cancelled) return;
      for (const tab of TABS) {
        if (tab.to !== current) void router.preloadRoute({ to: tab.to }).catch(() => undefined);
      }
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === "function") {
      const id = w.requestIdleCallback(warm, { timeout: 3000 });
      return () => {
        cancelled = true;
        w.cancelIdleCallback?.(id);
      };
    }
    const timer = window.setTimeout(warm, 2000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [router, current]);

  return (
    <div className="flex min-h-dvh flex-col max-md:overflow-x-clip">
      <header
        data-shell
        className="sticky top-0 z-40 px-4 pt-3 sm:px-6 lg:px-8 max-md:border-b max-md:border-border/60 max-md:bg-canvas-top/90 max-md:px-0 max-md:pt-[env(safe-area-inset-top)] max-md:backdrop-blur-md dark:max-md:border-white/[0.05]"
      >
        <div className="mx-auto grid h-16 w-full max-w-7xl grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 sm:px-6 md:h-14 md:grid-cols-[auto_minmax(0,1fr)_auto] md:rounded-full md:border md:border-border/80 md:bg-card/95 md:px-5 md:shadow-card md:backdrop-blur-md md:max-lg:gap-2 lg:px-6 xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <Link
            to="/"
            className="flex min-w-0 items-center gap-2.5 justify-self-start rounded-full outline-hidden max-md:min-h-11 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MemoBrandLogo />
          </Link>

          <nav
            aria-label="Main"
            className="hidden min-w-0 justify-self-center rounded-full p-0.5 md:block"
          >
            <div className="relative flex items-center gap-0.5">
              {current && <LiquidTabPill current={current} variant="desktop" />}
              {TABS.map((tab) => {
                const active = tab.to === current;
                return (
                  <Link
                    key={tab.to}
                    to={tab.to}
                    data-tab-to={tab.to}
                    aria-label={tab.label}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative whitespace-nowrap rounded-full px-3.5 py-1.5 font-brand text-[13.5px] font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring md:max-lg:px-2.5 md:max-lg:text-xs",
                      active ? "text-nav-pill-foreground" : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground",
                    )}
                  >
                    <span className="relative md:max-lg:hidden">{tab.label}</span>
                    <span className="relative hidden md:max-lg:inline">{tab.short}</span>
                  </Link>
                );
              })}
            </div>
          </nav>

          <div className="flex items-center gap-2 justify-self-end md:gap-2.5">
            <FamilyProfileSwitcher />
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
                <div
                  role="menu"
                  aria-label="Account"
                  onKeyDown={(e) => {
                    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
                    const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')];
                    if (!items.length) return;
                    e.preventDefault();
                    const idx = items.indexOf(document.activeElement as HTMLElement);
                    const next =
                      e.key === "ArrowDown"
                        ? items[(idx + 1) % items.length]
                        : items[(idx - 1 + items.length) % items.length];
                    next?.focus();
                  }}
                >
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

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 sm:py-10 max-md:space-y-6 max-md:py-6 max-md:pb-10 lg:px-8">
        {banner}
        <div key={shown} data-content-reveal className="main-page-enter">
          {children}
        </div>
      </main>

      {/* Phones switch sections from a dock within reach of the thumb. */}
      <nav
        aria-label="Main"
        className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 rounded-full border bg-card/90 p-1 shadow-pop backdrop-blur-md max-md:border-transparent dark:max-md:border-white/[0.06] md:hidden"
      >
        <div className="relative grid grid-cols-5">
          {current && <LiquidTabPill current={current} variant="mobile" />}
          {TABS.map((tab) => {
            const active = tab.to === current;
            return (
              <Link
                key={tab.to}
                to={tab.to}
                data-tab-to={tab.to}
                aria-label={tab.label}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-w-0 flex-col items-center gap-0.5 rounded-full px-0.5 py-1.5 text-[11px] font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "text-nav-pill-foreground" : "text-muted-foreground",
                )}
              >
                <tab.icon
                  aria-hidden
                  size={18}
                  strokeWidth={active ? 2 : 1.75}
                  className="relative shrink-0"
                />
                <span className="relative max-w-full truncate max-[380px]:hidden">{tab.short}</span>
                <span className="relative hidden max-w-full truncate max-[380px]:inline">{tab.compact}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      <MemoSiteFooter />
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
      {aside && <div className="min-w-0 max-w-full md:shrink-0">{aside}</div>}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div aria-busy className="space-y-8">
      <div className="shimmer h-4 w-32" />
      <div className="shimmer h-12 w-full max-w-md" />
      <div className="shimmer h-56 w-full rounded-2xl" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="shimmer h-32 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
