import {
  expect,
  expectNotReady,
  expectReady,
  label,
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
  await expect(page.getByRole("heading", { name: "Exercises" })).toBeVisible();
  await expect(note).toHaveCount(0);
});

// Larger text, as some people set in their browser, takes more lines.
for (const { width, text } of [
  { width: 320, text: 16 },
  { width: 390, text: 16 },
  { width: 360, text: 24 },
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
    site.broken.set("/icon-512.png", "slow");
    await page.goto("/");
    await expect(label(page)).toContainText("v1.0.0");
    await expect(note).toHaveCount(0);
    const before = await places();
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
  });
}

test("the start page says nothing while it isn't ready", async ({
  page,
  site,
}) => {
  site.broken.set("/icon-512.png", "missing");
  await page.goto("/");
  await expect.poll(() => site.requests).toContain("/icon-512.png");
  await expect.poll(() => workers(page)).toBe(0);
  await page.waitForTimeout(1000);
  await expect(page.getByText(/use offline|Update available/)).toHaveCount(0);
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
