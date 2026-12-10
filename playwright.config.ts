import { defineConfig, devices } from "@playwright/test";

const port = 4173;

export default defineConfig({
  testDir: "e2e",
  // Spread single tests over the workers, not only whole files: otherwise
  // the file with the most tests runs alone at the end. Each test has its
  // own browser context, so they share nothing (docs/decisions.md).
  fullyParallel: true,
  // Benchmark only (draft PR, never merged): three workers on CI's 4-vCPU
  // runner, against the default of two. Local runs keep the default.
  workers: process.env.CI ? 3 : undefined,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: {
          args: ["--autoplay-policy=no-user-gesture-required"],
        },
      },
    },
  ],
  // Serves the existing dist/ build; run `npm run build` first.
  webServer: {
    command: `npm run preview -- --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
  },
});
