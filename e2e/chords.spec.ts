import { expect, test, type Page } from "@playwright/test";
import * as find from "./find";

/**
 * The chords exercise (#161). Each test gives the page the same "random"
 * numbers on every load, from a fixed seed.
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    let seed = 161;
    Math.random = () => {
      seed = (seed * 1664525 + 1013904223) % 2 ** 32;
      return seed / 2 ** 32;
    };
  });
});

const answers = (page: Page) =>
  page.getByRole("group", { name: "Answers" }).getByRole("button");

async function openSettings(page: Page) {
  const settings = find.settingsPanel(page);
  if ((await settings.getAttribute("open")) === null) {
    await find.settingsSummary(page).click();
  }
}

test("the start page links to Chords", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Chords/ }).click();
  await expect(page.getByRole("heading", { name: "Chords" })).toBeVisible();
});

test("a first visit opens the course at Triads step 1, broken", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/#/chords");
  await expect(find.settingsPanel(page)).not.toHaveAttribute("open");
  await expect(find.levelLine(page)).toHaveText("Level 1 of 2 · Triads");
  const step = find.stepLine(page);
  await expect(step).toHaveText("Step 1 of 3 · 0/12 points");
  await expect(answers(page)).toHaveText(["Major", "Minor"]);
  await expect(answers(page).first()).toBeDisabled();
  // The first Play introduces both chords, named; the answers still wait.
  await expect(page.getByText("New: Major and Minor")).toBeVisible();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(find.nowPlaying(page)).toHaveText(
    "Major, then Minor: the 3rd falls a semitone",
  );
  await expect(answers(page).first()).toBeDisabled();
  // Then the question.
  await expect(find.nowPlaying(page)).toHaveText("", {
    timeout: 15000,
  });
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(answers(page).first()).toBeEnabled();
  await answers(page).first().click();
  await expect(find.result(page)).toHaveText(
    /^(Correct|Not quite).* \([A-G](♯|♭|𝄪|𝄫)? [A-G]/u,
  );
  await expect(page.getByTestId("totals")).toContainText("1 answered");

  // › goes a drill at a time: together, then inversions.
  await page.getByRole("button", { name: "Step up" }).click();
  await expect(step).toHaveText("Step 1 of 3 · together · 0/12 points");
  await page.getByRole("button", { name: "Step up" }).click();
  await expect(step).toHaveText("Step 1 of 3 · inversions · 0/12 points");
  expect(errors).toEqual([]);
});

test("retries the introduction after a failed first piano load (#64)", async ({
  page,
}) => {
  await page.route("**/*.mp3", (route) => route.abort());
  await page.goto("/chords");
  const play = page.getByRole("button", { name: "Play", exact: true });
  const intro = find.nowPlaying(page).and(page.getByRole("status"));
  await play.click();
  await expect(page.getByRole("alert")).toContainText("Couldn't load");
  await expect(intro).toBeEmpty();
  await expect(answers(page).first()).toBeDisabled();

  await page.unroute("**/*.mp3");
  await play.click();
  await expect(intro).toHaveText("Major, then Minor: the 3rd falls a semitone");
  await expect(answers(page).first()).toBeDisabled();
  await expect(intro).toBeEmpty({ timeout: 15000 });
  await play.click();
  await expect(answers(page).first()).toBeEnabled();
  await expect(intro).toBeEmpty();
});

test("asks sevenths in free practice, and compares a wrong answer", async ({
  page,
}) => {
  await page.goto("/#/chords");
  await openSettings(page);
  await page.getByRole("radio", { name: "Sevenths" }).check();
  await expect(page.getByRole("radio", { name: "Free" })).toBeChecked();
  await expect(answers(page)).toHaveText([
    "Major 7th",
    "Minor 7th",
    "Dominant 7th",
    "Half-diminished 7th",
    "Diminished 7th",
  ]);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(answers(page).first()).toBeEnabled();
  // Answer with the key for the first button; if that was right, the next
  // question with the second, until one is wrong, to compare it.
  for (const key of ["1", "2", "3", "4"]) {
    await page.keyboard.press(key);
    const result = find.result(page);
    await expect(result).toBeVisible();
    if ((await result.getAttribute("class")) === "wrong") break;
    await page.getByRole("button", { name: "Next" }).click();
    await expect(answers(page).first()).toBeEnabled({ timeout: 10000 });
  }
  await page.getByRole("button", { name: "Compare" }).click();
  await expect(find.nowPlaying(page)).toContainText("Your choice:");
  // Saved with the group.
  await page.reload();
  await expect(answers(page)).toHaveCount(5);
});

test("fits a 360 px screen with five answers", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/#/chords");
  await openSettings(page);
  await page.getByRole("radio", { name: "Sevenths" }).check();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await answers(page).first().click();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("asks the groups behind More, and the inversions chosen", async ({
  page,
}) => {
  await page.goto("/#/chords");
  await openSettings(page);
  await page.getByRole("combobox", { name: "More chords" }).selectOption("sus");
  await expect(answers(page)).toHaveText(["Suspended 2nd", "Suspended 4th"]);
  await expect(page.getByText("always played in root position")).toBeVisible();
  const inversions = page
    .getByRole("group", { name: "Inversions" })
    .getByRole("checkbox");
  // Suspended chords: root position, fixed.
  await expect(inversions.first()).toBeChecked();
  await expect(inversions.first()).toBeDisabled();
  await page
    .getByRole("combobox", { name: "More chords" })
    .selectOption("sixths");
  await expect(answers(page)).toHaveText(["Major 6th", "Minor 6th"]);
  // Four-note chords have a 3rd inversion to choose.
  await expect(inversions).toHaveCount(4);
  await inversions.nth(2).check();
  await inversions.first().uncheck();
  await expect(inversions.nth(2)).toBeDisabled();
  await expect(find.settingsSummary(page)).toContainText("inversions");
  await page.getByRole("radio", { name: "Triads" }).check();
  await expect(inversions).toHaveCount(3);
  await page.reload();
  await expect(find.settingsSummary(page)).toContainText("inversions");
});

/**
 * With the page at its top: how far the answers are below the heading,
 * where the button bar's bottom edge is on the screen, and how tall the
 * page is. Measured from the heading, so it doesn't matter whether the
 * build line above it has arrived yet.
 */
function tidyLayout(page: Page) {
  return page.evaluate(() => {
    window.scrollTo(0, 0);
    const rect = (selector: string) =>
      document.querySelector(selector)?.getBoundingClientRect();
    return {
      answersBelowHeading: Math.round(
        (rect('[aria-label="Answers"]')?.top ?? NaN) - (rect("h2")?.top ?? NaN),
      ),
      barBottom: Math.round(rect(".action-bar")?.bottom ?? NaN),
      pageHeight: document.documentElement.scrollHeight,
    };
  });
}

test("keeps the answers in place, with the buttons in a bar at the bottom, on a phone (#174)", async ({
  page,
}) => {
  // A short screen, so the page is sure to be taller than it.
  await page.setViewportSize({ width: 390, height: 520 });
  await page.goto("/#/chords");
  // Free practice, which has no introduction to play first.
  await openSettings(page);
  await page.getByRole("radio", { name: "Sevenths" }).check();
  await find.settingsSummary(page).click();
  const bar = find.actionBar(page);
  const slot = find.resultSlot(page);

  // Before an answer: what to do, and only Play in the bar.
  await expect(
    slot.getByText("Listen to the chord and name its quality."),
  ).toBeVisible();
  await expect(bar.getByRole("button")).toHaveText(["Play"]);
  await bar.getByRole("button", { name: "Play" }).click();
  await expect(answers(page).first()).toBeEnabled();
  const before = await tidyLayout(page);
  // The bar is at the bottom of the screen, though the page goes on under it.
  expect(before.pageHeight).toBeGreaterThan(520);
  expect(before.barBottom).toBe(520);

  // An answer: the result takes the instruction's place, Next joins the
  // bar, and the answers stay where they were.
  await answers(page).first().click();
  await expect(find.result(slot)).toBeVisible();
  await expect(
    slot.getByText("Listen to the chord and name its quality."),
  ).toHaveCount(0);
  await expect(bar.getByRole("button", { name: "Next" })).toBeVisible();
  const after = await tidyLayout(page);
  expect(after.answersBelowHeading).toBe(before.answersBelowHeading);
  expect(after.barBottom).toBe(520);
});

test("keeps Play on screen on a computer with the settings open (#174)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/#/chords");
  await openSettings(page);
  await expect(find.settingsPanel(page)).toHaveAttribute("open", "");
  // The page is far taller than the screen, and the bar stays at its
  // bottom.
  expect(
    await page.evaluate(() => document.documentElement.scrollHeight),
  ).toBeGreaterThan(720);
  await expect(
    find.actionBar(page).getByRole("button", { name: /^Play/ }),
  ).toBeInViewport({ ratio: 1 });
});

test("keeps room for a three-line result on a narrow phone (#174)", async ({
  page,
}) => {
  // The longest result, a wrong answer between two sevenths with long
  // names, takes three lines at this width. Whichever result this question
  // gives, the place it shares with the instruction has room for three, so
  // the answers under it never move.
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/#/chords");
  await openSettings(page);
  await page.getByRole("radio", { name: "Sevenths" }).check();
  await find.settingsSummary(page).click();
  const slotHeight = () =>
    find
      .resultSlot(page)
      .evaluate((slot) => slot.getBoundingClientRect().height);
  const before = await slotHeight();

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(answers(page).first()).toBeEnabled();
  await answers(page).first().click();
  const result = find.result(find.resultSlot(page));
  await expect(result).toBeVisible();
  const threeLines = await result.evaluate((p) => {
    const style = getComputedStyle(p);
    return (
      3 * Number.parseFloat(style.lineHeight) +
      Number.parseFloat(style.paddingTop) +
      Number.parseFloat(style.paddingBottom)
    );
  });
  expect(before).toBeGreaterThanOrEqual(threeLines);
  expect(await slotHeight()).toBe(before);
});

test("shows that the chords can be played after an answer", async ({
  page,
}) => {
  await page.goto("/#/chords");
  await openSettings(page);
  await page.getByRole("radio", { name: "Free" }).check();
  // The icons are only drawn, hidden from screen readers, so they're found
  // by their class.
  const icons = page
    .getByRole("group", { name: "Answers" })
    .locator(".play-icon");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(answers(page).first()).toBeEnabled();
  await expect(icons).toHaveCount(0);
  await answers(page).first().click();
  await expect(find.result(page)).toBeVisible();
  await expect(icons).toHaveCount(await answers(page).count());
  for (const icon of await icons.all()) await expect(icon).toBeVisible();
});
