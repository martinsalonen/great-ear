import { expect, test } from "@playwright/test";

import { closePanel, openSettings } from "./interval-panels";

test("lists the exercises and opens the interval quiz", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/");
  const playable = page.getByRole("region", { name: "Choose an exercise" });
  const exercises = playable.getByRole("listitem");
  await expect(exercises).toHaveCount(6);
  await expect(playable.getByText("Coming soon")).toHaveCount(0);
  await expect(playable.getByRole("link")).toHaveCount(6);

  await page.getByRole("link", { name: /^Intervals/ }).click();
  await expect(page).toHaveURL("/intervals");
  await expect(page).toHaveTitle("Intervals · Great Ear");
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();

  await page.getByRole("link", { name: "← All exercises" }).click();
  await expect(page).toHaveTitle("Great Ear");
  await expect(exercises).toHaveCount(6);

  // The browser's back button returns to the quiz.
  await page.goBack();
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();

  expect(errors).toEqual([]);
});

test("the six links keep reading and tab order in one and two columns", async ({
  page,
}) => {
  await page.goto("/");
  const links = page
    .getByRole("region", { name: "Choose an exercise" })
    .getByRole("link");
  const destinations = [
    ["Intervals", "/intervals"],
    ["Chords", "/chords"],
    ["Chord progressions", "/progressions"],
    ["Scale degrees", "/degrees"],
    ["Melodies", "/melodies"],
    ["Musical memory", "/musical-memory"],
  ] as const;
  for (const [width, size, columns] of [
    [320, 24, 1],
    [320, 32, 1],
    [390, 16, 1],
    [1280, 16, 2],
    [1280, 32, 1],
  ] as const) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate((px) => {
      document.documentElement.style.fontSize = px + "px";
    }, size);
    await links.first().focus();
    for (const [i, [name, path]] of destinations.entries()) {
      if (i) await page.keyboard.press("Tab");
      const link = links.nth(i);
      await expect(link).toBeFocused();
      await expect(link).toHaveAccessibleName(new RegExp("^" + name));
      await expect(link).toHaveAttribute("href", path);
    }
    const boxes = await links.evaluateAll((items) =>
      items.map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return { x, y, width, height };
      }),
    );
    expect(new Set(boxes.map((box) => box.x)).size).toBe(columns);
    for (const [i, box] of boxes.entries()) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.height).toBeGreaterThanOrEqual(44);
      const previous = boxes[i - 1];
      if (!previous) continue;
      if (i % columns === 0)
        expect(box.y).toBeGreaterThanOrEqual(previous.y + previous.height);
      else {
        expect(box.y).toBe(previous.y);
        expect(box.x).toBeGreaterThanOrEqual(previous.x + previous.width);
      }
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`exercise cards and practice headers in ${colorScheme} mode`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/");
    const links = page
      .getByRole("region", { name: "Choose an exercise" })
      .getByRole("link");
    const colours = new Set<string>();
    const drawings = new Set<string>();
    for (const link of await links.all()) {
      const cardIcon = link.locator("svg");
      const ink = await cardIcon.evaluate(
        (icon) => getComputedStyle(icon).color,
      );
      const drawing = await cardIcon.innerHTML();
      await expect(cardIcon).toBeVisible();
      await expect(cardIcon).toHaveAttribute("aria-hidden", "true");
      const tint = await cardIcon.evaluate(
        (icon) => getComputedStyle(icon).backgroundColor,
      );
      expect(tint).not.toBe("rgba(0, 0, 0, 0)");
      expect(tint).not.toBe(ink);
      const wash = await cardIcon.evaluate(
        (icon) => getComputedStyle(icon).backgroundImage,
      );
      if (colorScheme === "dark") expect(wash).not.toBe("none");
      drawings.add(drawing);
      colours.add(ink);
      await link.click();
      await page.mouse.move(0, 0);
      if (new URL(page.url()).pathname === "/melodies") {
        await expect(
          page.getByRole("heading", { level: 2, name: "Melodies" }),
        ).toBeVisible();
        await expect(page.getByRole("group", { name: "Piano" })).toBeVisible();
        await expect(
          page.getByRole("button", { name: "Play", exact: true }),
        ).toBeVisible();
        await page.getByRole("link", { name: "← All exercises" }).click();
        continue;
      }
      if (new URL(page.url()).pathname === "/progressions") {
        await expect(
          page.getByRole("heading", { level: 2, name: "Chord progressions" }),
        ).toBeVisible();
        await expect(
          page.getByRole("group", { name: "Answers" }).getByRole("button"),
        ).toHaveCount(3);
        await expect(
          page.getByRole("button", { name: "Play example" }),
        ).toBeVisible();
        await page.getByRole("link", { name: "← All exercises" }).click();
        continue;
      }
      if (new URL(page.url()).pathname === "/chords") {
        // Chords opens with the listening wave and a question as its heading.
        await expect(
          page.getByRole("heading", { level: 2, name: "Major or minor?" }),
        ).toBeVisible();
        await expect(page.locator(".ch-wave .ribbons")).toBeVisible();
        await expect(
          page.getByRole("button", { name: "Start quiz" }),
        ).toBeVisible();
        await page.getByRole("link", { name: "← All exercises" }).click();
        continue;
      }
      if (new URL(page.url()).pathname === "/musical-memory") {
        await expect(
          page.getByRole("heading", { level: 2, name: "Musical memory" }),
        ).toBeVisible();
        const icon = page.locator(".memory-hub svg.exercise-icon");
        await expect(icon).toBeVisible();
        await expect(icon).toHaveAttribute("aria-hidden", "true");
        expect(await icon.innerHTML()).toBe(drawing);
        await expect(icon.locator("path").first()).toBeVisible();
        await expect(
          page.getByRole("button", { name: "Play", exact: true }),
        ).toBeVisible();
        await openSettings(page);
        await closePanel(page);
        await page.getByRole("link", { name: "← All exercises" }).click();
        continue;
      }
      const icon = page.getByRole("heading", { level: 2 }).locator("svg");
      await expect(icon).toBeVisible();
      await expect(icon).toHaveAttribute("aria-hidden", "true");
      await expect(icon).toHaveCSS("fill", ink);
      expect(await icon.innerHTML()).toBe(drawing);
      // The illustration and its tile stay recognisable at heading size.
      await expect(icon).toHaveCSS("background-color", tint);
      await expect(icon).toHaveCSS("background-image", wash);
      await expect(icon.locator("path").first()).toBeVisible();
      await expect(
        page.getByRole("button", { name: /^Play( question)?$/ }),
      ).toHaveCSS("background-color", ink);
      const panel = await openSettings(page);
      const selected = panel.locator("label").filter({
        has: page.getByRole("radio", { name: "Progressive", checked: true }),
      });
      await expect(selected).toHaveCSS("background-color", tint);
      await closePanel(page);
      await page.getByRole("link", { name: "← All exercises" }).click();
    }
    expect(colours.size).toBe(6);
    expect(drawings.size).toBe(6);
  });
}

for (const [width, size] of [
  [360, 16],
  [360, 20],
  [360, 24],
  [320, 24],
] as const) {
  test(`exercise icons fit without pushing answers down at ${width} px, ${size} px text`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    const answersTop = () =>
      page
        .getByRole("group", {
          name: ["/degrees", "/melodies"].includes(new URL(page.url()).pathname)
            ? "Piano"
            : "Answers",
          exact: true,
        })
        .evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    for (const [path, title] of [
      ["/intervals", "Intervals"],
      ["/chords", "Major or minor?"],
      ["/progressions", "Chord progressions"],
      ["/degrees", "Scale degrees"],
      ["/melodies", "Melodies"],
      ["/musical-memory", "Musical memory"],
    ] as const) {
      await page.goto(path);
      const heading = page.getByRole("heading", { name: title, exact: true });
      await expect(heading).toBeVisible();
      const { lines, overflow } = await heading.evaluate((el, size) => {
        document.documentElement.style.fontSize = `${size}px`;
        return {
          lines:
            el.getBoundingClientRect().height /
            Number.parseFloat(getComputedStyle(el).lineHeight),
          overflow: el.scrollWidth - el.clientWidth,
        };
      }, size);
      expect(overflow, title).toBe(0);
      expect(lines, title).toBeLessThanOrEqual(size === 16 ? 1.01 : 2.01);

      if (path === "/musical-memory") {
        await expect(heading.locator("svg")).toHaveCount(0);
        await expect(page.locator(".memory-hub svg")).toBeInViewport();
        continue;
      }
      if (path === "/melodies") {
        // The approved Melodies title is already text only.
        await expect(heading.locator("svg")).toHaveCount(0);
        await expect(
          page.getByRole("group", { name: "Piano" }),
        ).toBeInViewport();
        continue;
      }
      // Compare with the original text-only heading at the same text size.
      const withIcon = await answersTop();
      await heading.evaluate((el) => {
        el.querySelector("svg")?.remove();
        el.style.display = "block";
        el.style.fontSize = "1.85rem";
      });
      expect(withIcon, title).toBeLessThanOrEqual((await answersTop()) + 0.5);
    }
  });
}

test("keeps upcoming exercises separate and invites ideas by email", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText("Coming soon")).toHaveCount(1);
  const upcoming = page.getByRole("region", { name: "Coming soon" });
  const list = upcoming.getByRole("list");
  await expect(list.getByRole("listitem")).toHaveText([
    /^Tuning/,
    /^Scales/,
    /^Rhythm/,
  ]);
  await expect(list.getByRole("link")).toHaveCount(0);
  await expect(list.getByRole("button")).toHaveCount(0);
  const email = upcoming.getByRole("link", { name: "Send your idea by email" });
  await expect(email).toHaveAttribute(
    "href",
    "mailto:feedback@greatear.app?subject=Great%20Ear%20exercise%20idea",
  );
  await page.getByRole("link", { name: /^Scale degrees/ }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: /^Melodies/ })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: /^Musical memory/ }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(email).toBeFocused();
});

test("opens Scale degrees by its exercise name", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /^Scale degrees/ }).click();
  await expect(page).toHaveURL("/degrees");
  await expect(page).toHaveTitle("Scale degrees · Great Ear");
  await expect(
    page.getByRole("heading", { name: "Scale degrees" }),
  ).toBeVisible();
});

test("shows the home page for an unknown link", async ({ page }) => {
  await page.goto("/#/no-such-page");
  await expect(
    page.getByRole("heading", { name: "Choose an exercise" }),
  ).toBeVisible();
});

test("shows which build is running, at the bottom of every page", async ({
  page,
}) => {
  // What production serves (scripts/hosting-files.mjs).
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
    footer.getByRole("link", { name: "Code licence (AGPLv3)" }),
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

// The home page's wordmark and an exercise page's smaller name wrap at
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
    { path: "/", measured: "Choose an exercise" },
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
          : page.getByRole("heading", { name: "Choose an exercise" });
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

test("explains the app, from a link on every page", async ({ page }) => {
  await page.goto("/");
  const link = page.getByRole("link", { name: "About", exact: true });
  await link.click();
  await expect(page).toHaveURL("/about");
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

  await page.getByRole("link", { name: "← All exercises" }).click();
  await expect(
    page.getByRole("heading", { name: "Choose an exercise" }),
  ).toBeVisible();

  // The quiz has the link too.
  await page.goto("/#/intervals");
  await expect(link).toBeVisible();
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
  await expect(page).toHaveURL("/changes");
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
