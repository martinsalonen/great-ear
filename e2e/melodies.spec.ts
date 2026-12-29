import type { Page } from "@playwright/test";
import { expect, test } from "./clock";
import * as find from "./find";

const answers = (page: Page) =>
  page.locator(".keyboard g[data-midi][data-degree]");
const slots = (page: Page, name = "Your answer") =>
  page.getByRole("list", { name }).getByRole("listitem");
const play = (page: Page) =>
  page.getByRole("button", { name: "Play", exact: true });
const replay = (page: Page) => page.getByRole("button", { name: /^Replay/ });
const next = (page: Page) =>
  page.getByRole("button", { name: "Next melody", exact: true });
const stats = async (page: Page) =>
  page.getByRole("button", { name: "Your stats" }).click();
const done = async (page: Page) =>
  page.getByRole("button", { name: "Done" }).click();
const course = async (page: Page) =>
  page.getByRole("button", { name: /^Your course/ }).click();
const undo = (page: Page) =>
  page.getByRole("button", { name: "Undo", exact: true });
const totals = (page: Page) => page.getByTestId("totals");
const saved = (page: Page) =>
  page.evaluate(() => localStorage.getItem("great-ear:melodies"));

test.beforeEach(async ({ page }) => {
  // Always take the first legal note. The opening tune is 1 1 2 1.
  await page.addInitScript(() => {
    const i = new URL(location.href).searchParams.get("i");
    Math.random = () => (i === null ? 0.001 : (Number(i) + 0.2) / 12);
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
  await expect(
    page.locator(".keyboard .pressed, .keyboard .ringing"),
  ).toHaveCount(0);
  await page.keyboard.press("a");
  await page.keyboard.press("3");
  await expect(answers(page).first()).toBeEnabled();
  await expect(slots(page).nth(1)).toHaveText("");
  await page.keyboard.press("Backspace");
  await expect(slots(page).first().getByRole("group")).toHaveAccessibleName(
    /given/,
  );
  await answers(page).first().click();
  await undo(page).click();
  await expect(slots(page).nth(1)).toHaveText("");
  await enter(page, "13");
  await page.keyboard.press("Backspace");
  await expect(slots(page).nth(2)).toHaveText("");
  expect(await starts()).toBe(count);
  await stats(page);
  await expect(totals(page)).toContainText("Notes right · 0 of 0");
  await done(page);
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
  await expect(slots(page)).toHaveText(["Do1", "✓Do1", "✓Re2", "✓Do1"]);
  await stats(page);
  await expect(totals(page)).toContainText("Whole tunes right · 1 of 1 (100%)");
  await expect(page.getByRole("row", { name: /^1 do/ })).toContainText(
    "2 of 2",
  );
  await done(page);
  await expect(slots(page, "Melody")).toHaveCount(0);
  await page.reload();
  await expect(find.stepLine(page)).toContainText("3/30 points");
  await stats(page);
  await expect(totals(page)).toContainText("Notes right · 3 of 3");
  await page.getByRole("button", { name: "Reset stats" }).click();
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(totals(page)).toContainText("Notes right · 0 of 0");
  await done(page);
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
  await stats(page);
  await expect(totals(page)).toContainText("Notes right · 3 of 4 (75%)");
  await expect(totals(page)).toContainText("Whole tunes right · 0 of 1");
  await done(page);
  await expect(slots(page)).toHaveText(["✓Do1", "×Mi3", "✓Re2", "✓Do1"]);
  await expect(slots(page, "Melody")).toHaveText(["Do1", "Do1", "Re2", "Do1"]);
  await expect(slots(page).nth(1).getByRole("button")).toHaveAccessibleName(
    /Note 2, you chose 3 mi. It was 1 do/,
  );
  await expect(
    page.getByRole("button", { name: "Play the melody" }),
  ).toBeEnabled();
  await expect(page.locator(".keyboard .target .outcome")).toHaveCount(0);
  await expect(page.locator(".keyboard .mistake .outcome")).toHaveText("✗");
  const after = await saved(page);
  // A single note's end must not clear a longer comparison that replaces it.
  await slots(page).nth(1).getByRole("button").click();
  await expect(slots(page).nth(1)).toHaveClass(/sounding/);
  await page.keyboard.press("a");
  await expect(slots(page, "Melody").last()).toHaveClass(/sounding/);
  await page.keyboard.press("c");
  await expect(slots(page).last()).toHaveClass(/sounding/);
  await slots(page, "Melody").first().getByRole("button").click();
  await expect(slots(page, "Melody").first()).toHaveClass(/sounding/);
  await page.keyboard.press("2");
  await expect(
    page.getByRole("button", { name: "2 re", exact: true }),
  ).toHaveClass(/pressed/);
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

async function tabToUndo(page: Page) {
  await page.getByRole("button", { name: "1 do", exact: true }).focus();
  await page.keyboard.press("Shift+Tab");
  await expect(undo(page)).toBeFocused();
}

test("grading with Undo focused moves focus to Next", async ({ page }) => {
  await openAt(page, { step: 1, drill: "recall" });
  await hear(page);
  await enter(page, "23");
  await tabToUndo(page);
  await enter(page, "1");
  await expect(next(page)).toBeFocused();
});

test("Space after clicking Undo replays without removing another note", async ({
  page,
}) => {
  await openAt(page, { step: 1, drill: "recall" });
  await hear(page);
  await enter(page, "23");
  await undo(page).click();
  await expect(slots(page).nth(2)).toHaveText("");
  await page.keyboard.press("Space");
  await expect(slots(page).nth(1)).toContainText("2");
  await expect(replay(page)).toHaveAccessibleName("Replay · 1 left");
});

test("undo keeps keyboard focus on the next undo button, then the answers", async ({
  page,
}) => {
  await openAt(page, { step: 1, drill: "recall" });
  await hear(page);
  await enter(page, "23");
  await tabToUndo(page);
  await page.keyboard.press("Enter");
  await expect(undo(page)).toBeFocused();
  await expect(slots(page).nth(2)).toHaveText("");
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("button", { name: "1 do", exact: true }),
  ).toBeFocused();
  await expect(slots(page).first().getByRole("group")).toHaveAccessibleName(
    /given/,
  );
});

test("Tab and Enter activate the chosen drill, answer and comparison controls", async ({
  page,
}) => {
  await page.goto("/melodies");
  const up = page.getByRole("button", { name: "Step up" });
  await course(page);
  await page.locator("summary").focus();
  await page.keyboard.press("Tab");
  await expect(up).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toContainText("Recall");
  await page.keyboard.press("Escape");
  await play(page).focus();
  await page.keyboard.press("Enter");
  await expect(answers(page).first()).toBeEnabled({ timeout: 10000 });
  await page.keyboard.press("Shift+Tab");
  await expect(
    page.getByRole("button", { name: "1 do", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(slots(page).nth(1)).toContainText("1");
  await enter(page, "11");
  await page.getByRole("button", { name: "Play your answer" }).focus();
  await page.keyboard.press("Space");
  await expect(find.nowPlaying(page)).toHaveText("Your answer");
  await page.getByRole("button", { name: "1 do", exact: true }).focus();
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
  await course(page);
  await up.click();
  await done(page);
  await expect(find.stepLine(page)).toContainText("Recall");
  await expect(answers(page)).toHaveCount(6);
  await expect(
    page.getByRole("button", { name: "8 upper do", exact: true }),
  ).toBeVisible();
  await hear(page);
  await page.keyboard.press("6");
  await expect(slots(page).first()).toHaveText("");
  await enter(page, "58");
  await page.keyboard.press("Numpad8");
  await enter(page, "58");
  await expect(find.stepLine(page)).toContainText("8 upper do · 3/5");
  await stats(page);
  await expect(page.getByRole("row", { name: /^8 upper do/ })).toContainText(
    "3 of 3",
  );
  await expect(page.getByRole("row", { name: /^1 do/ })).toContainText("–");
  await done(page);
  await course(page);
  await down.click();
  await done(page);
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
  await stats(page);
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
  await course(page);
  await page.getByRole("button", { name: "Step up" }).click();
  await done(page);
  await hear(page);
  await enter(page, "121");
  await stats(page);
  await expect(totals(page)).toContainText("Notes right · 3 of 3");
  expect(await saved(page)).toBe(data);
  await page.reload();
  await stats(page);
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
        const boxes = (selector: string) =>
          Array.from(document.querySelectorAll(selector), (el) =>
            el.getBoundingClientRect().toJSON(),
          );
        return {
          slots: boxes(".tune-notes li"),
          keys: boxes(".keyboard g[data-midi][data-degree]"),
          bottom: document
            .querySelector(".tune-actions")!
            .getBoundingClientRect().top,
          overflow: document.documentElement.scrollWidth - innerWidth,
        };
      });
    const before = await layout();
    expect(before.overflow).toBe(0);
    expect(before.keys).toHaveLength(8);
    expect(before.slots).toHaveLength(8);
    for (const box of [...before.keys, ...before.slots]) {
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.bottom).toBeLessThanOrEqual(before.bottom);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(24);
    }
    await enter(page, "1234567");
    expect(await layout()).toEqual(before);
    await page.getByRole("button", { name: "8 upper do", exact: true }).tap();
    await expect(slots(page, "Melody")).toHaveCount(8);
    await expect(page.locator(".tune-prompt h3")).toBeInViewport({ ratio: 1 });
    const mine = page.getByRole("button", { name: "Play your answer" });
    for (const button of [
      page.getByRole("button", { name: "Play the melody" }),
      mine,
      next(page),
    ]) {
      await expect(button).toBeInViewport({ ratio: 1 });
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    const compared = await layout();
    expect(compared.overflow).toBe(0);
    expect(compared.keys).toEqual(before.keys);
    for (const box of compared.slots) {
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.bottom).toBeLessThanOrEqual(compared.bottom);
    }
    await mine.tap();
    await expect(find.nowPlaying(page)).toHaveText("Your answer");
    await next(page).tap();
    await expect(find.nowPlaying(page)).toHaveText("Setting the key…");
    const again = await layout();
    expect(again.slots[0].top).toBeGreaterThanOrEqual(0);
    expect(again.keys[7].bottom).toBeLessThanOrEqual(again.bottom);
  });
});

test("labels persist without spending a hearing and feedback follows the selected mistake", async ({
  page,
}) => {
  await openAt(page, { step: 9, drill: "recall" });
  await hear(page);
  await enter(page, "83");
  const settings = page.getByRole("button", { name: "Settings" });
  await settings.click();
  await page.getByRole("radio", { name: "Solfège" }).check();
  await page.keyboard.press("2");
  await page.getByRole("button", { name: "Apply changes" }).click();
  await expect(slots(page).first()).toHaveText("Do′");
  await expect(slots(page).nth(2)).toHaveText("");
  await expect(replay(page)).toHaveAccessibleName("Replay · 2 left");
  await enter(page, "211211");
  await expect(
    page.getByText("Note 1 was an octave too high.", { exact: true }),
  ).toBeVisible();
  const paper = page.locator('.key-guide[data-degree="8"]');
  await expect(paper).toHaveClass(/mistake/);
  const colors = () =>
    paper.evaluate((el) => getComputedStyle(el).getPropertyValue("--paper"));
  const before = await colors();
  expect(before.trim()).not.toBe("");
  await slots(page, "Melody").nth(1).getByRole("button").click();
  await expect(page.locator('.key-guide[data-degree="3"]')).toHaveClass(
    /mistake/,
  );
  await expect(page.locator(".tune-notes li[data-selected=true]")).toHaveCount(
    2,
  );
  expect(await colors()).toBe(before);
  await expect(page.locator(".tune-mark")).toHaveCount(8);
  await expect(page.locator(".keyboard .target .outcome")).toHaveCount(0);
  await page.locator(".keyboard .black[data-midi]").first().click();
  await expect(page.locator(".keyboard .black.pressed")).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.key-guide[data-degree="8"]')).toHaveText("Do′");
});

test("each key signature keeps both Do keys and eight usable targets on a narrow phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => {
    if (location.pathname !== "/melodies") return;

    localStorage.setItem(
      "great-ear:melodies",
      JSON.stringify({ version: 1, progress: { step: 9, drill: "recall" } }),
    );
  });
  for (let i = 0; i < 12; i++) {
    await page.goto("/melodies?i=" + i);
    await expect(answers(page)).toHaveCount(8);
    const pitches = await answers(page).evaluateAll((keys) =>
      keys
        .map((key) => {
          const b = key.getBoundingClientRect();
          const hit = document.elementFromPoint(
            b.x + b.width / 2,
            b.y + b.height * 0.82,
          );
          return {
            d: Number(key.getAttribute("data-degree")),
            midi: Number(key.getAttribute("data-midi")),
            width: b.width,
            hit: key.contains(hit),
          };
        })
        .sort((a, b) => a.d - b.d),
    );
    const low = i < 7 ? 60 + i : 48 + i;
    expect(pitches.map((p) => p.midi)).toEqual(
      [0, 2, 4, 5, 7, 9, 11, 12].map((offset) => low + offset),
    );
    for (const pitch of pitches) {
      expect(pitch.hit).toBe(true);
      expect(pitch.width).toBeGreaterThanOrEqual(24);
    }
  }
});

test("Space after a pointer choice replays or advances without duplicating a note", async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await openAt(page, { step: 1, drill: "recall" });
  await hear(page);
  const doKey = page.getByRole("button", { name: "1 do", exact: true });
  await doKey.click();
  await page.keyboard.press("Space");
  await expect(replay(page)).toHaveAccessibleName("Replay · 1 left");
  await expect(slots(page).nth(2)).toHaveText("");
  await expect(replay(page)).toBeEnabled();
  await doKey.click();
  await doKey.click();
  for (const [width, height] of [
    [844, 390],
    [667, 320],
    [568, 320],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(next(page)).toBeInViewport({ ratio: 1 });
    await expect(find.keyboard(page)).toBeInViewport({ ratio: 1 });
    await expect(slots(page, "Melody").last()).toBeInViewport({ ratio: 1 });
  }
  await page.keyboard.press("Space");
  await expect(find.nowPlaying(page)).toHaveText("Setting the key…");
  await expect(slots(page).nth(1)).toHaveText("");
});
