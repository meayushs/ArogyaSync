import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // A new page opens at the top at once; a smooth scroll would fight the page fade.
    scrollRestorationBehavior: "instant",
    // Pages are fetched as soon as a link is hovered, focused or touched, and never wait on a refetch.
    defaultPreload: "intent",
    defaultPreloadDelay: 0,
    defaultStaleReloadMode: "background",
    // The previous page is never held for long: a placeholder takes over after a moment.
    defaultPendingMs: 120,
    defaultPendingMinMs: 200,
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
  });

  return router;
};
