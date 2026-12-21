import { expect, test, type Page } from "@playwright/test";
import * as find from "./find";

const answers = (page: Page) =>
  page.getByRole("group", { name: "Answers" }).getByRole("button");
const slots = (page: Page, name = "Your answer") =>
  page.getByRole("list", { name }).getByRole("listitem");
const play = (page: Page) =>
  page.getByRole("button", { name: "Play", exact: true });
const replay = (page: Page) => page.getByRole("button", { name: /^Replay/ });
const next = (page: Page) =>
  page.getByRole("button", { name: "Next", exact: true });
const totals = (page: Page) => page.getByTestId("totals");
const saved = (page: Page) =>
  page.evaluate(() => localStorage.getItem("great-ear:melodies"));

test.beforeEach(async ({ page }) => {
  // Always take the first legal note. The opening tune is 1 1 2 1.
  await page.addInitScript(() => {
    Math.random = () => 0.001;
  });
});

async function openAt(page: Page, progress: object) {
  await page.goto("/");
  await page.evaluate((progress) => {
    localStorage.setItem(
      "great-ear:melodies",
      JSON.stringify({ version: 1, progress }),
    );
  }, progress);
  await page.goto("/melodies");
}

async function hear(page: Page) {
  await play(page).click();
  await expect(answers(page).first()).toBeEnabled({ timeout: 18000 });
}

async function enter(page: Page, notes: string) {
  for (const note of notes) await page.keyboard.press(note);
}

test("Practice introduces the notes, keeps entry silent and leaves the given do out of the score", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: /^Melodies/ }).click();
  await expect(find.stepLine(page)).toHaveText(
    "Step 1 of 9 · Practice · 0/30 points",
  );
  await expect(slots(page)).toHaveCount(4);
  await expect(
    page.getByRole("group", { name: "Note 1, 1 do, given" }),
  ).toBeVisible();
  await expect(answers(page)).toHaveCount(3);
  await expect(answers(page).first()).toBeDisabled();
  await expect(find.nowPlaying(page)).toHaveText("Two examples first");

  // Count audio starts so even a restart with identical labels is detected.
  await page.evaluate(() => {
    const source = AudioBufferSourceNode.prototype;
    const start = source.start;
    source.start = function (...args) {
      const data = document.body.dataset;
      data.starts = String(Number(data.starts ?? 0) + 1);
      start.apply(this, args);
    };
  });
  const starts = () => page.locator("body").getAttribute("data-starts");
  await play(page).click();
  await expect(find.nowPlaying(page)).toHaveText("Setting the key…");
  const count = await starts();
  expect(Number(count)).toBeGreaterThan(4);
  await expect(play(page)).toBeDisabled();
  await page.keyboard.press("a");
  await expect(find.nowPlaying(page)).toHaveText(/Example · [123] /, {
    timeout: 8000,
  });
  await expect(play(page)).toBeDisabled();
  await expect(answers(page).first()).toBeDisabled();
  await page.keyboard.press("1");
  await expect(find.nowPlaying(page)).toHaveText("Melody", { timeout: 12000 });
  await expect(replay(page)).toBeDisabled();
  await page.keyboard.press("a");
  await page.keyboard.press("3");
  await expect(answers(page).first()).toBeEnabled();
  await expect(slots(page).nth(1)).toHaveText("");
  await page.keyboard.press("Backspace");
  await expect(slots(page).first()).toContainText("Given");
  await answers(page).first().click();
  await page.getByRole("button", { name: "Remove note 2, 1 do" }).click();
  await expect(slots(page).nth(1)).toHaveText("");
  await enter(page, "13");
  await page.keyboard.press("Backspace");
  await expect(slots(page).nth(2)).toHaveText("");
  expect(await starts()).toBe(count);
  await expect(totals(page)).toContainText("Notes right · 0 of 0");
  await replay(page).click();
  await expect(replay(page)).toBeDisabled();
  await expect(answers(page).first()).toBeEnabled();
  await expect(slots(page).nth(1)).toContainText("1");
  await page.keyboard.press("a");
  await expect(replay(page)).toBeEnabled();
  expect(Number(await starts())).toBe(Number(count) + 4);
  await enter(page, "21");
  await expect(
    page.getByRole("status").filter({ hasText: "3 of 3 notes correct" }),
  ).toBeVisible();
  await expect(find.stepLine(page)).toContainText("3/30 points");
  await expect(totals(page)).toContainText("Whole tunes right · 1 of 1 (100%)");
  await expect(page.getByRole("row", { name: /^1 do/ })).toContainText(
    "2 of 2",
  );
  await expect(slots(page, "Melody")).toHaveCount(0);
  await page.reload();
  await expect(find.stepLine(page)).toContainText("3/30 points");
  await expect(totals(page)).toContainText("Notes right · 3 of 3");
  await page.getByRole("button", { name: "Reset stats" }).click();
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(totals(page)).toContainText("Notes right · 0 of 0");
  await expect(find.stepLine(page)).toContainText("3/30 points");
});

test("Recall retries a failed load and counts each hearing only at the first note", async ({
  page,
}) => {
  await openAt(page, { step: 2, drill: "recall" });
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/*.mp3", async (route) => {
    await held;
    await route.abort();
  });
  await play(page).click();
  await expect(find.nowPlaying(page)).toHaveText("Loading piano…");
  await expect(play(page)).toBeDisabled();
  await page.keyboard.press("a");
  await expect(answers(page).first()).toBeDisabled();
  release();
  await expect(page.getByRole("alert")).toContainText("Couldn't load");
  await expect(play(page)).toBeEnabled();
  await expect(answers(page).first()).toBeDisabled();
  await page.unroute("**/*.mp3");
  await page.keyboard.press("a");
  await expect(find.nowPlaying(page)).toHaveText("Setting the key…");
  await expect(play(page)).toBeDisabled();
  await page.keyboard.press("a");
  await expect(replay(page)).toHaveAccessibleName("Replay · 2 left", {
    timeout: 7000,
  });
  await expect(replay(page)).toBeDisabled();
  await expect(answers(page).first()).toBeDisabled();
  await expect(replay(page)).toBeEnabled();
  await enter(page, "13");
  for (const left of [1, 0]) {
    await replay(page).click();
    await expect(replay(page)).toBeDisabled();
    await page.keyboard.press("a");
    await expect(replay(page)).toHaveAccessibleName(`Replay · ${left} left`);
    await expect(find.nowPlaying(page)).toHaveText("Note 3 of 4");
  }
  await expect(replay(page)).toBeDisabled();
  await page.keyboard.press("a");
  await expect(find.nowPlaying(page)).toHaveText("Note 3 of 4");
  await enter(page, "21");
  await expect(totals(page)).toContainText("Notes right · 3 of 4 (75%)");
  await expect(totals(page)).toContainText("Whole tunes right · 0 of 1");
  await expect(slots(page)).toHaveText(["1✓", "3✗", "2✓", "1✓"]);
  await expect(slots(page, "Melody")).toHaveText(["1", "1", "2", "1"]);
  await expect(slots(page).nth(1).getByRole("button")).toHaveAccessibleName(
    /Note 2, you chose 3 mi. It was 1 do/,
  );
  await expect(replay(page)).toHaveAccessibleName("Replay");
  await expect(replay(page)).toBeEnabled();
  const after = await saved(page);
  // A single note's end must not clear a longer comparison that replaces it.
  await slots(page).nth(1).getByRole("button").click();
  await expect(slots(page).nth(1).locator(".sounding")).toHaveCount(1);
  await page.keyboard.press("a");
  await expect(slots(page, "Melody").last().locator(".sounding")).toHaveCount(
    1,
  );
  await page.keyboard.press("c");
  await expect(slots(page).last().locator(".sounding")).toHaveCount(1);
  await slots(page, "Melody").first().getByRole("button").click();
  await expect(slots(page, "Melody").first().locator(".sounding")).toHaveCount(
    1,
  );
  await page.keyboard.press("2");
  await expect(answers(page).nth(1)).toHaveClass(/sounding/);
  expect(await saved(page)).toBe(after);
});

test("Next during a replay cancels its old timer before the new cadence", async ({
  page,
}) => {
  await openAt(page, { step: 1, drill: "recall" });
  await hear(page);
  await enter(page, "12");
  await replay(page).click();
  await expect(replay(page)).toHaveAccessibleName("Replay · 1 left");
  await page.keyboard.press("Backspace");
  await enter(page, "21");
  await expect(find.stepLine(page)).toContainText("1/2 in a row");
  await expect(find.nowPlaying(page)).toHaveText("Melody");
  await next(page).click();
  // The old four-note tune (2.75 seconds) ends during the new cadence.
  await expect(find.nowPlaying(page)).toHaveText("Setting the key…");
  // An old timer can unlock entry early and still leave the final count
  // looking right. Check the controls while the new tune is sounding.
  await expect(find.nowPlaying(page)).toHaveText("Melody", { timeout: 6500 });
  await expect(answers(page).first()).toBeDisabled();
  await expect(replay(page)).toBeDisabled();
  await expect(replay(page)).toHaveAccessibleName("Replay · 2 left", {
    timeout: 6500,
  });
  await expect(answers(page).first()).toBeEnabled();
  await expect(replay(page)).toBeEnabled();
  await expect(replay(page)).toHaveAccessibleName("Replay · 2 left");
  await page.keyboard.press("3");
  await expect(slots(page).nth(1)).toContainText("3");
  const partial = await saved(page);
  await page.reload();
  await expect(slots(page).nth(1)).toHaveText("");
  await expect(play(page)).toBeEnabled();
  await expect(find.stepLine(page)).toContainText("1/2 in a row");
  expect(await saved(page)).toBe(partial);
});

test("announces Major completion on the final pass and only once", async ({
  page,
}) => {
  await openAt(page, {
    step: 9,
    drill: "recall",
    points: 30,
    streak: 1,
    completed: 5,
  });
  await hear(page);
  await enter(page, "11211211");
  await expect(find.stepLine(page)).toHaveText("Major complete");
  const result = page
    .getByRole("status")
    .filter({ hasText: "8 of 8 notes correct" });
  await expect(result).toContainText("Major complete!");
  await next(page).click();
  await expect(answers(page).first()).toBeEnabled({ timeout: 12000 });
  await enter(page, "11211211");
  await expect(result).toBeVisible();
  await expect(result).not.toContainText("Major complete!");
  await expect(find.stepLine(page)).toHaveText("Major complete");
});

test("Recall announces the replay count after the tune, keeping the button up to date", async ({
  page,
}) => {
  await openAt(page, { step: 1, drill: "recall" });
  await play(page).click();
  const status = page.getByRole("status");
  for (const left of [2, 1]) {
    await expect(find.nowPlaying(page)).toHaveText("Melody", { timeout: 7000 });
    await expect(replay(page)).toHaveAccessibleName(`Replay · ${left} left`);
    await expect(
      status.filter({ hasText: /Melody|replays? left/ }),
    ).toHaveCount(0);
    await expect(replay(page)).toBeEnabled();
    await expect(
      status.filter({
        hasText: left === 2 ? "2 replays left" : "1 replay left",
      }),
    ).toHaveCount(1);
    if (left === 2) await replay(page).click();
  }
});

test("undo keeps keyboard focus on the next undo button, then the answers", async ({
  page,
}) => {
  await openAt(page, { step: 1, drill: "recall" });
  await hear(page);
  await enter(page, "23");
  await page.getByRole("button", { name: "Step up" }).focus();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("button", { name: "Remove note 3, 3 mi" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "Remove note 2, 2 re" }),
  ).toBeFocused();
  await page.keyboard.press("Space");
  await expect(answers(page).first()).toBeFocused();
  await expect(slots(page).first()).toContainText("Given");
});

test("Tab and Enter activate the chosen drill, answer and comparison controls", async ({
  page,
}) => {
  await page.goto("/melodies");
  const up = page.getByRole("button", { name: "Step up" });
  await page.locator("summary").focus();
  await page.keyboard.press("Tab");
  await expect(up).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(find.stepLine(page)).toContainText("Recall");
  await page.keyboard.press("Tab");
  await expect(play(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(answers(page).first()).toBeEnabled({ timeout: 10000 });
  await up.focus();
  await page.keyboard.press("Tab");
  await expect(answers(page).first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(slots(page).nth(1)).toContainText("1");
  await enter(page, "11");
  await replay(page).focus();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("button", { name: "Your answer", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Space");
  await expect(find.nowPlaying(page)).toHaveText("Your answer");
  await page.keyboard.press("Tab");
  await expect(next(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(find.nowPlaying(page)).toHaveText("Setting the key…");
});

test("passing Practice resets the counters and keeps the answer available", async ({
  page,
}) => {
  await openAt(page, {
    step: 2,
    drill: "practice",
    points: 29,
    target: 5,
    completed: 12,
  });
  await expect(find.stepLine(page)).toContainText("1↔3 · 5/5");
  await hear(page);
  await enter(page, "1121");
  await expect(find.stepLine(page)).toHaveText(
    "Step 2 of 9 · Recall · 0/30 points · 1↔3 · 0/5 · 0/2 in a row",
  );
  await expect(slots(page).first().getByRole("button")).toHaveAccessibleName(
    /1 do, right/,
  );
  await page.keyboard.press("Space");
  await expect(find.nowPlaying(page)).toHaveText("Setting the key…");
  await expect(replay(page)).toHaveAccessibleName("Replay · 2 left", {
    timeout: 7000,
  });
});

test("skips and revisits drills, and 8 means upper do before la and ti", async ({
  page,
}) => {
  await openAt(page, { step: 6, drill: "practice", completed: 2 });
  await page.evaluate(() => {
    Math.random = () => 0.999;
  });
  const up = page.getByRole("button", { name: "Step up" });
  const down = page.getByRole("button", { name: "Step down" });
  await up.click();
  await expect(find.stepLine(page)).toContainText("Recall");
  await expect(answers(page)).toHaveCount(6);
  await expect(answers(page).last()).toHaveAccessibleName("8 upper do");
  await hear(page);
  await page.keyboard.press("6");
  await expect(slots(page).first()).toHaveText("");
  await enter(page, "58");
  await page.keyboard.press("Numpad8");
  await enter(page, "58");
  await expect(find.stepLine(page)).toContainText("8 upper do · 3/5");
  await expect(page.getByRole("row", { name: /^8 upper do/ })).toContainText(
    "3 of 3",
  );
  await expect(page.getByRole("row", { name: /^1 do/ })).toContainText("–");
  await down.click();
  await expect(find.stepLine(page)).toContainText("Practice");
  await expect(slots(page).first()).toHaveText("");
  await expect(play(page)).toBeEnabled();
});

test("restores step 9's Practice length and keeps the same room for seven and eight notes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openAt(page, { step: 9, drill: "practice", completed: 2 });
  await expect(slots(page)).toHaveCount(7);
  const position = () =>
    answers(page)
      .first()
      .evaluate(
        (button) => button.getBoundingClientRect().top + window.scrollY,
      );
  const before = await position();
  await hear(page);
  await enter(page, "8888888");
  await page.reload();
  await expect(slots(page)).toHaveCount(8);
  expect(await position()).toBe(before);
  await expect(totals(page)).toContainText("Notes right · 0 of 7");
});

test("a newer Melodies save survives answering and changing drills", async ({
  page,
}) => {
  await page.goto("/");
  const data = JSON.stringify({ version: 2, newField: [7, 8] });
  await page.evaluate(
    (data) => localStorage.setItem("great-ear:melodies", data),
    data,
  );
  await page.goto("/melodies");
  await page.getByRole("button", { name: "Step up" }).click();
  await hear(page);
  await enter(page, "121");
  await expect(totals(page)).toContainText("Notes right · 3 of 3");
  expect(await saved(page)).toBe(data);
  await page.reload();
  await expect(totals(page)).toContainText("Notes right · 0 of 0");
  expect(await saved(page)).toBe(data);
});

test.describe("Melodies on a short phone", () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true });

  test("eight slots and all answers fit clear of the bar at 24px text", async ({
    page,
  }) => {
    await openAt(page, { step: 9, drill: "recall" });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "24px";
    });
    const height = (await play(page).boundingBox())?.height;
    await hear(page);
    await expect(replay(page)).toHaveAccessibleName("Replay · 2 left");
    expect((await replay(page).boundingBox())?.height).toBe(height);
    const layout = () =>
      page.evaluate(() => {
        const bar = document.querySelector(".action-bar")!;
        const fade = parseFloat(getComputedStyle(bar, "::before").height);
        const button = bar.querySelector("button")!;
        const range = document.createRange();
        range.selectNodeContents(button);
        return {
          slots: [...document.querySelectorAll(".melody-slots li")].map((el) =>
            el.getBoundingClientRect().toJSON(),
          ),
          tiles: [...document.querySelectorAll(".answers button")].map((el) =>
            el.getBoundingClientRect().toJSON(),
          ),
          bottom: bar.getBoundingClientRect().top - fade,
          lines: range.getClientRects().length,
          overflow: document.documentElement.scrollWidth - innerWidth,
        };
      });
    const before = await layout();
    expect(before.lines).toBe(1);
    expect(before.overflow).toBe(0);
    expect(before.tiles).toHaveLength(8);
    expect(before.slots).toHaveLength(8);
    for (const boxes of [before.slots, before.tiles]) {
      expect(boxes[0].top).toBe(boxes[3].top);
      expect(boxes[4].top).toBeGreaterThan(boxes[3].bottom);
      expect(boxes[4].top).toBe(boxes[7].top);
      for (const box of boxes) {
        expect(box.top).toBeGreaterThanOrEqual(0);
        expect(box.bottom).toBeLessThanOrEqual(before.bottom);
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
      }
    }
    await enter(page, "1234567");
    expect(await layout()).toEqual(before);
    await answers(page).last().tap();
    await expect(slots(page, "Melody")).toHaveCount(8);
    await expect(
      page.getByRole("status").filter({ hasText: "notes correct" }),
    ).toBeInViewport({ ratio: 1 });
    const mine = page.getByRole("button", { name: "Your answer", exact: true });
    for (const button of [replay(page), mine, next(page)]) {
      await expect(button).toBeInViewport({ ratio: 1 });
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    const compared = await layout();
    expect(compared.overflow).toBe(0);
    expect(compared.slots[0].top).toBeGreaterThanOrEqual(0);
    expect(compared.slots[15].bottom).toBeLessThanOrEqual(compared.bottom);
    for (const box of compared.slots)
      expect(box.height).toBeGreaterThanOrEqual(44);
    await mine.tap();
    await expect(find.nowPlaying(page)).toHaveText("Your answer");
    await next(page).tap();
    await expect(find.nowPlaying(page)).toHaveText("Setting the key…");
    const again = await layout();
    expect(again.slots[0].top).toBeGreaterThanOrEqual(0);
    expect(again.tiles[7].bottom).toBeLessThanOrEqual(again.bottom);
  });
});
