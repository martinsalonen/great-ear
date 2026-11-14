import { expect, test, type Page } from "@playwright/test";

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
  const settings = page.locator("details.settings");
  if ((await settings.getAttribute("open")) === null) {
    await settings.locator("summary").click();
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
  await expect(page.locator(".level-line")).toHaveText("Level 1 of 2 · Triads");
  const step = page.locator(".step-line p");
  await expect(step).toHaveText("Step 1 of 3");
  await expect(answers(page)).toHaveText(["Major", "Minor"]);
  await expect(answers(page).first()).toBeDisabled();
  // The first Play introduces both chords, named; the answers still wait.
  await expect(page.getByText("New: Major and Minor")).toBeVisible();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.locator(".now-playing")).toHaveText(
    "Major, then Minor: the 3rd falls a semitone",
  );
  await expect(answers(page).first()).toBeDisabled();
  // Then the question.
  await expect(page.locator(".now-playing")).toHaveText("", {
    timeout: 15000,
  });
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(answers(page).first()).toBeEnabled();
  await answers(page).first().click();
  await expect(page.locator("p.correct, p.wrong")).toHaveText(
    /^(Correct|Not quite).* \([A-G](♯|♭|𝄪|𝄫)? [A-G]/u,
  );
  await expect(page.getByTestId("totals")).toContainText("1 answered");

  // › goes a drill at a time: together, then inversions.
  await page.getByRole("button", { name: "Step up" }).click();
  await expect(step).toHaveText("Step 1 of 3 · together");
  await page.getByRole("button", { name: "Step up" }).click();
  await expect(step).toHaveText("Step 1 of 3 · inversions");
  expect(errors).toEqual([]);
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
    const result = page.locator("p.correct, p.wrong");
    await expect(result).toBeVisible();
    if ((await result.getAttribute("class")) === "wrong") break;
    await page.getByRole("button", { name: "Next" }).click();
    await expect(answers(page).first()).toBeEnabled({ timeout: 10000 });
  }
  await page.getByRole("button", { name: "Compare" }).click();
  await expect(page.locator(".now-playing")).toContainText("Your choice:");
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
  await expect(page.locator(".settings-summary")).toContainText("inversions");
  await page.getByRole("radio", { name: "Triads" }).check();
  await expect(inversions).toHaveCount(3);
  await page.reload();
  await expect(page.locator(".settings-summary")).toContainText("inversions");
});
