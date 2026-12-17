import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { loadEnv, type Connect, type Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { offlineOn } from "./src/offline/switch.ts";
import { PAGE_ADDRESSES } from "./src/ui/route.ts";
import { SECURITY_HEADERS } from "./src/securityHeaders.ts";

// The dev server and `vite preview` answer only to the names listed here (and
// to localhost and IP addresses), a guard against DNS rebinding. ".local"
// names come from mDNS on the local network and can't be registered on the
// internet. Any other name comes from DEV_HOSTS, a comma-separated list in
// .env.local, which git ignores, so nobody's own names are in the code
// (README, "Getting started"). List exact names, never a whole domain.
function allowedHosts(mode: string): string[] {
  const names = loadEnv(mode, process.cwd(), "DEV_HOSTS").DEV_HOSTS ?? "";
  return [
    ".local",
    ...names
      .split(",")
      .map((name) => name.trim())
      .filter(Boolean),
  ];
}

// The licence notices travel with every copy of the built app: the AGPL, and
// the licences of what's bundled, ask for that. Plain text, so a browser
// shows them as they are.
const NOTICES = [
  ["LICENSE", "LICENSE.txt"],
  ["THIRD-PARTY-NOTICES.md", "THIRD-PARTY-NOTICES.txt"],
  ["TRADEMARKS.md", "TRADEMARKS.txt"],
] as const;

function licenceNotices(): Plugin {
  return {
    name: "licence-notices",
    apply: "build",
    generateBundle() {
      for (const [source, fileName] of NOTICES) {
        this.emitFile({
          type: "asset",
          fileName,
          source: readFileSync(source, "utf8"),
        });
      }
    },
  };
}

// Match the deployed _redirects rules in development and preview. Vite's
// default single-page fallback also serves index.html for missing files.
function servePages({ middlewares }: { middlewares: Connect.Server }) {
  middlewares.use((request, _response, next) => {
    const path = request.url?.split("?")[0];
    if (path && PAGE_ADDRESSES.includes(path)) request.url = "/index.html";
    next();
  });
}

export default defineConfig(({ mode, command }) => ({
  define: {
    __OFFLINE__: JSON.stringify(command === "build" && offlineOn()),
  },
  // Vite lists the licence of every library in the bundle, so the list can't
  // fall behind the dependencies.
  build: { license: { fileName: "THIRD-PARTY-LIBRARIES.txt" } },
  appType: "mpa",
  plugins: [
    react(),
    licenceNotices(),
    {
      name: "page-paths",
      configureServer: servePages,
      configurePreviewServer: servePages,
    },
  ],
  server: { allowedHosts: allowedHosts(mode) },
  // The e2e tests run against the preview, under the same security headers
  // as production. The dev server doesn't send them: its hot reloading needs
  // an inline script, which the policy forbids.
  preview: {
    allowedHosts: allowedHosts(mode),
    headers: { ...SECURITY_HEADERS },
  },
  test: {
    // scripts/: the audit script is a CI check of its own (#188).
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "scripts/**/*.test.mjs"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      reporter: ["text", "html"],
    },
  },
}));
