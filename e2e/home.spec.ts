import { expect, test } from "@playwright/test";

test("lists the exercises and opens the interval quiz", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/");
  const exercises = page
    .getByRole("region", { name: "Exercises" })
    .getByRole("listitem");
  await expect(exercises).toHaveCount(4);
  // Every exercise is finished (#164), so each one is a link.
  await expect(page.getByText("Coming soon")).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Exercises" }).getByRole("link"),
  ).toHaveCount(4);

  await page.getByRole("link", { name: /^Intervals/ }).click();
  await expect(page).toHaveURL(/#\/intervals$/);
  await expect(page).toHaveTitle("Intervals · Great Ear");
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();

  await page.getByRole("link", { name: "← All exercises" }).click();
  await expect(page).toHaveTitle("Great Ear");
  await expect(exercises).toHaveCount(4);

  // The browser's back button returns to the quiz.
  await page.goBack();
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();

  expect(errors).toEqual([]);
});

test("opens functional ear training, the scale-degree exercise", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: /^Functional ear training/ }).click();
  await expect(page).toHaveURL(/#\/degrees$/);
  await expect(page).toHaveTitle("Scale degrees · Great Ear");
  await expect(
    page.getByRole("heading", { name: "Scale degrees" }),
  ).toBeVisible();
});

test("shows the home page for an unknown link", async ({ page }) => {
  await page.goto("/#/no-such-page");
  await expect(page.getByRole("heading", { name: "Exercises" })).toBeVisible();
});

test("shows which build is running, at the bottom of every page", async ({
  page,
}) => {
  // What production serves (see the Dockerfile and deploy/deploy.sh).
  await page.route("**/version.json", (route) =>
    route.fulfill({
      json: {
        commit: "e61a10e5f9d9e5c5c3a15e63b9a14b606aaef58d",
        built: "2026-11-08T21:53:02Z",
      },
    }),
  );
  await page.route("**/release.json", (route) =>
    route.fulfill({ json: { release: "v0.5.0", environment: "production" } }),
  );

  await page.goto("/");
  // In the footer since #8; the header no longer names anyone.
  const build = page
    .getByRole("contentinfo")
    .getByText("v0.5.0 · built 8 Nov 2026");
  await expect(build).toBeVisible();
  await expect(build).toHaveText("v0.5.0 · built 8 Nov 2026");

  await page.getByRole("link", { name: /^Intervals/ }).click();
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  await expect(build).toBeVisible();
});

test("says it's a development build without those files", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("contentinfo").getByText("Development build"),
  ).toBeVisible();
});

test("links to the source, the licence and a new issue (#8)", async ({
  page,
}) => {
  await page.goto("/");
  // The mark in the header, found there so the footer's text link can't
  // stand in for it.
  const header = page.getByRole("navigation", { name: "Site" });
  await expect(
    header.getByRole("link", { name: "Source code on GitHub" }),
  ).toHaveAttribute("href", "https://github.com/martinsalonen/great-ear");

  const footer = page.getByRole("contentinfo");
  await expect(
    footer.getByRole("link", { name: "Code licence (MIT)" }),
  ).toHaveAttribute(
    "href",
    "https://github.com/martinsalonen/great-ear/blob/main/LICENSE",
  );
  await expect(
    footer.getByRole("link", { name: "Source on GitHub" }),
  ).toHaveAttribute("href", "https://github.com/martinsalonen/great-ear");
  // Feedback by email, for people without a GitHub account.
  await expect(
    footer.getByRole("link", { name: "Email feedback" }),
  ).toHaveAttribute("href", "mailto:feedback@greatear.app");
  await expect(
    footer.getByRole("link", { name: "Report a problem on GitHub" }),
  ).toHaveAttribute(
    "href",
    "https://github.com/martinsalonen/great-ear/issues/new/choose",
  );
  // The piano samples are credited, with their licence.
  await expect(
    footer.getByText(/Salamander Grand Piano by Alexander Holm/),
  ).toBeVisible();
  await expect(footer.getByRole("link", { name: "CC BY 3.0" })).toHaveAttribute(
    "href",
    "https://creativecommons.org/licenses/by/3.0/",
  );
});

// The home page's large name and an exercise page's small one wrap at
// different widths, so both are checked, on a common phone and the
// narrowest one still in use.
// Larger text, as some people set in their browser, wraps them sooner still.
for (const { width, text } of [
  { width: 320, text: 16 },
  { width: 360, text: 16 },
  { width: 360, text: 20 },
  { width: 481, text: 20 },
]) {
  for (const { path, measured } of [
    { path: "/", measured: "Exercises" },
    { path: "/#/intervals", measured: "Play" },
  ]) {
    test(`keeps ${path} still while the build files load, ${width} px wide, ${text} px text (#8)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 760 });
      await page.addInitScript((size) => {
        document.addEventListener("DOMContentLoaded", () => {
          document.documentElement.style.fontSize = `${size}px`;
        });
      }, text);
      // Hold both build files until the page has been measured.
      let release: () => void = () => undefined;
      const released = new Promise<void>((resolve) => (release = resolve));
      await page.route("**/version.json", async (route) => {
        await released;
        await route.fulfill({
          json: {
            commit: "e61a10e5f9d9e5c5c3a15e63b9a14b606aaef58d",
            built: "2026-11-08T21:53:02Z",
          },
        });
      });
      await page.route("**/release.json", async (route) => {
        await released;
        await route.fulfill({
          json: { release: "sha-e61a10e", environment: "staging" },
        });
      });

      await page.goto(path);
      // The header works before anything has loaded.
      const site = page.getByRole("navigation", { name: "Site" });
      await expect(site.getByRole("link", { name: "About" })).toBeVisible();
      const control =
        measured === "Play"
          ? page.getByRole("button", { name: "Play" })
          : page.getByRole("heading", { name: "Exercises" });
      await expect(control).toBeVisible();
      const before = await control.boundingBox();

      release();
      // Staging says so in the header, next to the name.
      await expect(
        page.locator("header").getByText("Staging", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("contentinfo").getByText("Staging · built 8 Nov 2026"),
      ).toBeVisible();
      expect(await control.boundingBox()).toEqual(before);
      // Nothing sticks out sideways.
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
    });
  }
}

test("explains the app and how it's made, from a link on every page", async ({
  page,
}) => {
  await page.goto("/");
  const link = page.getByRole("link", { name: "About", exact: true });
  await link.click();
  await expect(page).toHaveURL(/#\/about$/);
  await expect(page).toHaveTitle("About · Great Ear");
  await expect(
    page.getByRole("heading", { name: "About", exact: true }),
  ).toBeVisible();
  // Ideas by email, for people without a GitHub account, or on GitHub.
  const about = page.getByRole("region", { name: "About" });
  await expect(
    about.getByRole("link", { name: "feedback@greatear.app" }),
  ).toHaveAttribute("href", "mailto:feedback@greatear.app");
  await expect(
    about.getByRole("link", { name: "suggest it on GitHub" }),
  ).toHaveAttribute(
    "href",
    "https://github.com/martinsalonen/great-ear/issues/new/choose",
  );
  // The page doesn't link to itself.
  await expect(link).toBeHidden();

  // Each topic opens when its title is clicked.
  for (const topic of [
    "How changes are made",
    "Front-end",
    "Back-end",
    "Testing",
    "Security",
  ]) {
    await expect(page.getByRole("heading", { name: topic })).toBeVisible();
  }
  const leaked = page.getByText(/for leaked passwords and keys/);
  await expect(leaked).toBeHidden();
  await page.getByRole("heading", { name: "Security" }).click();
  await expect(leaked).toBeVisible();

  // "How changes are made" has a picture of the delivery loop, described for screen readers.
  await page.getByRole("heading", { name: "How changes are made" }).click();
  await expect(
    page.getByRole("img", { name: /^A loop of five steps/ }),
  ).toBeVisible();

  await page.getByRole("link", { name: "← All exercises" }).click();
  await expect(page.getByRole("heading", { name: "Exercises" })).toBeVisible();

  // The quiz has the link too.
  await page.goto("/#/intervals");
  await expect(link).toBeVisible();
});

test("shows the project in numbers, when the build has them", async ({
  page,
}) => {
  // What CD's metrics job writes (scripts/metrics.mjs).
  await page.route("**/metrics.json", (route) =>
    route.fulfill({
      json: {
        generated: "2026-11-08T22:47:21Z",
        firstCommit: "2026-11-06T14:36:21+02:00",
        commits: 61,
        unitTests: 124,
        browserTests: 14,
        // From an older build: the page no longer shows it.
        claudeShare: 97,
      },
    }),
  );
  await page.goto("/#/about");
  await page.getByRole("heading", { name: "In numbers" }).click();
  await expect(page.getByText("As of the build on 8 Nov 2026")).toBeVisible();
  await expect(page.getByText("2 days old · 61 commits")).toBeVisible();
  await expect(
    page.getByText("124 unit tests · 14 browser tests"),
  ).toBeVisible();
  await expect(page.getByText(/co-written by Claude/)).toHaveCount(0);
});

test("says where the numbers come from, without them", async ({ page }) => {
  // As on the dev server and in CI: only CD's build has the file.
  await page.route("**/metrics.json", (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.goto("/#/about");
  await page.getByRole("heading", { name: "In numbers" }).click();
  await expect(
    page.getByText(/worked out each time the live site is built/),
  ).toBeVisible();
});

test("lists what's new, features first, everything on request", async ({
  page,
}) => {
  // What CD's metrics job writes, and what production says it runs.
  await page.route("**/metrics.json", (route) =>
    route.fulfill({
      json: {
        changes: {
          unreleased: [
            { kind: "feat", text: "Remember settings and stats" },
            { kind: "docs", text: "A note in the docs" },
          ],
          releases: [
            {
              version: "v0.8.0",
              date: "2026-11-09",
              entries: [
                { kind: "feat", text: "Harmonic intervals" },
                { kind: "chore", text: "Tidy the build" },
              ],
            },
            { version: "v0.1.1", date: "2026-11-07", entries: [] },
          ],
        },
      },
    }),
  );
  await page.route("**/release.json", (route) =>
    route.fulfill({ json: { release: "v0.9.0", environment: "production" } }),
  );

  await page.goto("/");
  await page.getByRole("link", { name: "What's new" }).click();
  await expect(page).toHaveURL(/#\/changes$/);
  await expect(page).toHaveTitle("What's new · Great Ear");
  // The page doesn't link to itself.
  await expect(page.getByRole("link", { name: "What's new" })).toBeHidden();

  // The untagged changes are named after the running release.
  // Each release is a level-3 heading; nothing else on the page is.
  const releases = page.getByRole("heading", { level: 3 });
  await expect(releases).toHaveText([
    "v0.9.0",
    "v0.8.0 · 9 Nov 2026",
    "v0.1.1 · 7 Nov 2026",
  ]);
  await expect(page.getByText("Remember settings and stats")).toBeVisible();
  await expect(page.getByText("A note in the docs")).toBeHidden();
  // v0.1.1 has nothing a tester would notice.
  await expect(page.getByText("No visible changes.")).toHaveCount(1);

  // Everything, on request, and remembered.
  const all = page.getByRole("checkbox", { name: /^Show all changes/ });
  await all.check();
  await expect(page.getByText("A note in the docs")).toBeVisible();
  await expect(page.getByText("Tidy the build")).toBeVisible();
  await page.reload();
  await expect(all).toBeChecked();
  await expect(page.getByText("A note in the docs")).toBeVisible();
});

test("says where the changes come from, without the list", async ({ page }) => {
  await page.route("**/metrics.json", (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.goto("/#/changes");
  await expect(
    page.getByText(/worked out each time the live site is built/),
  ).toBeVisible();
});
