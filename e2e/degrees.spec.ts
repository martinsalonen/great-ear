import type { Page } from "@playwright/test";
import { expect, test } from "./clock";
import * as find from "./find";
import { watchSamples, expectSilence } from "./watchSamples";
import {
  applySettings,
  openSettings,
  openCourse,
  openStats,
  expectTotals,
  closePanel,
} from "./interval-panels";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const piano = (page: Page) => page.getByRole("group", { name: "Piano" });
const keys = (page: Page, d: string) =>
  piano(page).locator('[data-midi][data-degree="' + d + '"]');
const paths = (page: Page) =>
  page.getByRole("group", { name: "Resolutions" }).getByRole("button");
const saved = (page: Page) =>
  page.evaluate(() => localStorage.getItem("great-ear:degrees"));
const press = async (page: Page, key: string) => {
  await page.keyboard.press(key);
  await expect(find.result(page)).toBeVisible();
};
async function open(page: Page, random = 0.001) {
  await page.addInitScript((n) => {
    Math.random = () => n;
  }, random);
  await page.goto("/degrees");
}
async function listen(page: Page) {
  await button(page, "Play question").click();
  await find.awaitDegrees(page);
}

test("after dismissing Settings the focused button keeps Enter and Space", async ({
  page,
}) => {
  await open(page);
  await listen(page);
  await press(page, "1");
  for (const key of ["Enter", "Space"]) {
    const panel = await openSettings(page);
    if (key === "Enter") await page.keyboard.press("Escape");
    else await applySettings(page);
    await expect(button(page, "Settings")).toBeFocused();
    await page.keyboard.press(key);
    await expect(panel).toBeVisible();
    await closePanel(page);
    await expect(find.rightResult(page)).toBeVisible();
  }
});

test("explore without scoring, then wait for the full question and its replay", async ({
  page,
}) => {
  await open(page);
  await expect(button(page, "Note only")).toBeDisabled();
  await keys(page, "3").click();
  await expect(find.nowPlaying(page)).toHaveText("Playing: E4");
  await expectTotals(page, "0 answered");
  await button(page, "Play question").click();
  await expect(keys(page, "3")).toBeDisabled();
  await expect(piano(page).locator(".ringing,.pressed,.target")).toHaveCount(0);
  await page.keyboard.press("3");
  await find.awaitDegrees(page);
  await expect(find.result(page)).toHaveCount(0);
  await expect(keys(page, "3")).toBeEnabled();
  await expect(
    piano(page).locator("[data-midi]:not([data-degree])").first(),
  ).toBeDisabled();
  await button(page, "Note only").click();
  await expect(keys(page, "3")).toBeDisabled();
  await find.awaitDegrees(page);
  await button(page, "Replay").click();
  await expect(keys(page, "1").first()).toBeDisabled();
  await find.awaitDegrees(page);
  await press(page, "1");
  await expect(find.rightResult(page)).toContainText("Already home");
  await expect(button(page, "Note only")).toHaveCount(0);
  await expectTotals(page, "1 answered, 1 correct");
  await button(page, "Next").click();
  await expect(button(page, "Note only")).toBeDisabled();
  await find.awaitDegrees(page);
  await expect(button(page, "Note only")).toBeEnabled();
  await page.keyboard.press("n");
  await expect(keys(page, "3")).toBeDisabled();
  await find.awaitDegrees(page);
});

test("answers on either Do, remembers the selected key, plays the question at its original pitch", async ({
  page,
}) => {
  await open(page);
  await expect(keys(page, "1")).toHaveCount(2);
  await expect(piano(page).locator('.key-guide[data-degree="1"]')).toHaveText([
    "Do1",
    "Do1",
  ]);
  await listen(page);
  await keys(page, "1").last().click();
  await expect(find.rightResult(page)).toContainText("Correct: Do · 1 (C4");
  await expect(keys(page, "1").last()).toHaveClass(/target/);
  await expect(keys(page, "1").first()).toHaveClass(/pressed/);
  await expect(button(page, "Compare")).toHaveCount(0);
  await expect(button(page, "Resolve")).toHaveCount(0);
  await expect(paths(page).locator(".play-icon")).toHaveCount(3);
  await paths(page).nth(1).click();
  await expect(keys(page, "3")).toHaveClass(/pressed/);
  await expectTotals(page, "1 answered, 1 correct");
});

test.describe("piano focus on a phone", () => {
  test.use({ isMobile: true, hasTouch: true, colorScheme: "dark" });

  test("a tap leaves no extra outline and keyboard navigation shows focus", async ({
    page,
  }) => {
    await open(page);
    await listen(page);
    const doKeys = keys(page, "1");
    await doKeys.first().tap();
    await expect(doKeys.first()).toHaveClass(/target/);
    await expect(doKeys.first()).toBeFocused();
    await expect(doKeys.first()).toHaveCSS("outline-style", "none");

    await page.keyboard.press("End");
    await expect(doKeys.last()).toBeFocused();
    await expect(doKeys.last().locator("rect").first()).not.toHaveCSS(
      "stroke-dasharray",
      "none",
    );
  });
});

test("a wrong piano answer stays silent until Compare plays both paths", async ({
  page,
}) => {
  await open(page);
  await listen(page);
  const starts = await watchSamples(page);
  await keys(page, "5").dblclick();
  await expect(find.wrongResult(page)).toContainText("You chose So · 5");
  await expect(keys(page, "5")).toHaveClass(/mistake/);
  await expect(keys(page, "1").first()).toHaveClass(/target/);
  await expect(button(page, "Note only")).toHaveCount(0);
  await page.keyboard.press("n");
  await expectSilence(page, starts);
  await expect(find.nowPlaying(page)).toHaveText("");
  await button(page, "Compare").click();
  await expect(find.nowPlaying(page)).toHaveText("You chose: So · 5");
  expect(await starts()).toBeGreaterThan(0);
  await expect(paths(page).last()).toHaveClass(/sounding/);
  await expect(find.nowPlaying(page)).toHaveText("You heard: Do · 1");
  await expect(button(page, "Compare")).toBeVisible();
  await page.keyboard.press("c");
  await expect(find.nowPlaying(page)).toHaveText("You chose: So · 5");
  await expect(button(page, "Stop")).toHaveCount(0);
  await expect(button(page, "Compare")).toBeVisible();
  // A new playback takes over immediately from comparison.
  await paths(page).nth(1).click();
  await expect(keys(page, "3")).toHaveClass(/pressed/);
  await expect(keys(page, "1").first()).toHaveClass(/pressed/);
  await expectTotals(page, "1 answered, 0 correct");
});

test("paper labels stay on the answer keys as tiles switch from answers to resolutions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 0.098);
  const papers = piano(page).locator(".degree-paper");
  const tiles = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  const positions = () =>
    papers.evaluateAll((nodes) =>
      nodes.map((el) => el.getAttribute("transform")),
    );
  await expect(tiles).toHaveCount(3);
  await expect(tiles.first()).toBeDisabled();
  await expect(papers).toHaveCount(4);
  await expect(
    piano(page).locator(".key-guide.on-black .degree-paper"),
  ).toHaveCount(3);
  await expect(piano(page).locator(".key-guide:not([data-degree])")).toHaveText(
    ["Re2", "Fa4", "La6", "Ti7"],
  );
  await expect(piano(page).locator(".degree-wash")).toHaveCount(4);
  const before = await positions();
  await listen(page);
  await expect(tiles.last()).toBeEnabled();
  const starts = await watchSamples(page);
  await tiles.last().dblclick();
  await expect(find.wrongResult(page)).toContainText("You chose So");
  await expectSilence(page, starts);
  await expect(find.nowPlaying(page)).toHaveText("");
  await expect(piano(page).locator(".target .degree-paper")).toHaveCount(1);
  await expect(piano(page).locator(".mistake .degree-paper")).toHaveCount(1);
  await expect(paths(page).locator(".play-icon")).toHaveCount(3);
  expect(await positions()).toEqual(before);
  await paths(page).nth(1).click();
  await expect(paths(page).nth(1)).toHaveClass(/sounding/);
  await keys(page, "1").first().click();
  await expect(find.nowPlaying(page)).toContainText("Playing:");
  await expectTotals(page, "1 answered, 0 correct");
});

test("a correct double tap counts once and Replay keeps the grade and focus", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await listen(page);
  const doTile = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button")
    .first();
  await doTile.dblclick();
  await expect(find.rightResult(page)).toBeVisible();
  await expectTotals(page, "1 answered, 1 correct");
  const correct = paths(page).first();
  const mi = paths(page).nth(1);
  await mi.focus();
  const colour = () =>
    correct.evaluate((el) => getComputedStyle(el).backgroundColor);
  const before = await colour();
  await page.keyboard.press("a");
  await expect(mi).toBeDisabled();
  expect.soft(await colour()).toEqual(before);
  await expect.soft(mi).toBeFocused({ timeout: 500 });
  await mi.dispatchEvent("click");
  await expect(mi).toBeDisabled();
  await expect(mi).toBeEnabled({ timeout: 12000 });
  await expect(mi).toBeFocused();
  await expect(mi).toHaveAccessibleDescription(/resolving to Do/);
  await expectTotals(page, "1 answered, 1 correct");
});

test("chromatic resolution buttons and piano stay put on a small phone", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() =>
    localStorage.setItem(
      "great-ear:degrees",
      JSON.stringify({
        version: 1,
        progressive: false,
        settings: {
          scale: "chromatic",
          degrees: [1, "b2", 2, "b3", 3, 4, "b5", 5, "b6", 6, "b7", 7],
        },
      }),
    ),
  );
  await open(page);
  const boxes = () =>
    Promise.all(
      [piano(page), page.locator(".ear-grid"), find.actionBar(page)].map((l) =>
        l.boundingBox(),
      ),
    );
  const initial = await boxes();
  await listen(page);
  expect(await boxes()).toEqual(initial);
  await page
    .getByRole("group", { name: "Answers" })
    .getByRole("button")
    .last()
    .click();
  await expect(find.wrongResult(page)).toBeVisible();
  await expect(paths(page)).toHaveCount(12);
  await expect(button(page, "Next")).toBeInViewport({ ratio: 1 });
  expect(await boxes()).toEqual(initial);
  const wrong = paths(page).last();
  await expect(button(page, "Note only")).toHaveCount(0);
  const controls = find.actionBar(page).getByRole("button");
  await expect(controls).toHaveCount(3);
  for (const [i, name] of ["Replay", "Compare", "Next"].entries()) {
    await expect(controls.nth(i)).toHaveAccessibleName(name);
    await expect(controls.nth(i)).toBeInViewport({ ratio: 1 });
  }
  await keys(page, "1").first().click();
  await expect(find.nowPlaying(page)).toContainText("Playing:");
  const fill = () =>
    wrong.evaluate((el) => getComputedStyle(el).backgroundColor);
  const marked = await fill();
  await button(page, "Replay").click();
  await expect(wrong).toBeDisabled();
  expect(await fill()).toEqual(marked);
  expect(await boxes()).toEqual(initial);
});

test("low So keeps the same focused key as its octave changes and resolves to the upper Do", async ({
  page,
}) => {
  await page.addInitScript(() => {
    let i = 0;
    Math.random = () => (i++ === 0 ? 0.001 : 0.91);
  });
  await page.goto("/degrees");
  await listen(page);
  const so = keys(page, "5");
  await so.focus();
  await page.keyboard.press("Enter");
  await expect(so).toBeFocused();
  await expect(find.rightResult(page)).toContainText(
    "Path to Do: So · 5 → La · 6 → Ti · 7 → Do · 1",
  );
  await expect(keys(page, "1").last()).toHaveClass(/pressed/);
  await expectTotals(page, "1 answered");
});

test("label changes preserve the question, focus and score and are shared with Intervals", async ({
  page,
}) => {
  await open(page);
  await listen(page);
  const before = await saved(page);
  for (const [name, text] of [
    ["Numbers", "3"],
    ["Solfège", "Mi"],
    ["Both", "Mi3"],
  ] as const) {
    const dialog = await openSettings(page);
    await dialog.getByRole("radio", { name, exact: true }).check();
    await applySettings(page);
    await expect(button(page, "Settings")).toBeFocused();
    await expect(keys(page, "3")).toBeEnabled();
    await expect(piano(page).locator('.key-guide[data-degree="3"]')).toHaveText(
      text,
    );
    expect(await saved(page)).toBe(before);
  }
  await press(page, "3");
  const after = await saved(page);
  await openSettings(page);
  await page.getByRole("radio", { name: "Numbers" }).check();
  await applySettings(page);
  await expect(paths(page).locator(".answer-label")).toHaveText([
    "1",
    "3",
    "5",
  ]);
  await expect(find.wrongResult(page)).toContainText("You chose 3");
  expect(await saved(page)).toBe(after);
  await page.goto("/intervals");
  await expect(
    (await openSettings(page)).getByRole("radio", { name: "Numbers" }),
  ).toBeChecked();
});

test("preserves old saves, custom degrees, octave choice and stats independently", async ({
  page,
}) => {
  await open(page);
  const panel = await openSettings(page);
  await panel.getByRole("radio", { name: "Free" }).check();
  const choices = panel.getByRole("group", { name: "Practise" });
  await choices.getByRole("button", { name: /Ti/ }).click();
  await expect(choices.locator("[aria-pressed=true]")).toHaveCount(4);
  await choices.getByRole("button", { name: /Ti/ }).click();
  await choices.getByRole("button", { name: /So/ }).click();
  await expect(choices.locator("button:disabled")).toHaveCount(2);
  await panel
    .getByRole("combobox", { name: "Note in the" })
    .selectOption("high");
  await applySettings(page);
  await page.reload();
  await expect(find.degreeKeys(page)).toHaveCount(3);
  await expect(keys(page, "1").first()).toHaveAccessibleName("C5");
  await listen(page);
  await press(page, "1");
  await page.reload();
  await expectTotals(page, "1 answered");
  expect(
    await page.evaluate(() => localStorage.getItem("great-ear:intervals")),
  ).toBeNull();
  await openSettings(page);
  await expect(
    panel.getByRole("combobox", { name: "Note in the" }),
  ).toHaveValue("high");
  await closePanel(page);
  await openStats(page);
  await button(page, "Reset stats").click();
  await button(page, "Cancel").click();
  await expect(page.getByTestId("totals")).toContainText("1 answered");
  await button(page, "Reset stats").click();
  await button(page, "Reset").click();
  await closePanel(page);
  await page.reload();
  await expectTotals(page, "0 answered");
});

test("Minor keeps altered spellings and letter shortcuts", async ({ page }) => {
  await open(page);
  const course = await openCourse(page);
  await course.getByRole("radio", { name: "Minor" }).check();
  await button(page, "Practise this round").click();
  await expect(keys(page, "b3")).toHaveAccessibleDescription("Me ♭3");
  await listen(page);
  const starts = await watchSamples(page);
  await page.keyboard.press("e");
  await page.keyboard.down("e");
  await expect(find.wrongResult(page)).toContainText("Me · ♭3");
  // A held key can repeat after the double-tap guard expires.
  await page.waitForTimeout(600);
  await page.keyboard.down("e");
  await page.keyboard.up("e");
  await expectSilence(page, starts);
  // A deliberate press after release still plays the resolution.
  await page.keyboard.press("e");
  await expect(paths(page).nth(1)).toHaveClass(/sounding/);
  expect(await starts()).toBeGreaterThan(0);
  await expect(paths(page).nth(1).locator(".answer-label")).toHaveText("Me♭3");
  await page.reload();
  await expect(keys(page, "b3")).toHaveCount(1);
  await expectTotals(page, "1 answered");
});

test("resumes the saved Minor drill after Free Blues and a reload", async ({
  page,
}) => {
  await open(page);
  const course = await openCourse(page);
  await course.getByRole("radio", { name: "Minor" }).check();
  await button(page, "Step up").click();
  await button(page, "Practise this round").click();
  const panel = await openSettings(page);
  await panel.getByRole("radio", { name: "Free" }).check();
  await panel
    .getByRole("combobox", { name: "More scales" })
    .selectOption("blues");
  await applySettings(page);
  await page.reload();
  await openCourse(page);
  await expect(course.getByRole("radio", { name: "Minor" })).toBeChecked();
  await expect(find.stepLine(page)).toContainText("low octave");
  await button(page, "Resume course").click();
  await expect(keys(page, "b3")).toHaveCount(1);
});

test("Major starts with the tonic chord and navigates its rounds without overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await open(page);
  await expect(find.degreeKeys(page)).toHaveCount(4);
  await expect(keys(page, "6")).toHaveCount(0);
  await openCourse(page);
  await expect(find.stepLine(page)).toHaveText("Step 1 of 5 · 0/12 points");
  await expect(button(page, "Step down")).toBeDisabled();
  await button(page, "Step up").click();
  await expect(find.stepLine(page)).toContainText("low octave");
  await button(page, "Step down").click();
  for (let i = 0; i < 6; i++) await button(page, "Step up").click();
  await expect(find.stepLine(page)).toContainText("Step 2 of 5 · high octave");
  expect(
    await page.locator("dialog").evaluate((d) => d.scrollWidth - d.clientWidth),
  ).toBe(0);
  await button(page, "Practise this round").click();
  await expect(keys(page, "6")).toHaveCount(1);
});

test("the last answer of a step keeps its keys until Next introduces La without scoring", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "great-ear:degrees",
      JSON.stringify({
        version: 1,
        settings: { scale: "major" },
        progressive: true,
        progress: { major: { step: 1, drill: 3, points: 11, newest: 0 } },
      }),
    );
  });
  await open(page);
  await listen(page);
  await press(page, "1");
  await expect(keys(page, "6")).toHaveCount(0);
  await expect(paths(page)).toHaveCount(3);
  const draft = await openSettings(page);
  await draft.getByRole("radio", { name: "Free", exact: true }).check();
  await draft.getByRole("radio", { name: "Progressive" }).check();
  await applySettings(page);
  await expect(
    page.getByRole("paragraph").filter({ hasText: "Next up: La · 6" }),
  ).toBeVisible();
  const box = (await button(page, "Next").boundingBox())!;
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await expect(
    page.getByRole("heading", { name: "New: La · 6" }),
  ).toBeVisible();
  await expect(
    page.getByRole("status").filter({ hasText: "New: La" }),
  ).toBeAttached();
  await expect(keys(page, "6")).toBeDisabled();
  await expect(keys(page, "6")).toHaveClass(/pressed/, { timeout: 8000 });
  await expect(keys(page, "1").last()).toHaveClass(/pressed/);
  await expect(button(page, "Play question")).toBeEnabled();
  await expectTotals(page, "1 answered");
});

for (const [width, height] of [
  [320, 568],
  [360, 800],
  [390, 844],
  [1280, 720],
] as const) {
  test(
    "steady keys, wave and controls at " + width + "px",
    async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page);
      const geo = async () =>
        Promise.all(
          [".degree-board", ".degree-wave", ".degree-actions"].map((sel) =>
            page.locator(sel).boundingBox(),
          ),
        );
      const before = await geo();
      await expect(button(page, "Play question")).toBeInViewport({ ratio: 1 });
      await listen(page);
      expect(await geo()).toEqual(before);
      await press(page, "5");
      expect(await geo()).toEqual(before);
      await expect(button(page, "Next")).toBeInViewport({ ratio: 1 });
      await paths(page).first().click();
      expect(await geo()).toEqual(before);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBe(0);
      await openSettings(page);
      await expect(page.getByRole("dialog")).toBeInViewport({ ratio: 1 });
      await closePanel(page);
      expect(await geo()).toEqual(before);
    },
  );
}

test("a hidden tab interrupts the question, leaving scoring locked until replay", async ({
  page,
}) => {
  await open(page);
  await button(page, "Play question").click();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    Reflect.deleteProperty(document, "hidden");
  });
  await expect(
    page.getByText("Playback interrupted. Try again."),
  ).toBeVisible();
  await page.keyboard.press("1");
  await expect(find.result(page)).toHaveCount(0);
  await expect(button(page, "Note only")).toBeDisabled();
  await button(page, "Replay").click();
  await find.awaitDegrees(page);
  await press(page, "1");
  await expectTotals(page, "1 answered");
});

test("returning to the same Free scale preserves the heard question and graded replay lights its note", async ({
  page,
}) => {
  await open(page);
  const panel = await openSettings(page);
  await panel.getByRole("radio", { name: "Free", exact: true }).check();
  await applySettings(page);
  await listen(page);
  await openSettings(page);
  await panel.getByRole("radio", { name: "Minor", exact: true }).check();
  await panel.getByRole("radio", { name: "Major", exact: true }).check();
  await applySettings(page);
  await find.awaitDegrees(page);
  await press(page, "1");
  await button(page, "Replay").click();
  await expect(keys(page, "1").first()).toHaveClass(/pressed/, {
    timeout: 8000,
  });
  await button(page, "Next").click();
  await expect(find.result(page)).toHaveCount(0);
  await expectTotals(page, "1 answered");
});

test("a delayed sample cannot unlock a different practice mode", async ({
  page,
}) => {
  await open(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/*.mp3", async (route) => {
    await gate;
    await route.continue();
  });
  const sample = page.waitForRequest("**/*.mp3", { timeout: 6000 });
  await button(page, "Play question").click();
  try {
    await sample;
    await expect(button(page, "Loading…")).toBeDisabled();
    const draft = await openSettings(page);
    await draft.getByRole("radio", { name: "Free", exact: true }).check();
    await applySettings(page);
  } finally {
    release();
  }
  await expect(button(page, "Note only")).toBeDisabled();
  await keys(page, "3").click();
  await expect(find.nowPlaying(page)).toHaveText("Playing: E4");
  await expect(find.result(page)).toHaveCount(0);
  await expectTotals(page, "0 answered");
});

test("a full point count still shows the remaining practice for the new degree", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "great-ear:degrees",
      JSON.stringify({
        version: 1,
        settings: { scale: "major" },
        progressive: true,
        progress: { major: { step: 2, drill: 0, points: 12, newest: 0 } },
      }),
    ),
  );
  await open(page);
  await expect(
    page.getByRole("button", { name: /^Your course, La · 6 · \d+ to go/ }),
  ).toBeVisible();
});

test("keyboard focus follows Note only to Next and back", async ({ page }) => {
  await open(page);
  await listen(page);
  const replay = button(page, "Replay");
  const note = button(page, "Note only");
  const next = button(page, "Next");
  const before = await replay.boundingBox();
  await replay.focus();
  await page.keyboard.press("Tab");
  await expect(note).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(note).toBeDisabled();
  await find.awaitDegrees(page);
  await press(page, "5");
  await expect(next).toBeFocused();
  await expect(next).not.toHaveAttribute("aria-keyshortcuts", "N");
  const after = (await replay.boundingBox())!;
  expect(after.width).toBeLessThan(before!.width);
  expect(after).toMatchObject({
    x: before!.x,
    y: before!.y,
    height: before!.height,
  });
  const compare = button(page, "Compare");
  expect(after.x + after.width).toBeLessThan((await compare.boundingBox())!.x);
  await page.keyboard.press("Shift+Tab");
  await expect(compare).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(next).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(note).toBeFocused();
  expect(await replay.boundingBox()).toEqual(before);
  await expect(note).toBeDisabled();
  await expect(note).toHaveAttribute("aria-keyshortcuts", "N");
  await find.awaitDegrees(page);
  await expect(note).toBeFocused();
  await expect(note).toBeEnabled();
});
