import type { Page } from "@playwright/test";
import { expect, test } from "./clock";
import * as find from "./find";
import {
  chooseFree,
  closePanel,
  openCourse,
  openSettings,
  expectTotals,
} from "./interval-panels";

const bar = find.actionBar;
const play = (page: Page) =>
  bar(page).getByRole("button", { name: "Play", exact: true });
const start = (page: Page) =>
  bar(page).getByRole("button", { name: "Start questions" });
// A deliberate, immediate skip uses a different spot from Play's centre.
const skipOpening = (page: Page) =>
  start(page).click({ position: { x: 32, y: 20 } });
const next = (page: Page) => bar(page).getByRole("button", { name: "Next" });
const split = (page: Page) =>
  bar(page).getByRole("button", { name: "Split", exact: true });
const together = (page: Page) =>
  bar(page).getByRole("button", { name: "Together", exact: true });
const examples = (page: Page) =>
  page.getByRole("group", { name: "Examples" }).getByRole("button");
const answers = (page: Page) =>
  page.getByRole("group", { name: "Answers" }).getByRole("button");
const saved = (page: Page) =>
  page.evaluate(() => localStorage.getItem("great-ear:intervals"));

async function open(page: Page, scale = "major", progress = {}, extra = {}) {
  await page.addInitScript(() => {
    Math.random = () => 0.001;
  });
  await page.goto("/");
  await page.evaluate(
    (data) => localStorage.setItem("great-ear:intervals", data),
    JSON.stringify({
      version: 1,
      settings: {
        scale,
        sound: "harmonic",
        progressive: true,
        key: { root: "C", octave: 3 },
      },
      progress,
      ...extra,
    }),
  );
  await page.goto("/intervals");
  await expect(play(page)).toBeVisible();
}

test("the unscored opening plays one example at a time and waits for Start", async ({
  page,
}) => {
  await open(page);
  const initial = await saved(page);
  await expect(
    page.getByText("Play an example first. Then start the quiz."),
  ).toBeVisible();
  await expect(find.nowPlaying(page)).not.toHaveAttribute(
    "data-prompt",
    "How far apart were the notes?",
  );
  await play(page).click();
  await expect(examples(page)).toHaveText(["Perfect 5th", "Octave"]);
  await expect(answers(page)).toHaveCount(0);
  await expect(find.keyboard(page).locator("[role=button]")).toHaveCount(0);
  const marked = find.keyboard(page).locator("g:has(.mark)");
  await expect(marked).toHaveAttribute("data-midi", "54"); // F♯3, not C3.
  await expect(page.getByText("Example · Not scored")).toBeVisible();
  await expect(examples(page).first()).toHaveAttribute("aria-pressed", "true");
  await expect(find.nowPlaying(page)).toHaveText("Perfect 5th · Together");
  await expect(find.nowPlaying(page)).toHaveText(
    "Tap a card to hear that interval.",
  );
  await expect(find.litKeyNames(page)).toHaveText(["F♯", "C♯"]);
  await page.keyboard.press("8");
  await expect(examples(page).last()).toHaveAttribute("aria-pressed", "true");
  await expect(find.nowPlaying(page)).toHaveText("Octave · Together");
  await expect(find.litKeyNames(page)).toHaveText(["F♯", "F♯"]);
  await expect(marked).toHaveAttribute("data-midi", "54");
  await examples(page).first().click();
  await expect(find.nowPlaying(page)).toHaveText("Perfect 5th · Together");
  await expectTotals(page, "0 answered");
  expect(await saved(page)).toBe(initial);
  await page.keyboard.press("a");
  await expect(examples(page)).toHaveCount(0);
  await expect(find.keyboard(page)).toHaveCount(0);
  await expect(answers(page).first()).toBeEnabled();
  await answers(page).first().click();
  await expect(together(page)).toHaveAttribute("aria-pressed", "true");
  await expect(find.nowPlaying(page)).toHaveText(
    "Playing: Perfect 5th, the one asked",
  );
  await expect(find.litKeyNames(page)).toHaveText(["C", "G"]);
  await expect(find.rightResult(page)).toContainText("Perfect 5th (C3 + G3)");
  await expect(page.getByText("Tap any key", { exact: true })).toBeVisible();
  await expect(
    find
      .keyboard(page)
      .locator('.key-guide.target[data-degree="5"] .degree-paper'),
  ).toBeVisible();
  await expect(marked).toHaveAttribute("data-midi", "48");
  await page.keyboard.press("8");
  await expect(find.nowPlaying(page)).toContainText("Octave (C3 + C4)");
  await expect(find.litKeyNames(page)).toHaveText(["C", "C"]);
  await checkTriplet(page, () => split(page).click(), "Octave");
  await next(page).click();
  await expect(answers(page).first()).toBeEnabled();
  await expect(examples(page)).toHaveCount(0);
});

test("A can start the question immediately after tapping Play", async ({
  page,
}) => {
  await open(page);
  await play(page).click();
  await expect(start(page)).toBeVisible();
  await page.keyboard.press("a");
  await expect(examples(page)).toHaveCount(0);
  await expect(answers(page).first()).toBeEnabled();
});

/** Capture each cue in the browser. The short upper note can fall
 * entirely between two ordinary Playwright assertions. */
async function checkTriplet(
  page: Page,
  press: () => Promise<void>,
  label: "Perfect 5th" | "Octave" = "Perfect 5th",
) {
  const cues = await find.nowPlaying(page).evaluateHandle((caption) => {
    const seen: { caption: string; keys: string[]; readout: string }[] = [];
    const observer = new MutationObserver(() => {
      const text = caption.textContent;
      if (!text || text === seen.at(-1)?.caption) return;
      seen.push({
        caption: text,
        keys: [...document.querySelectorAll(".keyboard .lit text")].map(
          (el) => el.textContent,
        ),
        readout:
          document.querySelector(".interval-readout .distance span")
            ?.textContent ?? "",
      });
      if (text.endsWith("Together")) observer.disconnect();
    });
    observer.observe(caption, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    return seen;
  });
  await press();
  await expect(page.getByText("Both pitches sound together.")).toHaveCount(0);
  await expect.poll(async () => (await cues.jsonValue()).length).toBe(3);
  const top = label === "Octave" ? "C" : "G";
  const readout = (label === "Octave" ? 12 : 7) + " semitones together";
  expect(await cues.jsonValue()).toEqual([
    { caption: label + " · Lower note", keys: ["C"], readout },
    { caption: label + " · Upper note", keys: [top], readout },
    { caption: label + " · Together", keys: ["C", top], readout },
  ]);
  await cues.dispose();
}

test("wrong harmonic answers in Free practice play the question and Next cancels it", async ({
  page,
}) => {
  await open(page);
  await chooseFree(page);
  await play(page).click();
  await checkTriplet(page, () => answers(page).last().click());
  await expect(find.wrongResult(page)).toBeVisible();
  await next(page).click();
  await expect(answers(page).first()).toBeEnabled();
  await expect(find.keyboard(page)).toHaveCount(0);
  await expectTotals(page, "1 answered, 0 correct");
});

test("Split and Together replay the last card and switch card playback without scoring", async ({
  page,
}) => {
  await open(page);
  await play(page).click();
  await skipOpening(page);
  await expect(split(page)).toHaveCount(0);
  await checkTriplet(page, () => answers(page).last().click());
  await expect(find.wrongResult(page)).toBeVisible();
  const after = await saved(page);
  await expect(split(page)).toHaveAttribute("aria-pressed", "true");
  await checkTriplet(page, () => answers(page).last().click(), "Octave");
  await together(page).click();
  await expect(together(page)).toHaveAttribute("aria-pressed", "true");
  await expect(find.nowPlaying(page)).toContainText("Octave (C3 + C4)");
  await expect(find.litKeyNames(page)).toHaveText(["C", "C"]);
  await answers(page).first().click();
  await expect(find.nowPlaying(page)).toContainText(
    "Perfect 5th, the one asked",
  );
  await expect(find.litKeyNames(page)).toHaveText(["C", "G"]);
  await checkTriplet(page, () => page.keyboard.press("s"));
  await page.keyboard.press("c");
  await expect(find.nowPlaying(page)).toContainText("your choice");
  await expect(bar(page).getByRole("button", { name: "Replay" })).toHaveCount(
    0,
  );
  await checkTriplet(page, () => answers(page).first().click());
  await expect(split(page)).toHaveAttribute("aria-pressed", "true");
  expect(await saved(page)).toBe(after);
  await next(page).click();
  await expect(answers(page).first()).toBeEnabled();
  await expect(find.keyboard(page)).toHaveCount(0);
  await expect(split(page)).toHaveCount(0);
  await expectTotals(page, "1 answered, 0 correct");
  await answers(page).first().click();
  await expect(find.rightResult(page)).toBeVisible();
  await expect(together(page)).toHaveAttribute("aria-pressed", "true");
  await expect(find.nowPlaying(page)).toContainText("the one asked");
});

const almostDone = (step: number, drill = 3) => ({
  harmonic: { step, drill, points: 11, newest: 5 },
});
test("holding Enter on Next cannot skip the new harmonic example", async ({
  page,
}) => {
  await open(page, "major", { major: almostDone(1) });
  await play(page).click();
  await answers(page).first().click();
  await expect(find.rightResult(page)).toBeVisible();
  await next(page).focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(next(page)).toBeFocused();
  await page.keyboard.down("Enter");
  await expect(start(page)).toBeFocused();
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(examples(page)).toHaveCount(2);
  await page.keyboard.press("Enter");
  await expect(answers(page).first()).toBeEnabled();
});

for (const [scale, progress, correct, expected] of [
  [
    "major",
    { major: almostDone(1) },
    "Perfect 5th",
    ["Perfect 5th", "Major 3rd"],
  ],
  ["major", { major: almostDone(6) }, "Major 2nd", ["Major 2nd", "Minor 3rd"]],
  [
    "minor",
    { major: almostDone(7), minor: almostDone(6) },
    "Major 2nd",
    ["Major 3rd", "Minor 3rd"],
  ],
] as const) {
  test(`earning a move from ${scale} previews ${expected.join(" and ")} only on Next`, async ({
    page,
  }) => {
    await open(page, scale, progress);
    await play(page).click();
    await answers(page).getByText(correct, { exact: true }).click();
    await expect(find.rightResult(page)).toBeVisible();
    await expect(examples(page)).toHaveCount(0);
    await next(page).click();
    await expect(examples(page)).toHaveText([...expected]);
    await expect(find.nowPlaying(page)).toHaveText(
      expected[1] + " · Lower note",
    );
    await expect(examples(page).last()).toHaveAttribute("aria-pressed", "true");
    await examples(page).first().click();
    await expect(find.nowPlaying(page)).toHaveText(expected[0] + " · Together");
    await start(page).click();
    await expect(answers(page).first()).toBeEnabled();
    await expect(find.keyboard(page)).toHaveCount(0);
    await expectTotals(page, "1 answered, 1 correct");
  });
}

for (const [drill, points, newest] of [
  [2, 9, 4],
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
] as const) {
  test(`entering Minor resumes drill ${drill} with ${points} points and ${newest} focus answers without a preview`, async ({
    page,
  }) => {
    const minor = { harmonic: { step: 6, drill, points, newest } };
    await open(page, "major", { major: almostDone(6), minor });
    await play(page).click();
    await answers(page).first().click();
    await expect(find.rightResult(page)).toContainText("Major complete");
    await next(page).click();
    await expect(examples(page)).toHaveCount(0);
    await expect(answers(page).first()).toBeEnabled();
    await expect(find.stepLine(page)).toContainText("Step 6");
    const settings = await openSettings(page);
    await expect(
      settings.getByRole("radio", { name: "Minor", exact: true }),
    ).toBeChecked();
    await closePanel(page);
    if (drill === 2)
      await expect(find.stepLine(page)).toContainText("high octave");
    expect(JSON.parse((await saved(page))!).progress.minor).toEqual(minor);
  });
}

test("a saved move to Minor previews its focus after reloading", async ({
  page,
}) => {
  await open(page, "major", { major: almostDone(6) });
  await play(page).click();
  await answers(page).first().click();
  await expect(find.rightResult(page)).toContainText("Major complete");
  await page.reload();
  await play(page).click();
  await answers(page).first().click();
  await next(page).click();
  await expect(examples(page)).toHaveText(["Major 2nd", "Minor 3rd"]);
});

test("moving to the low octave skips the introduction and help uses the new register", async ({
  page,
}) => {
  await open(
    page,
    "major",
    { major: almostDone(1, 0) },
    { tally: { harmonic: { "8P": { answered: 5, correct: 5 } } } },
  );
  await play(page).click();
  await answers(page).first().click();
  await next(page).click();
  await expect(find.stepLine(page)).toContainText("low octave");
  await expect(examples(page)).toHaveCount(0);
  await answers(page).last().click();
  // The low drill changes the root on every question, starting here on D♭2.
  await expect(find.wrongResult(page)).toContainText("D♭2 + A♭2");
  await split(page).click();
  await expect(find.nowPlaying(page)).toContainText("Lower note");
  await expect(find.keyboard(page).locator("g.lit")).toHaveAttribute(
    "data-midi",
    "37",
  );
});

test("an on-demand preview ends on manual navigation, even if the question stays", async ({
  page,
}) => {
  await open(page, "major", { major: almostDone(3, 0) });
  const preview = bar(page).getByRole("button", {
    name: "Hear an example",
    exact: true,
  });
  await preview.click();
  await expect(examples(page)).toHaveText(["Major 3rd", "Perfect 4th"]);
  const course = await openCourse(page);
  await course.getByRole("button", { name: "Step up" }).click();
  await course.getByRole("button", { name: "Start new round" }).click();
  await expect(course).toBeHidden();
  await expect(examples(page)).toHaveCount(0);
  await expect(find.stepLine(page)).toContainText("low octave");
  await play(page).click();
  await expect(answers(page).first()).toBeEnabled();
  await expect(preview).toHaveCount(0);
  await page.reload();
  await preview.click();
  await chooseFree(page);
  await expect(examples(page)).toHaveCount(0);
  await expect(preview).toHaveCount(0);
  await play(page).click();
  await answers(page).last().click();
  await expect(find.wrongResult(page)).toBeVisible();
  await expect(split(page)).toHaveAttribute("aria-pressed", "true");
});

test("failed piano loading leaves the preview available to retry", async ({
  page,
}) => {
  await page.route("**/*.mp3", (route) => route.abort());
  await open(page);
  await play(page).click();
  await expect(page.getByRole("alert")).toContainText("Couldn't load");
  await expect(answers(page)).toHaveCount(0);
  await page.unroute("**/*.mp3");
  await examples(page).first().click();
  await expect(find.nowPlaying(page)).toContainText("Together");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await start(page).click();
  await expect(answers(page).first()).toBeEnabled();
});

test("retrying a failed Start plays the question after skipping the opening", async ({
  page,
}) => {
  await page.route("**/*.mp3", (route) => route.abort());
  await open(page);
  await play(page).click();
  await expect(page.getByRole("alert")).toContainText("Couldn't load");
  await skipOpening(page);
  await expect(examples(page)).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("Couldn't load");
  await expect(answers(page).first()).toBeDisabled();
  await page.unroute("**/*.mp3");
  await play(page).click();
  await expect(answers(page).first()).toBeEnabled();
  await expect(examples(page)).toHaveCount(0);
  await expectTotals(page, "0 answered");
});

test("Start questions works while samples are loading and cancels all preview notes", async ({
  page,
}) => {
  let resume!: () => void;
  const waiting = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route("**/*.mp3", async (route) => {
    await waiting;
    await route.continue();
  });
  await open(page);
  await play(page).click();
  await expect(page.getByText("Loading piano…")).toBeVisible();
  await skipOpening(page);
  await expect(find.keyboard(page)).toHaveCount(0);
  await expect(answers(page).first()).toBeDisabled();
  resume();
  await expect(answers(page).first()).toBeEnabled();
  await expect(find.keyboard(page)).toHaveCount(0);
  await expect(examples(page)).toHaveCount(0);
  await expectTotals(page, "0 answered");
});
