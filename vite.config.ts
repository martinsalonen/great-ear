import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { SECURITY_HEADERS } from "./src/securityHeaders.ts";

// The dev server and `vite preview` answer only to the names listed here (and
// to localhost and IP addresses), a guard against DNS rebinding. ".local"
// names come from mDNS on the local network, e.g. the dev VM as
// devbox.local, and can't be registered on the internet.
// The dev VM's own names, which only point at it on Martin's network.
const allowedHosts = [".local", "devbox.marsal.io", "test.marsal.io"];

export default defineConfig({
  plugins: [react()],
  server: { allowedHosts },
  // The e2e tests run against the preview, under the same security headers
  // as production. The dev server doesn't send them: its hot reloading needs
  // an inline script, which the policy forbids.
  preview: { allowedHosts, headers: { ...SECURITY_HEADERS } },
  test: {
    // scripts/: the audit script is a CI check of its own (#188).
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "scripts/**/*.test.mjs"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      reporter: ["text", "html"],
    },
  },
});
