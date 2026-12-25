import type { Page } from "@playwright/test";
import {
  type Site,
  expect,
  expectNotReady,
  expectReady,
  label,
  navigateDuringUpdate,
  openUntilReady,
  practise,
  stats,
  stores,
  test,
  workers,
} from "./site";

/**
 * Offline use (#42), in builds made like a deployed one with it switched on
 * (builds.mjs), whichever way the switch is. The service worker's own rules
 * are in src/offline/worker.js.
 */

test("plays offline in the first visit, before anything was played", async ({
  page,
  site,
}) => {
  await openUntilReady(page);
  // The piano loads at the first Play, so none of it has been used yet.
  site.goOffline();
  await practise(page);
});

test("the start page's footer says when it's ready, and when there's an update", async ({
  page,
  site,
}) => {
  site.broken.set("/icon-512.png", "slow");
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  const note = footer.getByRole("link", { name: "Ready to use offline" });
  const update = footer.getByRole("link", { name: "Update available" });
  await expect(label(page)).toContainText("v1.0.0");
  await expect(note).toBeVisible({ timeout: 15000 });

  // Without a connection too, and it leads to the details.
  site.goOffline();
  await page.reload();
  await expect(note).toBeVisible();
  await note.click();
  await expectReady(page);
  // Only on the start page: nothing distracts from an exercise.
  await expect(note).toHaveCount(0);

  site.online = true;
  site.build = "v2";
  await page.goto("/#/");
  await page.reload();
  await expect(update).toBeVisible();
  await expect(note).toHaveCount(0);
  await update.click();
  await expect(page.getByText(/An update is ready/)).toBeVisible();
  // The footer says something else now, so this mustn't point to it.
  await expect(page.getByText(/bottom of the start page/)).toHaveCount(0);
});

test("the start page stops saying it's ready once a saved sound is gone", async ({
  page,
  site,
}) => {
  const note = page.getByRole("link", { name: "Ready to use offline" });
  await page.goto("/");
  await expect(note).toBeVisible({ timeout: 15000 });
  await page.getByRole("link", { name: /^Intervals/ }).click();
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();

  // The browser may delete saved files while the app is open.
  site.goOffline();
  await page.evaluate(async () => {
    for (const name of await caches.keys()) {
      const store = await caches.open(name);
      const sound = (await store.keys()).find((r) => r.url.endsWith(".mp3"));
      if (sound) await store.delete(sound);
    }
  });
  await page.getByRole("link", { name: "← All exercises" }).click();
  await expect(
    page.getByRole("heading", { name: "Choose an exercise" }),
  ).toBeVisible();
  await expect(note).toHaveCount(0);
});

// Larger text, as some people set in their browser, takes more lines.
for (const { width, text } of [
  { width: 320, text: 16 },
  { width: 390, text: 16 },
  { width: 360, text: 24 },
  { width: 360, text: 32 },
  { width: 480, text: 16 },
  { width: 1280, text: 16 },
]) {
  test(`the footer's links stay still when it has something to say, ${width} px wide, ${text} px text`, async ({
    page,
    site,
  }) => {
    await page.setViewportSize({ width, height: 760 });
    await page.addInitScript((size) => {
      document.addEventListener("DOMContentLoaded", () => {
        document.documentElement.style.fontSize = `${size}px`;
      });
    }, text);
    const places = async () => {
      const links = page
        .getByRole("contentinfo")
        .getByRole("link", { name: /AGPLv3|GitHub|Email|CC BY/ });
      await expect(links).toHaveCount(5);
      return links.evaluateAll((all) =>
        all.map((link) => {
          const { x, y } = link.getBoundingClientRect();
          return { x, y: y + window.scrollY };
        }),
      );
    };
    // Browsers round text widths to fractions of a pixel, which nobody sees.
    const expectStill = async (before: { x: number; y: number }[]) => {
      for (const [i, { x, y }] of (await places()).entries()) {
        expect(Math.abs(x - (before[i]?.x ?? NaN))).toBeLessThan(0.5);
        expect(Math.abs(y - (before[i]?.y ?? NaN))).toBeLessThan(0.5);
      }
    };
    const note = page.getByRole("link", { name: "Ready to use offline" });
    // Keep the first download unfinished until we've measured the links.
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    site.broken.set("/icon-512.png", held);
    await page.goto("/");
    await expect(label(page)).toContainText("v1.0.0");
    await expect(note).toHaveCount(0);
    const before = await places();
    release();
    await expect(note).toBeVisible({ timeout: 15000 });
    await expectStill(before);

    site.build = "v2";
    await page.evaluate(() =>
      navigator.serviceWorker.getRegistration().then((r) => r?.update()),
    );
    await expect(
      page.getByRole("link", { name: "Update available" }),
    ).toBeVisible({ timeout: 15000 });
    await expectStill(before);

    // The button is on the first screen, and covers nothing. The page didn't
    // move for it either: the footer is still where it was.
    const button = await updateButton(page).boundingBox();
    const around = [
      page.getByRole("heading", { name: "Choose an exercise" }),
      page.getByRole("link", { name: /^Intervals/ }),
      page.getByRole("link", { name: "What's new" }),
      page.getByRole("link", { name: "About" }),
      page.getByRole("link", { name: "Source code on GitHub" }),
    ];
    if (!button) throw new Error("no button");
    expect(button.y + button.height).toBeLessThan(760);
    for (const item of around) {
      const box = await item.evaluate((element) => {
        // A heading is as wide as the page; its text isn't.
        const range = document.createRange();
        range.selectNodeContents(element);
        const { left, right, top, bottom } = (
          element.tagName === "H2" ? range : element
        ).getBoundingClientRect();
        return { left, right, top, bottom };
      });
      const apart =
        box.right <= button.x ||
        box.left >= button.x + button.width ||
        box.bottom <= button.y + 0.5 ||
        box.top >= button.y + button.height - 0.5;
      expect(apart).toBe(true);
    }
  });
}

/** Opens v1 on the start page, with v2 downloaded and waiting. */
async function openWithUpdate(
  page: Page,
  site: Site,
  workerEdits: Site["workerEdits"] = [],
) {
  // A page opened earlier installs the first version. Opening another
  // while it takes over can leave that one without a worker
  // (clients.claim() misses a page still loading), so wait until the
  // first is in charge.
  if (page.url() !== "about:blank") {
    await page.waitForFunction(
      () => navigator.serviceWorker.controller?.state === "activated",
      null,
      { timeout: 15000 },
    );
  }
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "Ready to use offline" }),
  ).toBeVisible({ timeout: 15000 });
  site.build = "v2";
  site.workerEdits.push(...workerEdits);
  await page.reload();
  await expect(updateButton(page)).toBeVisible();
  await expect(label(page)).toContainText("v1.0.0");
}

/** Deletes the waiting version's saved page, as a browser short of room may. */
async function loseItsPage(page: Page) {
  const removed = await page.evaluate(async () => {
    const waiting = (await navigator.serviceWorker.getRegistration())?.waiting;
    const worker = await (await fetch(waiting?.scriptURL ?? "")).text();
    const name = /"store":\s*"([^"]+)"/.exec(worker)?.[1] ?? "";
    return (await caches.open(name)).delete("/");
  });
  expect(removed).toBe(true);
}

const updateButton = (page: Page) =>
  page.getByRole("button", { name: "Update", exact: true });
/** There's an update, but no button to change to it now. */
async function expectNoButton(page: Page, timeout = 5000) {
  await expect(page.getByRole("button", { name: /^Updat/ })).toHaveCount(0, {
    timeout,
  });
  await expect(
    page.getByRole("link", { name: "Update available" }),
  ).toBeVisible();
}

test("the Update button changes to the new version at once, stats kept", async ({
  page,
  site,
}) => {
  await page.goto("/#/intervals");
  await practise(page);
  const before = await stats(page);
  expect(before).not.toBeNull();
  await openWithUpdate(page, site);
  // The new version is on the device already: no connection is needed.
  site.goOffline();
  await updateButton(page).click();
  await expect(label(page)).toContainText("v2.0.0");
  await expect(
    page.getByRole("link", { name: "Ready to use offline" }),
  ).toBeVisible();
  await expect(updateButton(page)).toHaveCount(0);
  await expect.poll(() => stores(page)).toHaveLength(1);
  expect(await stats(page)).toBe(before);
  await practise(page);
});

test("the Update button goes back to an earlier version too", async ({
  page,
  site,
}) => {
  site.build = "v2";
  await openUntilReady(page);
  site.build = "v1";
  await page.goto("/#/");
  await page.reload();
  await updateButton(page).click();
  await expect(label(page)).toContainText("v1.0.0");
  await practise(page);
});

test("no Update button while another copy is open, which keeps its sounds", async ({
  page,
  site,
}) => {
  await openWithUpdate(page, site);
  await expect(updateButton(page)).toBeVisible();
  const other = await page.context().newPage();
  await other.goto("/#/intervals");
  await expect(label(other)).toContainText("v1.0.0");

  await expectNoButton(page);
  await page.reload();
  await expectNoButton(page);
  await expect(label(page)).toContainText("v1.0.0");
  site.goOffline();
  await practise(other);

  // Once it's closed, the button is there again, without loading the page.
  await other.close();
  await expect(updateButton(page)).toBeVisible();
});

test("tapping Update just after another copy opened changes nothing", async ({
  page,
  site,
}) => {
  // The page still believes that it's alone.
  await page.addInitScript(() => {
    navigator.locks.query = () =>
      Promise.resolve({
        held: [{ name: "great-ear-offline", mode: "shared" }],
        pending: [],
      });
  });
  await openWithUpdate(page, site);
  const other = await page.context().newPage();
  await other.goto("/#/intervals");
  await expect(label(other)).toContainText("v1.0.0");
  await updateButton(page).click();
  await expectNoButton(page);
  await expect(label(page)).toContainText("v1.0.0");
  site.goOffline();
  await practise(other);
});

test("an update that doesn't know the button waits as before", async ({
  page,
  site,
}) => {
  await openWithUpdate(page, site, [['"take over"', '"unknown"']]);
  await updateButton(page).click();
  await expect(page.getByText("Updating…")).toBeVisible();
  // Meanwhile nothing can be started that the update would interrupt, but the
  // button that says so stays readable and keeps the keyboard's place.
  const isInert = (part: string) =>
    page
      .locator(part)
      .first()
      .evaluate((element) => element.closest("[inert]") !== null);
  for (const part of ["a.exercise", ".site-nav a", ".coming-soon a", "footer"])
    expect(await isInert(part)).toBe(true);
  expect(await isInert(".update")).toBe(false);
  await expect(page.getByRole("button", { name: "Updating…" })).toBeFocused();
  await expectNoButton(page, 10000);
  // It says what to do next, and the keyboard goes on from there.
  const failed = page.getByText(/^Couldn't update now/);
  await expect(failed).toBeVisible();
  await expect(failed).toBeFocused();
  expect(await isInert("a.exercise")).toBe(false);
  await expect(label(page)).toContainText("v1.0.0");
  await page.reload();
  await expect(label(page)).toContainText("v1.0.0");
  await practise(page);
});

test("an update whose files are gone doesn't replace the version that works", async ({
  page,
  site,
}) => {
  await openWithUpdate(page, site);
  await loseItsPage(page);
  site.goOffline();
  await updateButton(page).click();
  await expectNoButton(page);
  await expect(label(page)).toContainText("v1.0.0");
  await page.reload();
  await expect(label(page)).toContainText("v1.0.0");
  await practise(page);

  // With a connection, a tap has the files saved again for the next time.
  site.online = true;
  await page.goto("/#/");
  await page.reload();
  await updateButton(page).click();
  await expectNoButton(page);
  await expect(label(page)).toContainText("v1.0.0");
  await page.reload();
  await updateButton(page).click();
  await expect(label(page)).toContainText("v2.0.0");
});

const CHECK = "if (Date.now() > until)";
const SLOW = "await new Promise((resolve) => setTimeout(resolve, 6200));";

test("an update that decides too late doesn't take over", async ({
  page,
  site,
}) => {
  // Keep this delay real: the worker has its own clock and deadline.
  await openWithUpdate(page, site, [[CHECK, `${SLOW} ${CHECK}`]]);
  await updateButton(page).click();
  await expectNoButton(page, 10000);
  await page.waitForTimeout(3000);
  await expect(label(page)).toContainText("v1.0.0");
  expect(await stores(page)).toHaveLength(2);
  await practise(page);
});

for (const [direction, works] of [
  ["Forward", true],
  ["Forward", false],
  ["Back", true],
  ["Back", false],
] as const) {
  test(`the browser's ${direction} button waits for an update that ${works ? "works" : "fails"}`, async ({
    page,
    site,
  }) => {
    const wait = "await new Promise((resolve) => setTimeout(resolve, 3000));";
    await openWithUpdate(page, site, [
      works ? [CHECK, `${wait} ${CHECK}`] : ['"take over"', '"unknown"'],
    ]);
    await page.getByRole("link", { name: /^Intervals/ }).click();
    if (direction === "Forward") await page.goBack();
    else await page.getByRole("link", { name: "All exercises" }).click();
    if (direction === "Back") site.goOffline();
    await updateButton(page).click();
    if (direction === "Forward") await page.goForward();
    else await page.goBack();

    // An exercise started now would be interrupted by the update.
    await page.waitForTimeout(1000);
    await expect(page).toHaveURL("/intervals");
    await expect(page.getByText("Updating…")).toBeVisible();
    await expect(page.locator(".exercise").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Play" })).toHaveCount(0);

    // Then it goes where the learner wanted.
    await expect(page.getByRole("button", { name: "Play" })).toBeVisible({
      timeout: 10000,
    });
    await expect(label(page)).toContainText(works ? "v2.0.0" : "v1.0.0");
    await practise(page);
  });
}

for (const direction of ["Forward", "Back"] as const) {
  test(`${direction} interrupts the reload after the new worker takes over`, async ({
    page,
    site,
  }) => {
    // Hold the home page long enough to navigate during its reload.
    const answer = "async function answer(event, url) {";
    await openWithUpdate(page, site, [
      [
        answer,
        `${answer}
         if (event.request.mode === "navigate" && new URL(event.request.url).pathname === "/")
           await new Promise((resolve) => setTimeout(resolve, 2000));`,
      ],
    ]);
    await page.getByRole("link", { name: /^Intervals/ }).click();
    if (direction === "Forward") await page.goBack();
    else await page.getByRole("link", { name: "All exercises" }).click();
    site.goOffline();

    const reload = page.waitForRequest((request) =>
      request.isNavigationRequest(),
    );
    await updateButton(page).click();
    const request = await reload;
    await navigateDuringUpdate(page, direction);
    await expect
      .poll(() => request.failure()?.errorText)
      .toBe("net::ERR_ABORTED");
    await expect(label(page)).toContainText("v2.0.0");
    await practise(page);
  });
}

for (const works of [true, false]) {
  test(`Back to a separately loaded exercise waits for an update that ${works ? "works" : "fails"}`, async ({
    page,
    site,
  }) => {
    await page.goto("/intervals");
    await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
    const wait = "await new Promise((resolve) => setTimeout(resolve, 3000));";
    await openWithUpdate(page, site, [
      works ? [CHECK, `${wait} ${CHECK}`] : ['"take over"', '"unknown"'],
    ]);
    site.goOffline();
    await updateButton(page).click();
    await page.goBack();
    await expect(page).toHaveURL("/intervals");
    await expect(page.getByRole("status")).toHaveText("Updating Great Ear");
    await expect(page.getByRole("button", { name: "Play" })).toHaveCount(0);
    await expect(label(page)).toContainText(works ? "v2.0.0" : "v1.0.0", {
      timeout: 10000,
    });
    await practise(page);
  });
}

test("an update that takes over late still loads the page again", async ({
  page,
  site,
}) => {
  await openWithUpdate(page, site, [
    ["void self.skipWaiting()", `${SLOW} void self.skipWaiting()`],
  ]);
  await updateButton(page).click();
  await expectNoButton(page, 10000);
  await page.getByRole("link", { name: /^Intervals/ }).click();
  await expect(label(page)).toContainText("v2.0.0");
  await practise(page);
});

test("a copy that opens during the update keeps its files until it's closed", async ({
  page,
  site,
}) => {
  // As if it had opened just after the copies were counted.
  await openWithUpdate(page, site, [
    ["(await openPages()).length !== 1", "false"],
  ]);
  await page.addInitScript(() => {
    navigator.locks.query = () =>
      Promise.resolve({
        held: [{ name: "great-ear-offline", mode: "shared" }],
        pending: [],
      });
  });
  await page.reload();
  const other = await page.context().newPage();
  await other.goto("/#/intervals");
  await expect(label(other)).toContainText("v1.0.0");
  const script = await other.evaluate(
    () => document.querySelector<HTMLScriptElement>("script[src]")?.src ?? "",
  );
  site.goOffline();
  await updateButton(page).click();
  await expect(label(page)).toContainText("v2.0.0");
  // Its script, without which it would be blank, and its sounds. Not from the
  // browser's own cache, which may not have them.
  expect(
    await other.evaluate(
      (url) =>
        fetch(url, { cache: "no-store" }).then(
          (response) => response.status,
          () => "failed",
        ),
      script,
    ),
  ).toBe(200);
  await practise(other);
  expect(await stores(page)).toHaveLength(2);

  await other.close();
  await page.reload();
  await expect.poll(() => stores(page)).toHaveLength(1);
  await practise(page);
});

test("the start page says nothing while it isn't ready", async ({
  page,
  site,
}) => {
  site.broken.set("/icon-512.png", "missing");
  await page.goto("/");
  await expect.poll(() => site.requests).toContain("/icon-512.png");
  await expect.poll(() => workers(page)).toBe(0);
  await page.waitForTimeout(1000);
  await expect(
    page.getByText(/use offline|Update (available|now)/),
  ).toHaveCount(0);
});

test("opens and plays offline from scratch", async ({ page, site }) => {
  await openUntilReady(page);
  await expect(page.getByText(/the app also saves itself/)).toBeVisible();
  await page.close();
  site.goOffline();

  const later = await page.context().newPage();
  await later.goto("/#/about");
  await expectReady(later);
  await expect(label(later)).toContainText("v1.0.0");
  await practise(later);
  const saved = await stats(later);
  await later.close();

  // The stats are kept as usual, and a link with a query opens the app too.
  const again = await page.context().newPage();
  await again.goto("/?source=test#/intervals");
  await expect(again.getByRole("button", { name: "Play" })).toBeVisible();
  expect(saved).not.toBeNull();
  expect(await stats(again)).toContain('"tally"');
});

for (const [what, fault] of [
  ["that drops out", "dropped"],
  ["that's missing a file", "missing"],
  ["with a file of another version", "changed"],
] as const) {
  test(`isn't ready after a download ${what}, and tries again`, async ({
    page,
    site,
  }) => {
    site.broken.set("/icon-512.png", fault);
    await page.goto("/#/about");
    await expect.poll(() => site.requests).toContain("/sw.js");
    await expect.poll(() => workers(page)).toBe(0);
    await expectNotReady(page);
    // Nothing half saved is left behind, and the app works online.
    expect(await stores(page)).toEqual([]);
    await practise(page);

    site.broken.clear();
    await page.goto("/#/about");
    await page.reload();
    await expectReady(page);
  });
}

test("tries a failed download again when you come back to the app", async ({
  page,
  site,
}) => {
  site.broken.set("/icon-512.png", "dropped");
  await page.goto("/#/about");
  await expect.poll(() => site.requests).toContain("/sw.js");
  await expect.poll(() => workers(page)).toBe(0);
  await expectNotReady(page);

  // As after switching to another app and back, within the hour.
  site.broken.clear();
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expectReady(page);
});

test("works online where the browser won't store anything", async ({
  page,
  baseURL,
  site,
}) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Storage.overrideQuotaForOrigin", {
    origin: baseURL ?? "",
    quotaSize: 1,
  });
  await page.goto("/#/about");
  await expect.poll(() => site.requests).toContain("/sw.js");
  await expectNotReady(page);
  await practise(page);
});

test("repairs itself online when a saved sound is gone", async ({
  page,
  site,
}) => {
  await openUntilReady(page);
  await page.evaluate(async () => {
    for (const name of await caches.keys()) {
      const store = await caches.open(name);
      const sound = (await store.keys()).find((r) => r.url.endsWith(".mp3"));
      if (sound) await store.delete(sound);
    }
  });
  // Offline it can't be repaired, so it mustn't claim to be ready.
  site.goOffline();
  await page.reload();
  await expectNotReady(page);

  // Says so as soon as it's true, however long the download takes.
  site.online = true;
  site.broken.set("/icon-512.png", "slow");
  await page.reload();
  await expectReady(page);
  site.goOffline();
  await page.reload();
  await expectReady(page);
  await practise(page);
});

test("repairs itself when the connection returns, without reloading", async ({
  page,
  site,
}) => {
  await openUntilReady(page);
  await page.evaluate(async () => {
    for (const name of await caches.keys()) {
      const store = await caches.open(name);
      const sound = (await store.keys()).find((r) => r.url.endsWith(".mp3"));
      if (sound) await store.delete(sound);
    }
  });
  site.goOffline();
  await page.reload();
  await expectNotReady(page);

  site.online = true;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expectReady(page);
});

test("opens online and repairs itself when everything saved is gone", async ({
  page,
  site,
}) => {
  await openUntilReady(page);
  await page.evaluate(async () => {
    for (const name of await caches.keys()) await caches.delete(name);
  });
  await page.reload();
  await expectReady(page);
  site.goOffline();
  await page.reload();
  await practise(page);
});

test("shows the newer site, not a blank page, if files are gone after a release", async ({
  page,
  site,
}) => {
  await openUntilReady(page);
  // Only the page is left, and its script is no longer on the site.
  await page.evaluate(async () => {
    for (const name of await caches.keys()) {
      const store = await caches.open(name);
      for (const request of await store.keys()) {
        if (request.url.includes("/assets/")) await store.delete(request);
      }
    }
  });
  site.build = "v2";
  await page.reload();
  await expect(label(page)).toContainText("v2.0.0");
  await practise(page);
});

test("an update waits until every copy is closed", async ({ page, site }) => {
  await openUntilReady(page);
  const other = await page.context().newPage();
  await other.goto("/#/intervals");
  await other.getByRole("button", { name: "Play" }).click();

  site.build = "v2";
  await page.reload();
  // The page still runs v1, with its own files, and says what to do.
  await expect(page.getByText("An update is ready.")).toBeVisible();
  await expect(label(page)).toContainText("v1.0.0");
  expect(await stores(page)).toHaveLength(2);
  // Neither copy is interrupted, even without a connection.
  site.goOffline();
  await practise(other);
  await page.reload();
  await expect(label(page)).toContainText("v1.0.0");

  // Closing one copy isn't enough; closing both is.
  await page.close();
  await other.reload();
  await expect(label(other)).toContainText("v1.0.0");
  await other.close();
  const later = await page.context().newPage();
  await expect(async () => {
    await later.goto("about:blank");
    await later.goto("/#/about");
    await expect(label(later)).toContainText("v2.0.0", { timeout: 1000 });
  }).toPass();
  await expectReady(later);
  await expect.poll(() => stores(later)).toHaveLength(1);
  await practise(later);
});

test("keeps the version it has when an update's download fails", async ({
  page,
  site,
}) => {
  await openUntilReady(page);
  site.build = "v2";
  site.broken.set("/assets/index-version2.js", "changed");
  const [store] = await stores(page);
  await page.reload();
  await expect.poll(() => site.requests).toContain("/assets/index-version2.js");
  await expect.poll(() => stores(page)).toEqual([store]);
  site.goOffline();
  await page.reload();
  await expectReady(page);
  await expect(label(page)).toContainText("v1.0.0");
  await practise(page);
});

test("doesn't mix two builds of the same version", async ({ page, site }) => {
  await openUntilReady(page);
  const [store] = await stores(page);
  site.build = "v1-rebuilt";
  await page.reload();
  await expect(page.getByText("An update is ready.")).toBeVisible();
  const both = await stores(page);
  expect(both).toHaveLength(2);
  expect(both).toContain(store);
});

test("going back to an earlier version works like an update", async ({
  page,
  site,
}) => {
  site.build = "v2";
  await openUntilReady(page);
  site.build = "v1";
  await page.reload();
  await expect(page.getByText("An update is ready.")).toBeVisible();
  await page.close();
  const later = await page.context().newPage();
  await expect(async () => {
    await later.goto("about:blank");
    await later.goto("/#/about");
    await expect(label(later)).toContainText("v1.0.0", { timeout: 1000 });
  }).toPass();
  await expectReady(later);
});

test("an update taken back before it was used leaves the app ready", async ({
  page,
  site,
}) => {
  await openUntilReady(page);
  site.build = "v2";
  await page.reload();
  await expect(page.getByText("An update is ready.")).toBeVisible();
  // Back to the build in use, with a download that fails halfway.
  site.build = "v1";
  site.broken.set("/icon-512.png", "dropped");
  const asked = site.requests.length;
  await page.reload();
  await expect
    .poll(() => site.requests.slice(asked))
    .toContain("/icon-192.png");
  site.goOffline();
  await page.reload();
  await expectReady(page);
  await practise(page);
});

test("a missing sw.js doesn't remove the worker, so going back needs the switch", async ({
  page,
  site,
}) => {
  await openUntilReady(page);
  site.build = "v2";
  site.broken.set("/sw.js", "missing");
  await page.reload();
  await expect.poll(() => site.requests.at(-1)).toBe("/sw.js");
  await page.reload();
  // Stuck on the saved version: what the removal worker is for.
  await expect(label(page)).toContainText("v1.0.0");
  expect(await workers(page)).toBe(1);
});

test("with offline use switched off, devices are cleaned up and keep their stats", async ({
  page,
  site,
}) => {
  await openUntilReady(page);
  await practise(page);
  await page.evaluate(() => caches.open("something-else"));

  site.build = "off";
  await page.reload();
  await expect.poll(() => workers(page)).toBe(0);
  // It no longer promises to open offline, and no update is waiting.
  await page.getByRole("link", { name: "About", exact: true }).click();
  await expect(
    page.getByText("Offline use has been switched off for now."),
  ).toBeVisible();
  await expect(page.getByText("Ready to use offline.")).toHaveCount(0);
  await expect(page.getByText("An update is ready.")).toHaveCount(0);
  // This page keeps its own version and files: nothing changes under it.
  await expect(label(page)).toContainText("v1.0.0");
  expect(await stores(page)).toHaveLength(1);
  const saved = await stats(page);
  expect(saved).toContain('"tally"');

  // From the next opening on, it's the site's own version.
  await page.reload();
  await expect(label(page)).toContainText("v4.0.0");
  expect(await workers(page)).toBe(0);
  // Nothing that isn't the offline copy's is deleted.
  await expect
    .poll(() => page.evaluate(() => caches.keys()))
    .toEqual(["something-else"]);
  expect(await stats(page)).toBe(saved);
  await practise(page);
});

test("the cleanup leaves another open copy its sounds, even offline", async ({
  page,
  site,
}) => {
  // Open, but nothing played yet, so no sound has been loaded.
  await openUntilReady(page);
  const other = await page.context().newPage();
  await openUntilReady(other);
  site.build = "off";
  await other.reload();
  await expect.poll(() => workers(other)).toBe(0);
  await other.reload();
  await expect(label(other)).toContainText("v4.0.0");
  // Give a cleanup that doesn't wait the time to delete the files.
  await other.waitForTimeout(1000);
  site.goOffline();
  await practise(page);

  // Once it's closed, the next opening deletes them.
  site.online = true;
  await page.close();
  await other.reload();
  await expect.poll(() => stores(other)).toEqual([]);
});

test("files left for another open copy are deleted at the next opening", async ({
  page,
  site,
}) => {
  await openUntilReady(page);
  const other = await page.context().newPage();
  await openUntilReady(other);
  site.build = "off";
  await other.reload();
  await expect.poll(() => workers(other)).toBe(0);
  await other.reload();
  await expect(label(other)).toContainText("v4.0.0");
  // The copy that left the files alone is closed before the old one.
  await other.close();
  expect(await stores(page)).toHaveLength(1);
  await page.close();

  const later = await page.context().newPage();
  await later.goto("/#/about");
  await expect(label(later)).toContainText("v4.0.0");
  await expect.poll(() => stores(later)).toEqual([]);
});

test("an open About page says so when offline use is switched off", async ({
  page,
  site,
}) => {
  await openUntilReady(page);
  site.build = "off";
  // The hourly look for a new version, with nothing else happening.
  await page.evaluate(() => {
    const later = Date.now() + 2 * 60 * 60 * 1000;
    Date.now = () => later;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(
    page.getByText("Offline use has been switched off for now."),
  ).toBeVisible();
  await expect(page.getByText("An update is ready.")).toHaveCount(0);
});

test("switched off and on again, the new version's files are safe", async ({
  page,
  site,
}) => {
  // One copy stays open all along.
  await openUntilReady(page);
  const off = await page.context().newPage();
  await openUntilReady(off);
  site.build = "off";
  await off.reload();
  await expect.poll(() => workers(off)).toBe(0);
  await off.reload();
  await expect(label(off)).toContainText("v4.0.0");

  site.build = "v2";
  const later = await page.context().newPage();
  await later.goto("/#/about");
  await expect(label(later)).toContainText("v2.0.0");
  // Its files are saved next to the first copy's, like an update's.
  await expect.poll(() => stores(later)).toHaveLength(2);

  // The first copy was what kept the cleanup from running. Once it's closed,
  // the new version takes over, with all its files.
  await page.close();
  await expectReady(later);
  await later.waitForTimeout(1000);
  expect(await stores(later)).toHaveLength(1);
  site.goOffline();
  await later.reload();
  await expectReady(later);
  await practise(later);
});

test("a slow page from when it was off doesn't remove the new version", async ({
  page,
  site,
}) => {
  // The switched-off app is opened, but its script takes its time.
  site.build = "off";
  let letGo = () => {};
  const held = new Promise<void>((resolve) => (letGo = resolve));
  await page.route("**/assets/index-*.js", async (route) => {
    const response = await route.fetch();
    await held;
    await route.fulfill({ response });
  });
  await page.goto("/#/about", { waitUntil: "commit" });
  await expect
    .poll(() => site.requests.some((path) => /index-.*\.js$/.test(path)))
    .toBe(true);

  // Meanwhile, offline use is switched on, and another copy gets it.
  site.build = "v2";
  const later = await page.context().newPage();
  await openUntilReady(later);

  letGo();
  await expect(page.getByRole("heading", { name: "Great Ear" })).toBeVisible();
  await page.waitForTimeout(1000);
  expect(await workers(later)).toBe(1);
  expect(await stores(later)).toHaveLength(1);
  // Opened afresh, without a connection.
  await page.close();
  await later.close();
  site.goOffline();
  const fresh = await page.context().newPage();
  await fresh.goto("/#/about");
  await expectReady(fresh);
  await expect(label(fresh)).toContainText("v2.0.0");
  await practise(fresh);
});

test("doesn't repair the old version once an update is ready", async ({
  page,
  site,
}) => {
  await openUntilReady(page);
  const [old = ""] = await stores(page);
  site.build = "v2";
  await page.reload();
  await expect(page.getByText("An update is ready.")).toBeVisible();
  expect(await stores(page)).toContain(old);
  const deleted = await page.evaluate(async (name) => {
    const store = await caches.open(name);
    const sound = (await store.keys()).find((r) => r.url.endsWith(".mp3"));
    return sound ? store.delete(sound) : "no sound found";
  }, old);
  expect(deleted).toBe(true);

  const asked = site.requests.length;
  await page.reload();
  // Not ready, but there's something to do about it.
  await expect(page.getByText("Not ready to use offline yet.")).toBeVisible();
  await expect(page.getByText("An update is ready.")).toBeVisible();
  await page.evaluate(() => {
    window.dispatchEvent(new Event("online"));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(1000);
  // The old version's files are no longer on the site: no use asking. A
  // repair stops at the first failure, so look for one of the first files in
  // the list, which the page itself doesn't load.
  expect(site.requests.slice(asked)).not.toContain("/LICENSE.txt");
});

test("an open page doesn't bring a removed worker back", async ({
  page,
  site,
}) => {
  await openUntilReady(page);
  site.build = "off";
  await page.reload();
  await expect.poll(() => workers(page)).toBe(0);

  // Two hours later, coming back to the app has it look for a new version.
  await page.evaluate(() => {
    const later = Date.now() + 2 * 60 * 60 * 1000;
    Date.now = () => later;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(1000);
  expect(await workers(page)).toBe(0);
  await page.reload();
  await expect(label(page)).toContainText("v4.0.0");
});

test("the cleanup survives reloading in the middle of it", async ({
  page,
  site,
}) => {
  await openUntilReady(page);
  site.build = "off";
  // Every load shows the app, whichever version it is, never a blank page.
  for (const pause of [0, 20, 50, 100, 200]) {
    await page.reload();
    await expect(label(page)).toContainText(/v[14]\.0\.0/);
    await page.waitForTimeout(pause);
  }
  await expect.poll(() => workers(page)).toBe(0);
  await page.reload();
  await expect(label(page)).toContainText("v4.0.0");
  await expect.poll(() => stores(page)).toEqual([]);
});

test("works without browser locks, and then leaves the files behind", async ({
  page,
  site,
}) => {
  // As in older browsers.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "locks", { value: undefined });
  });
  await openUntilReady(page);
  site.goOffline();
  await page.reload();
  await expectReady(page);
  await practise(page);

  site.online = true;
  site.build = "off";
  await page.reload();
  await expect.poll(() => workers(page)).toBe(0);
  await page.reload();
  await expect(label(page)).toContainText("v4.0.0");
  await practise(page);
  // It can't tell whether another copy uses them, so it doesn't delete them.
  expect(await stores(page)).toHaveLength(1);
});

test("a first visit with offline use switched off saves nothing", async ({
  page,
  site,
}) => {
  site.build = "off";
  await page.goto("/#/about");
  await expect(label(page)).toContainText("v4.0.0");
  await practise(page);
  expect(await workers(page)).toBe(0);
  expect(await stores(page)).toEqual([]);
  expect(site.requests).not.toContain("/sw.js");
  await page.goto("/#/about");
  await expect(page.getByRole("heading", { name: "Privacy" })).toBeVisible();
  await expect(page.getByText(/the app also saves itself/)).toHaveCount(0);
});

test("staging stays staging offline", async ({ page, site }) => {
  site.build = "staging";
  await openUntilReady(page);
  site.goOffline();
  await page.reload();
  await expect(page).toHaveTitle("Staging · About · Great Ear");
  await expect(label(page)).toContainText("Staging · built");
  await expect(label(page)).toContainText("3333333");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    "/manifest-staging.json",
  );
  expect(
    await page.evaluate(
      async () => (await (await fetch("/manifest-staging.json")).json()).name,
    ),
  ).toBe("Great Ear (staging)");
});

for (const tap of [true, false]) {
  test(`reopens offline after a waiting update loses its page (tap Update = ${tap})`, async ({
    page,
    site,
  }) => {
    await openWithUpdate(page, site);
    await loseItsPage(page);
    site.goOffline();
    if (tap) {
      await updateButton(page).click();
      await expectNoButton(page);
    }
    await expect(label(page)).toContainText("v1.0.0");
    const context = page.context();
    await page.close();
    // Give the waiting worker time to activate with no open clients.
    await new Promise((resolve) => setTimeout(resolve, 1600));
    const fresh = await context.newPage();
    await fresh.goto("/");
    await expect(label(fresh)).toContainText("v1.0.0");
    await practise(fresh);
    // Opened again, it's still the whole older version.
    await fresh.goto("/#/");
    await fresh.reload();
    await expect(label(fresh)).toContainText("v1.0.0");

    // Back online the new version is saved again, and then replaces it.
    site.online = true;
    await fresh.reload();
    await expect(label(fresh)).toContainText("v2.0.0");
    await expect(
      fresh.getByRole("link", { name: "Ready to use offline" }),
    ).toBeVisible({ timeout: 15000 });
    await fresh.reload();
    await expect.poll(() => stores(fresh)).toHaveLength(1);
    site.goOffline();
    await fresh.reload();
    await expect(label(fresh)).toContainText("v2.0.0");
    await practise(fresh);
  });
}

test("a failed registration lookup during Update leaves the app usable", async ({
  page,
  site,
}) => {
  await openWithUpdate(page, site);
  await expect(updateButton(page)).toBeVisible();
  await page.evaluate(() => {
    const workers = navigator.serviceWorker;
    const original = workers.getRegistration.bind(workers);
    workers.getRegistration = () => {
      workers.getRegistration = original;
      return Promise.reject(new Error("simulated failure"));
    };
  });
  await updateButton(page).click();
  await expect(page.locator("footer")).not.toHaveAttribute("inert", "", {
    timeout: 6500,
  });
  await practise(page);
});

test("an update held up until the learner practises doesn't interrupt", async ({
  page,
  site,
}) => {
  await page.clock.install();
  await openWithUpdate(page, site);
  await expect(updateButton(page)).toBeVisible();
  // The browser takes very long to find the waiting version.
  await page.evaluate(() => {
    const workers = navigator.serviceWorker;
    const original = workers.getRegistration.bind(workers);
    workers.getRegistration = async () => {
      workers.getRegistration = original;
      await new Promise<void>((resolve) => {
        window.addEventListener("found", () => resolve(), { once: true });
      });
      return original();
    };
  });
  await updateButton(page).click();
  const app = page.locator("footer");
  await expect(app).toHaveJSProperty("inert", true);
  // Let the page's 20-second timeout expire while the lookup is still held.
  await page.clock.fastForward(20000);
  await expect(app).toHaveJSProperty("inert", false);
  await practise(page);
  await page.evaluate(() => window.dispatchEvent(new Event("found")));
  await page.waitForTimeout(2000);
  await expect(page.getByText(/^(Correct|Not quite):/)).toBeVisible();
  await expect(label(page)).toContainText("v1.0.0");
});

test("the older version stays whole when the connection comes and goes", async ({
  page,
  site,
}) => {
  await openWithUpdate(page, site);
  await loseItsPage(page);
  site.goOffline();
  const context = page.context();
  await page.close();
  await new Promise((resolve) => setTimeout(resolve, 1600));
  const later = await context.newPage();
  // The page can't be downloaded, but everything else can.
  site.broken.set("/", "dropped");
  site.online = true;
  await later.goto("/");
  await expect(later.locator('script[type="module"][src]')).not.toHaveAttribute(
    "src",
    /version2/,
  );
  await expect(label(later)).toContainText("v1.0.0");
  // Also for what's read later, after the new version may be saved again.
  site.broken.clear();
  await later.evaluate(() =>
    navigator.serviceWorker.controller?.postMessage({ type: "repair" }),
  );
  await later.waitForTimeout(1500);
  expect(
    await later.evaluate(async () =>
      (await fetch("/release.json", { cache: "no-store" })).text(),
    ),
  ).toContain("v1.0.0");
  await practise(later);
});

test("the new version stays whole when the connection comes and goes", async ({
  page,
  site,
}) => {
  await openWithUpdate(page, site);
  await loseItsPage(page);
  const context = page.context();
  await page.close();
  await new Promise((resolve) => setTimeout(resolve, 1600));
  const later = await context.newPage();
  // Its page can be downloaded, but not what names the version.
  site.broken.set("/version.json", "dropped");
  site.broken.set("/release.json", "dropped");
  await later.goto("/");
  await expect(later.locator('script[type="module"][src]')).toHaveAttribute(
    "src",
    /version2/,
  );
  await expect(label(later)).toContainText("v2.0.0");
  await practise(later);
});
