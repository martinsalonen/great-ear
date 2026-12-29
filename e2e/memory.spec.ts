import type { Page } from "@playwright/test";
import { expect, test } from "./clock";
import {
  openCourse,
  openStats,
  closePanel,
  openSettings,
  applySettings,
} from "./interval-panels";
import { nowPlaying, stepLine } from "./find";

const path = "/musical-memory";
const key = "great-ear:musical-memory";
const answers = (page: Page) =>
  page.getByRole("group", { name: "Answers" }).getByRole("button");
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const pitches = (page: Page) =>
  page.getByRole("group", { name: "Play notes" }).getByRole("button");
const next = (page: Page) =>
  page.getByRole("button", { name: /^(Next pair|Start practice)$/ });
const staff = (page: Page) =>
  page.getByRole("img", { name: /First tune,.*Second tune,/ });
async function checkTotals(page: Page, expected: string) {
  const panel = await openStats(page);
  await expect(panel.getByTestId("totals")).toContainText(expected);
  await closePanel(page);
}
const ready = (page: Page) =>
  expect(answers(page).first()).toBeEnabled({ timeout: 12000 });
const saved = (page: Page) =>
  page.evaluate((key) => localStorage.getItem(key), key);

test.beforeEach(async ({ page }) => {
  // The generated questions change slot 1 from do to re.
  await page.addInitScript(() => {
    Math.random = () => 0.001;
  });
});

async function openAt(page: Page, drill: number, points = 0) {
  await page.goto("/");
  await page.evaluate(
    ({ key, drill, points }) => {
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 1,
          progress: { drill, points, example: false, answered: 7, correct: 7 },
        }),
      );
      localStorage.setItem(
        "great-ear:melodies",
        '{"version":1,"progress":{"step":4}}',
      );
    },
    { key, drill, points },
  );
  await page.goto(path);
}

test("holding Enter on a position stops at feedback until a new press", async ({
  page,
}) => {
  await page.goto(path);
  await button(page, "Play").click();
  await ready(page);
  await answers(page).first().focus();
  await page.keyboard.press("Tab");
  await expect(answers(page).nth(1)).toBeFocused();
  await page.keyboard.down("Enter");
  await expect(button(page, "Start practice")).toBeFocused();
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(button(page, "Start practice")).toBeFocused();
  await expect(staff(page)).toBeVisible();
  await page.keyboard.press("Enter");
  await ready(page);
});

test("unscored example hides pitches, lights the same positions and compares the change", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: /^Musical memory/ }).click();
  await expect(page.getByText("Example · Unscored")).toBeVisible();
  await expect(answers(page)).toHaveText(["1", "2", "3", "4"]);
  await expect(answers(page).nth(2)).toHaveAccessibleName("Note 3");
  await expect(button(page, "Compare")).toHaveCount(0);
  await page.evaluate(() => {
    const source = AudioBufferSourceNode.prototype;
    const start = source.start;
    source.start = function (...args) {
      // The piano samples are three seconds long. Exclude the short
      // buffers used by Web Audio feature checks on the first load.
      if (this.buffer && Math.abs(this.buffer.duration - 3) < 0.1) {
        document.body.dataset.starts = String(
          Number(document.body.dataset.starts ?? 0) + 1,
        );
      }
      start.apply(this, args);
    };
  });
  const starts = () => page.locator("body").getAttribute("data-starts");
  await page.keyboard.press("a");
  for (const label of ["First tune", "Second tune"]) {
    await expect(nowPlaying(page)).toHaveText(label);
    await expect(
      page.locator('[role="status"], [aria-live]').filter({ hasText: label }),
    ).toHaveCount(0);
    await expect(answers(page).first()).toHaveClass(/sounding/);
    await page.keyboard.press("3");
    await expect(answers(page).nth(2)).toBeDisabled();
    await expect(page.getByRole("img", { name: /tune,/ })).toHaveCount(0);
  }
  await ready(page);
  await expect(nowPlaying(page).getByRole("status")).toHaveText(
    "Choose a position",
  );
  expect(await starts()).toBe("8");
  await page.keyboard.press("Digit2");
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "You chose 2. Note 3 was higher the second time." }),
  ).toBeVisible();
  await expect(pitches(page).nth(1)).toHaveAccessibleName(
    /^Note 2, your choice, incorrect/,
  );
  await expect(pitches(page).nth(2)).toHaveAccessibleName(
    "Note 3, correct. Play 3 mi, first tune",
  );
  await expect(pitches(page).nth(3)).toHaveAccessibleName(
    "Note 3, correct. Play 5 so, second tune",
  );
  await expect(page.locator(".memory-slot b")).toHaveText(["×"]);
  await expect(staff(page)).toHaveAccessibleName(
    /First tune, 1 do, 2 re, 3 mi, 2 re. Second tune, 1 do, 2 re, 5 so, 2 re/,
  );
  await expect(staff(page).locator("[data-slot]")).toHaveCount(4);
  await checkTotals(page, "0 of 0");
  await page.keyboard.press("c");
  await expect(nowPlaying(page)).toHaveText("First tune");
  expect(await starts()).toBe("14");
  await expect(pitches(page).nth(1)).toHaveClass(/sounding/);
  await button(page, "Replay").click();
  await expect(pitches(page).first()).toHaveClass(/sounding/);
  expect(await starts()).toBe("22");
  for (const [i, count] of [
    [2, "23"],
    [3, "24"],
  ] as const) {
    await pitches(page).nth(i).click();
    await expect(pitches(page).nth(i)).toHaveClass(/sounding/);
    expect(await starts()).toBe(count);
  }
  await checkTotals(page, "0 of 0");
  await pitches(page).first().click();
  await expect(nowPlaying(page)).toHaveText("Both tunes");
  await next(page).click();
  await expect(stepLine(page)).toContainText("Practice · 0/8 points");
  await expect(staff(page)).toHaveCount(0);
  await ready(page);
  await page.keyboard.press("Numpad1");
  await checkTotals(page, "1 of 1");
  await page.reload();
  await expect(stepLine(page)).toContainText("Practice · 1/8 points");
  await expect(answers(page).first()).toBeDisabled();
});

test("Practice allows replays, scores once and restores the independent result", async ({
  page,
}) => {
  await openAt(page, 0, 5);
  await button(page, "Play").click();
  await ready(page);
  await button(page, "Replay").click();
  await expect(answers(page).first()).toBeDisabled();
  await ready(page);
  await expect(button(page, "Replay")).toBeEnabled();
  await page.locator(".tune-progress").focus();
  await page.keyboard.press("Tab");
  await expect(answers(page).first()).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(stepLine(page)).toContainText("2/8 points");
  await expect(next(page)).toBeFocused();
  await page.keyboard.press("1");
  await checkTotals(page, "7 of 8");
  await pitches(page).last().focus();
  await page.keyboard.press("Tab");
  await expect(button(page, "Compare")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(nowPlaying(page)).toHaveText("First tune");
  await expect(staff(page)).toHaveCount(1);
  await page.reload();
  await expect(stepLine(page)).toContainText("Practice · 2/8 points");
  await checkTotals(page, "7 of 8");
  await openStats(page);
  await button(page, "Reset stats").click();
  await button(page, "Reset").click();
  await expect(page.getByTestId("totals")).toContainText("0 of 0");
  await closePanel(page);
  await expect(stepLine(page)).toContainText("2/8 points");
  expect(
    await page.evaluate(() => localStorage.getItem("great-ear:melodies")),
  ).toBe('{"version":1,"progress":{"step":4}}');
});

test("the play shortcut works as soon as the exercise appears", async ({
  page,
}) => {
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.querySelector(".memory-page")) return;
      observer.disconnect();
      document.dispatchEvent(
        new KeyboardEvent("keydown", {
          code: "KeyA",
          key: "a",
          bubbles: true,
          cancelable: true,
        }),
      );
    }).observe(document, { subtree: true, childList: true });
  });
  await page.goto(path);
  await expect(nowPlaying(page)).toHaveText("First tune");
});

// All note envelopes are scheduled up front. A stop adds a new ramp to
// zero on the sampler itself, cutting short the last note's natural decay.
async function observeRamps(page: Page) {
  await page.evaluate(() => {
    const ramp = AudioParam.prototype.linearRampToValueAtTime;
    let count = 0;
    AudioParam.prototype.linearRampToValueAtTime = function (value, time) {
      if (value === 0) document.body.dataset.ramps = String(++count);
      return ramp.call(this, value, time);
    };
  });
  return () => page.locator("body").getAttribute("data-ramps");
}

for (const action of ["Compare", "Replay"]) {
  test(`Play and ${action} release naturally, then Space advances after a click`, async ({
    page,
  }) => {
    await openAt(page, 0);
    const ramps = await observeRamps(page);
    await button(page, "Play").click();
    await expect(nowPlaying(page)).toHaveText("First tune");
    const playRamps = await ramps();
    await ready(page);
    expect(await ramps()).toBe(playRamps);
    await answers(page).first().click();
    await button(page, action).click();
    await expect(nowPlaying(page)).toHaveText("First tune");
    const reviewRamps = await ramps();
    await expect(nowPlaying(page)).toHaveText("", { timeout: 10000 });
    expect(await ramps()).toBe(reviewRamps);
    await expect(button(page, action)).toBeFocused();
    await page.keyboard.press("Space");
    await expect(staff(page)).toHaveCount(0);
    await expect(nowPlaying(page)).toHaveText("First tune");
  });
}

test("hiding the page fades the piano and preserves the One listen hearing", async ({
  page,
}) => {
  await openAt(page, 1, 4);
  const initial = await saved(page);
  const ramps = await observeRamps(page);
  await button(page, "Play").click();
  await expect(nowPlaying(page)).toHaveText("First tune");
  const before = Number(await ramps());
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.getByRole("alert")).toContainText("interrupted");
  expect(Number(await ramps())).toBe(before + 1);
  await expect(answers(page).first()).toBeDisabled();
  expect(await saved(page)).toBe(initial);
  await button(page, "Play").click();
  await ready(page);
  await expect(button(page, "Replay")).toBeDisabled();
});

test("the backup timer waits for a slow but advancing audio clock", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const proto = BaseAudioContext.prototype;
    const time = Object.getOwnPropertyDescriptor(proto, "currentTime")!.get!;
    Object.defineProperty(proto, "currentTime", {
      get() {
        return time.call(this) * 0.8;
      },
    });
  });
  await openAt(page, 1);
  await button(page, "Play").click();
  await expect(nowPlaying(page)).toHaveText("Second tune", { timeout: 9000 });
  await ready(page);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(button(page, "Replay")).toBeDisabled();
});

test("One listen retries after a failed load and an interrupted second tune, then advances", async ({
  page,
}) => {
  await openAt(page, 1, 7);
  const initial = await saved(page);
  await page.route("**/*.mp3", (route) => route.abort());
  await button(page, "Play").click();
  await expect(page.getByRole("alert")).toContainText("Couldn't load");
  await page.unroute("**/*.mp3");
  await page.keyboard.press("a");
  await expect(nowPlaying(page)).toHaveText("Second tune", { timeout: 8000 });
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expect(page.getByRole("alert")).toContainText("interrupted");
  await expect(answers(page).first()).toBeDisabled();
  expect(await saved(page)).toBe(initial);
  await button(page, "Play").click();
  // The old end cue and wall timer would both fire during this attempt.
  await expect(nowPlaying(page)).toHaveText("Second tune");
  await expect(answers(page).first()).toBeDisabled();
  await ready(page);
  await expect(button(page, "Replay")).toBeDisabled();
  await page.keyboard.press("a");
  await expect(answers(page).first()).toBeEnabled();
  await page.keyboard.press("1");
  await expect(stepLine(page)).toHaveText(
    "Step 2 of 3 · Practice · 0/8 points",
  );
  await expect(page.locator(".memory-slot")).toHaveCount(4);
  await expect(pitches(page).first()).toHaveAccessibleName(
    /^Note 1, your choice, correct/,
  );
  await expect(page.locator(".memory-slot b")).toHaveText(["✓"]);
  await expect(button(page, "Replay")).toBeEnabled();
  await button(page, "Compare").click();
  await expect(nowPlaying(page)).toHaveText("First tune");
  await checkTotals(page, "8 of 8");
  await next(page).click();
  await expect(answers(page)).toHaveCount(5);
  await expect(nowPlaying(page)).toHaveText("First tune");
  await page.reload();
  await expect(answers(page)).toHaveCount(5);
  await expect(stepLine(page)).toContainText("Practice · 0/8 points");
});

test("suspending the audio clock lets One listen start over without a penalty", async ({
  page,
}) => {
  await openAt(page, 1, 4);
  await page.evaluate(() => {
    let suspend: () => Promise<void>;
    const create = AudioContext.prototype.createBufferSource;
    AudioContext.prototype.createBufferSource = function () {
      suspend = () => this.suspend();
      return create.call(this);
    };
    window.addEventListener("pause-piano", () => void suspend());
  });
  await button(page, "Play").click();
  await expect(nowPlaying(page)).toHaveText("First tune");
  await page.evaluate(() => window.dispatchEvent(new Event("pause-piano")));
  await expect(page.getByRole("alert")).toContainText("interrupted");
  await expect(answers(page).first()).toBeDisabled();
  await expect(stepLine(page)).toContainText("4/8 points");
  await button(page, "Play").click();
  await ready(page);
  await expect(button(page, "Replay")).toBeDisabled();
  await checkTotals(page, "7 of 7");
});

test("leaving during a pending load discards the old question and never overwrites newer data", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(
    (key) => localStorage.setItem(key, '{"version":99}'),
    key,
  );
  await page.goto(path);
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/*.mp3", async (route) => {
    await held;
    await route.continue();
  });
  const sample = page.waitForRequest(/\.mp3$/);
  await button(page, "Play").click();
  await sample;
  await page.getByRole("link", { name: "← All exercises" }).click();
  await page.getByRole("link", { name: /^Musical memory/ }).click();
  release();
  await button(page, "Play").click();
  await ready(page);
  await page.keyboard.press("3");
  await openCourse(page);
  await button(page, "Step up").click();
  await closePanel(page);
  await expect(stepLine(page)).toContainText("One listen");
  expect(await saved(page)).toBe('{"version":99}');
});

test.describe("six positions on a short phone", () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true });

  test("a miss at 200% text keeps both tunes and all pitch controls reachable", async ({
    page,
  }) => {
    await openAt(page, 5, 6);
    await expect(button(page, "Play")).toBeInViewport({ ratio: 1 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "32px";
    });
    await expect(button(page, "Play")).toBeInViewport({ ratio: 1 });
    await button(page, "Play").tap();
    await ready(page);
    await answers(page).last().tap();
    await expect(stepLine(page)).toContainText("One listen · 3/8 points");
    await checkTotals(page, "7 of 8");
    const result = page.getByRole("status").filter({
      hasText: "You chose 6. Note 1 was higher the second time.",
    });
    await expect(result).toHaveCount(1);
    await expect(
      page.getByRole("heading", { name: "Not quite · Note 1 went up" }),
    ).toBeInViewport({ ratio: 1 });
    await expect(page.getByText(/^You chose Note 6/)).toBeInViewport({
      ratio: 1,
    });
    await test.info().attach("Six notes at 200% text", {
      body: await page.screenshot(),
      contentType: "image/png",
    });
    await expect(staff(page)).toBeInViewport({ ratio: 1 });
    await expect(pitches(page)).toHaveCount(7);
    for (const slot of await pitches(page).all()) {
      const box = (await slot.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      await expect(slot).toBeInViewport({ ratio: 1 });
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    for (const name of ["Replay", "Compare", "Next"]) {
      const action = name === "Next" ? next(page) : button(page, name);
      await action.scrollIntoViewIfNeeded();
      await expect(action).toBeInViewport({ ratio: 1 });
      expect(
        await action.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
    }
    await button(page, "Compare").tap();
    await expect(nowPlaying(page)).toHaveText("First tune");
    await expect(staff(page)).toBeInViewport({ ratio: 1 });
    await expect(stepLine(page)).toContainText("3/8 points");
    await next(page).tap();
    await expect(staff(page)).toHaveCount(0);
    await expect(stepLine(page)).toContainText("3/8 points");
  });

  test("keeps six positions fixed through grading with the staff and controls visible", async ({
    page,
  }) => {
    await openAt(page, 5, 7);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "24px";
    });
    await expect(button(page, "Play")).toBeInViewport({ ratio: 1 });
    await button(page, "Play").tap();
    await ready(page);
    await expect(answers(page)).toHaveCount(6);
    const centres = () =>
      page.locator(".memory-slot").evaluateAll((items) =>
        items.map((item) => {
          const b = item.getBoundingClientRect();
          return [b.x + b.width / 2, b.y + b.height / 2];
        }),
      );
    const before = await centres();
    await answers(page).first().tap();
    await expect(stepLine(page)).toHaveText("Major complete");
    expect(await centres()).toEqual(before);
    await expect(staff(page)).toBeInViewport({ ratio: 1 });
    const beats = staff(page).locator("[data-slot]");
    await expect(beats).toHaveCount(6);
    await expect(beats.first().locator("ellipse")).toHaveCount(2);
    await expect(beats.locator("ellipse")).toHaveCount(7);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    for (const control of await page.locator(".memory-entry button").all()) {
      await expect(control).toBeInViewport({ ratio: 1 });
      expect(
        await control.evaluate((el) => {
          const b = el.getBoundingClientRect();
          return el.contains(
            document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2),
          );
        }),
      ).toBe(true);
    }
    await next(page).tap();
    await expect(nowPlaying(page)).toHaveText("First tune");
    await expect(answers(page).first()).toBeDisabled();
  });
});

test("labels and course panels preserve the single hearing and separate position from degree", async ({
  page,
}) => {
  await openAt(page, 1);
  await button(page, "Play").click();
  await ready(page);
  const settings = await openSettings(page);
  await settings.getByRole("radio", { name: /^Numbers/ }).check();
  await page.keyboard.press("2");
  await applySettings(page);
  await expect(button(page, "Replay")).toBeDisabled();
  await expect(staff(page)).toHaveCount(0);
  await expect(answers(page)).toHaveText(["1", "2", "3", "4"]);
  await answers(page).first().click();
  await expect(pitches(page).first()).toHaveText("1");
  await expect(pitches(page).nth(1)).toHaveText("2");
  await expect(page.locator(".memory-number").first()).toHaveText("Note 1");
  await expect(page.locator(".memory-slot b")).toHaveText(["✓"]);
  await page.reload();
  await expect(
    (await openSettings(page)).getByRole("radio", { name: /^Numbers/ }),
  ).toBeChecked();
});

test("Play is fully visible on first load without scrolling", async ({
  page,
}) => {
  await page.goto(path);
  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [360, 740],
    [360, 760],
    [390, 844],
    [568, 320],
  ] as const) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect(button(page, "Play")).toBeInViewport({ ratio: 1 });
    for (const item of await answers(page).all()) {
      await expect(item).toBeInViewport({ ratio: 1 });
      expect(
        await item.evaluate((el) => {
          const b = el.getBoundingClientRect();
          return el.contains(
            document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2),
          );
        }),
      ).toBe(true);
    }
  }
});
