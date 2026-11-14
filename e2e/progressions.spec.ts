import { expect, test, type Page } from "@playwright/test";

/**
 * The chord-progressions exercise (#164). Each test gives the page the
 * same "random" numbers on every load, from a fixed seed.
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    let seed = 164;
    Math.random = () => {
      seed = (seed * 1664525 + 1013904223) % 2 ** 32;
      return seed / 2 ** 32;
    };
  });
});

const answers = (page: Page) =>
  page.getByRole("group", { name: "Answers" }).getByRole("button");

const slots = (page: Page) =>
  page.getByRole("list", { name: "The progression" }).locator(".slot");

async function openSettings(page: Page) {
  const settings = page.locator("details.settings");
  if ((await settings.getAttribute("open")) === null) {
    await settings.locator("summary").click();
  }
}

/** Plays the question and waits until the answers are in. */
async function playQuestion(page: Page) {
  await page.getByRole("button", { name: /^(Play|Replay)$/ }).click();
  await expect(answers(page).first()).toBeEnabled();
}

test("the start page links to Chord progressions", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Chord progressions/ }).click();
  await expect(
    page.getByRole("heading", { name: "Chord progressions" }),
  ).toBeVisible();
  await expect(page).toHaveTitle("Chord progressions · Great Ear");
});

test("a first visit opens the course, introducing I, IV and V", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/#/progressions");
  await expect(page.locator(".level-line")).toHaveText("Level 1 of 1 · Major");
  const step = page.locator(".step-line p");
  await expect(step).toHaveText("Step 1 of 5 · 3 chords");
  await expect(answers(page)).toHaveText(["I", "IV", "V"]);
  await expect(slots(page)).toHaveText(["I", "", ""]);
  await expect(answers(page).first()).toBeDisabled();
  await expect(page.getByText(/^New: I, IV and V/)).toBeVisible();
  // The first Play introduces the chords, naming each; the answers wait.
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.locator(".now-playing")).toHaveText("I");
  await expect(answers(page).first()).toBeDisabled();
  await expect(page.locator(".now-playing")).toHaveText("IV");
  await expect(page.locator(".now-playing")).toHaveText("", {
    timeout: 15000,
  });
  // Then the question.
  await playQuestion(page);
  expect(errors).toEqual([]);
});

test("fills the slots in turn, takes one back, and marks each chord", async ({
  page,
}) => {
  await page.goto("/#/progressions");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.locator(".now-playing")).toHaveText("", {
    timeout: 15000,
  });
  await playQuestion(page);

  // Keys enter chords in the buttons' order; Backspace takes one back.
  await page.keyboard.press("2");
  await expect(slots(page)).toHaveText(["I", "IV", ""]);
  await page.keyboard.press("Backspace");
  await expect(slots(page)).toHaveText(["I", "", ""]);
  await answers(page).nth(2).click();
  await expect(slots(page)).toHaveText(["I", "V", ""]);
  await answers(page).nth(1).click();

  // Each chord is marked, and the result names the progression.
  const result = page.locator("p.correct, p.wrong");
  await expect(result).toHaveText(
    /^(Correct|Not quite).* in [A-G](♯|♭)? major: /u,
  );
  await expect(page.locator(".slots .mark")).toHaveCount(2);
  await expect(page.getByTestId("totals")).toContainText("2 chords named");

  // A chord can be heard again after the one before it.
  await page.getByRole("button", { name: /^Chord 2: / }).click();
  await expect(slots(page).nth(1)).toHaveClass(/sounding/);
});

test("compares a wrong answer with the progression", async ({ page }) => {
  await page.goto("/#/progressions");
  await openSettings(page);
  // Free practice starts from the course's chords: I, IV and V.
  await page.getByRole("radio", { name: "Free" }).check();
  await expect(answers(page)).toHaveText(["I", "IV", "V"]);
  await playQuestion(page);
  // Naming every chord I can't all be right: I is never struck three times.
  for (let i = 0; i < 2; i++) await page.keyboard.press("1");
  await expect(page.locator("p.wrong")).toBeVisible();
  await expect(page.locator(".slots .mark").first()).toBeVisible();
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(page.locator(".now-playing")).toHaveText("Your answer");
  await expect(page.locator(".now-playing")).toHaveText("The progression", {
    timeout: 10000,
  });
});

test("greys out what can't make a progression, and saves settings", async ({
  page,
}) => {
  await page.goto("/#/progressions");
  await openSettings(page);
  await page.getByRole("radio", { name: "Free" }).check();
  const chip = (name: string) =>
    page
      .getByRole("group", { name: "Practise" })
      .getByRole("checkbox", { name, exact: true });
  await expect(chip("I")).toBeDisabled();
  // Down to I, iii and vi: 5 chords can't be chosen, nor vi alone with I.
  for (const name of ["iii", "vi"]) await chip(name).check();
  for (const name of ["IV", "V"]) await chip(name).uncheck();
  await expect(answers(page)).toHaveText(["I", "iii", "vi"]);
  await expect(page.getByRole("radio", { name: "4 chords" })).toBeEnabled();
  await expect(page.getByRole("radio", { name: "5 chords" })).toBeDisabled();
  await expect(chip("iii")).toBeDisabled();
  await expect(page.getByText(/^Greyed out/)).toBeVisible();
  await page.reload();
  await expect(answers(page)).toHaveText(["I", "iii", "vi"]);
  await expect(page.locator(".settings-summary")).toContainText("3 chords");
});

test("fits a 360 px screen with six chords and seven answers", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/#/progressions");
  await openSettings(page);
  await page.getByRole("radio", { name: "Free" }).check();
  for (const name of ["ii", "iii", "vi", "vii°"]) {
    await page
      .getByRole("group", { name: "Practise" })
      .getByRole("checkbox", { name, exact: true })
      .check();
  }
  await page.getByRole("radio", { name: "6 chords" }).check();
  await expect(answers(page)).toHaveCount(7);
  await expect(slots(page)).toHaveCount(6);
  await playQuestion(page);
  for (let i = 0; i < 5; i++) await page.keyboard.press("2");
  await expect(page.locator("p.correct, p.wrong")).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
