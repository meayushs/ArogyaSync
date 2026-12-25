import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { getProfile } from "../lib/records.functions";

import appCss from "../styles.css?url";
import { Toaster } from "../components/ui/sonner";
import { supabase } from "../integrations/supabase/client";
import { forgetSignedInUser } from "../lib/session-user";
import { THEME_BOOT_SCRIPT } from "../lib/theme";
import { reportLovableError } from "../lib/lovable-error-reporting";

function NotFoundComponent() {
  return (
    <div className="flex items-center justify-center px-4 py-24">
      <div className="max-w-md text-center">
        <h1 className="num text-6xl text-foreground">404</h1>
        <h2 className="mt-4 heading text-3xl text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-full bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="heading text-2xl text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-full bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-full border border-input bg-card px-6 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "ArogyaSync — full-body health record for Indian households" },
      { name: "description", content: "Keep a full-body checkup record against WHO and clinical ranges, read lab report PDFs, and get Indian home-diet guidance from KayaSaiyam AI." },
      { name: "author", content: "ByteForce" },
      { property: "og:title", content: "ArogyaSync" },
      { property: "og:description", content: "Keep a full-body checkup record against WHO and clinical ranges, read lab report PDFs, and get Indian home-diet guidance from KayaSaiyam AI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Lexend:wght@500;600&family=Manrope:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Applies the saved theme before first paint so the page never flashes the wrong one. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const syncProfile = useServerFn(getProfile);
  useEffect(() => {
    if (import.meta.env["VITE_ENABLE_WEB_VITALS"] === "true") void import("@/lib/client-metrics").then(m => m.startClientMetrics()).catch(() => undefined);
  }, []);

  // The one auth listener: re-run route guards when the signed-in identity changes.
  useEffect(() => {
    const pending = new Set<ReturnType<typeof setTimeout>>();
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      if (event === "SIGNED_IN") {
        // Leave the auth callback before the server-function middleware reads the session.
        const timer = setTimeout(() => {
          pending.delete(timer);
          void syncProfile().then((result) => {
            if (!result.ok) toast.error("Your profile could not sync. Open Profile to try again.");
          }).catch(() => {
            toast.error("Your profile could not sync. Open Profile to try again.");
          });
        }, 0);
        pending.add(timer);
      }
      if (event === "SIGNED_OUT") {
        pending.forEach(clearTimeout);
        pending.clear();
      }
      // The page guard remembers the confirmed user; a new identity must be confirmed again.
      forgetSignedInUser();
      void router.invalidate();
      if (event !== "SIGNED_OUT") void queryClient.invalidateQueries();
    });
    return () => {
      data.subscription.unsubscribe();
      pending.forEach(clearTimeout);
    };
  }, [router, queryClient, syncProfile]);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
      <Toaster position="bottom-center" />
    </QueryClientProvider>
  );
}
