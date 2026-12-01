import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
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

export default defineConfig(({ mode }) => ({
  plugins: [react()],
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
