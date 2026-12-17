import { defineConfig, devices } from "@playwright/test";

// On Linux, CI included, adds Roboto to the machine's fonts for the browser
// tests: the app's font list names it, so Chromium draws text in it unless
// a font earlier in the list is installed (e2e/fonts/README.md). Set it
// yourself to try other fonts.
process.env.FONTCONFIG_FILE ??= `${import.meta.dirname}/e2e/fonts/fonts.conf`;

const port = 4173;

const chrome = {
  ...devices["Desktop Chrome"],
  launchOptions: {
    args: [
      "--autoplay-policy=no-user-gesture-required",
      // Playwright mutes the browsers, but each still streams to the computer's
      // audio server, which costs CPU. This gives them a stand-in device: the
      // audio clock still runs, and the tests never check the sound itself.
      "--disable-audio-output",
    ],
  },
};

export default defineConfig({
  testDir: "e2e",
  // Spread single tests over the workers, not only whole files: otherwise
  // the file with the most tests runs alone at the end. Each test has its
  // own browser context, so they share nothing.
  fullyParallel: true,
  // Three workers on CI's 4-vCPU runner, one more than the default: measured
  // about 12 s faster, with no flaky tests. Local runs keep the default.
  workers: process.env.CI ? 3 : undefined,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "on-first-retry",
  },
  // Prepares the offline tests' builds.
  globalSetup: "./e2e/offline/builds.mjs",
  projects: [
    {
      name: "chromium",
      testIgnore: "offline/**",
      use: {
        ...chrome,
        // These tests stand in for some of the site's files (page.route),
        // which a service worker would answer first.
        serviceWorkers: "block",
      },
    },
    {
      // Offline use (#42), each test against a small site of its own.
      name: "offline",
      testMatch: "offline/**/*.spec.ts",
      use: chrome,
    },
  ],
  // Serves the existing dist/ build; run `npm run build` first.
  webServer: {
    command: `npm run preview -- --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
  },
});
