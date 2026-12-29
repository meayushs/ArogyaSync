// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { createRequire } from "node:module";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

const punycodePath = createRequire(import.meta.url).resolve("punycode/punycode.js");

export default defineConfig({
  nitro: {
    preset: "vercel",
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    build: {
      rolldownOptions: {
        output: {
          // Split stable third-party libraries into long-lived cacheable chunks without altering SSR/Nitro resolution.
          manualChunks(id) {
            if (!id.includes("node_modules")) return undefined;
            if (id.includes("recharts") || id.includes("d3-")) return "vendor-charts";
            if (id.includes("framer-motion") || id.includes("motion-dom") || id.includes("motion-utils")) return "vendor-motion";
            if (id.includes("@supabase")) return "vendor-supabase";
            if (id.includes("lucide-react")) return "vendor-icons";
            if (id.includes("node_modules/react/") || id.includes("node_modules/react-dom/") || id.includes("scheduler")) return "vendor-react";
            return undefined;
          },
        },
      },
    },
    plugins: [
      {
        // The MongoDB driver's URL parser asks for the npm "punycode/" package by its trailing slash,
        // which the server build cannot resolve; point it at the package file before other resolvers run.
        name: "resolve-npm-punycode",
        enforce: "pre",
        resolveId: {
          order: "pre",
          handler(source) {
            return source === "punycode/" ? punycodePath : null;
          },
        },
      },
    ],
  },
});
