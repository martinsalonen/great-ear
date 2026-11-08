import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// The dev server and `vite preview` answer only to the names listed here (and
// to localhost and IP addresses), a guard against DNS rebinding. ".local"
// names come from mDNS on the local network, e.g. the dev VM as
// devbox.local, and can't be registered on the internet.
const allowedHosts = [".local"];

export default defineConfig({
  plugins: [react()],
  server: { allowedHosts },
  preview: { allowedHosts },
  test: {
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      reporter: ["text", "html"],
    },
  },
});
