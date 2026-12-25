import { expect, test, type Page } from "@playwright/test";
import * as find from "./find";

const saved = (page: Page) =>
  page.evaluate(() => localStorage.getItem("great-ear:intervals"));
const labels = (page: Page) =>
  page.getByRole("button", { name: "Note labels" });
const examples = (page: Page) => page.getByRole("group", { name: "Examples" });
const learn = (page: Page) =>
  page.getByRole("button", { name: "Hear an example" });
const answers = (page: Page) => page.getByRole("group", { name: "Answers" });

test("an optional example uses its own piano and never scores or reveals the question", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Math.random = () => 0.001;
  });
  await page.goto("/intervals");
  await expect(answers(page).getByRole("button").first()).toBeDisabled();
  const before = await saved(page);
  await learn(page).click();
  const piano = page.getByRole("group", { name: "Piano" });
  await expect(piano).toBeVisible();
  await expect(piano.locator(".reference[data-midi]")).toHaveAccessibleName(
    "F♯3",
  );
  await examples(page).getByRole("button", { name: "Octave" }).click();
  await expect(page.locator(".interval-readout")).toContainText("12 semitones");
  await piano.getByRole("button", { name: "G3", exact: true }).click();
  await expect(find.nowPlaying(page)).toHaveText("Playing: G3");
  await page.keyboard.press("Digit5");
  await expect(page.locator(".interval-readout")).toContainText("7 semitones");
  await page.getByRole("button", { name: "Start quiz" }).click();
  await expect(answers(page).getByRole("button").first()).toBeEnabled();
  await expect(find.keyboard(page)).toHaveCount(0);
  await expect(page.locator(".interval-readout")).toHaveCount(0);
  await expect(page.getByTestId("totals")).toContainText("0 answered");
  expect(await saved(page)).toBe(before);
  await page.keyboard.press("Digit5");
  await expect(find.rightResult(page)).toContainText("C3 ↑ G3");
});

test("starting the question during sample loading discards all example cues", async ({
  page,
}) => {
  let resume!: () => void;
  const wait = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route("**/*.mp3", async (route) => {
    await wait;
    await route.continue();
  });
  await page.goto("/intervals");
  await learn(page).click();
  await expect(page.getByText("Loading piano…")).toBeVisible();
  await page.getByRole("button", { name: "Start quiz" }).click();
  await expect(answers(page).getByRole("button").first()).toBeDisabled();
  resume();
  await expect(answers(page).getByRole("button").first()).toBeEnabled();
  await expect(find.keyboard(page)).toHaveCount(0);
  await expect(page.getByTestId("totals")).toContainText("0 answered");
});

test("a mistake stays marked while comparing and changing labels, then the preference survives a reload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Math.random = () => 0.001;
  });
  await page.goto("/intervals");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await labels(page).click();
  await page.keyboard.press("Digit8");
  await expect(find.keyboard(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(labels(page)).toBeFocused();
  await answers(page).getByRole("button", { name: "Octave" }).click();
  const before = await saved(page);
  const piano = find.keyboard(page);
  const position = await piano.boundingBox();
  const correct = piano.locator("[data-midi].target");
  const mistake = piano.locator("[data-midi].mistake");
  await expect(correct).toHaveAccessibleDescription("Correct answer So 5");
  await expect(mistake).toHaveAccessibleDescription("Your answer Do 8");
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(find.nowPlaying(page)).toContainText("your choice");
  await expect(correct).toBeVisible();
  await expect(mistake).toBeVisible();
  for (const [mode, description] of [
    ["Solfège", "Your answer Do"],
    ["Numbers", "Your answer 8"],
  ] as const) {
    await labels(page).click();
    await page.getByRole("dialog").getByRole("button", { name: mode }).click();
    await expect(labels(page)).toBeFocused();
    await expect(mistake).toHaveAccessibleDescription(description);
    expect(await piano.boundingBox()).toEqual(position);
    expect(await saved(page)).toBe(before);
  }
  await page.reload();
  await labels(page).click();
  await expect(page.getByRole("button", { name: "Numbers" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("totals")).toContainText("1 answered");
});

test("a descending example counts from the lower note and changing settings ends it", async ({
  page,
}) => {
  await page.goto("/intervals");
  await find.settingsSummary(page).click();
  await page.getByRole("radio", { name: "Descending" }).check();
  await find.settingsSummary(page).click();
  await learn(page).click();
  await expect(find.nowPlaying(page)).toContainText("↓");
  const root = find.keyboard(page).locator("[data-midi].reference");
  await expect(root).toHaveAccessibleDescription("Lower note Do 1");
  await find.settingsSummary(page).click();
  await page.getByRole("radio", { name: "Ascending" }).check();
  await expect(find.keyboard(page)).toHaveCount(0);
  await expect(answers(page).getByRole("button").first()).toBeDisabled();
});

test("keyboard users can replay an example without starting the quiz", async ({
  page,
}) => {
  await page.goto("/intervals");
  await learn(page).focus();
  await page.keyboard.press("Enter");
  const fifth = examples(page).getByRole("button", { name: "Perfect 5th" });
  await expect(fifth).toBeFocused();
  await page.keyboard.press("Space");
  await expect(fifth).toBeFocused();
  await expect(page.getByRole("button", { name: "Start quiz" })).toBeVisible();
  await expect(page.getByTestId("totals")).toContainText("0 answered");
});

for (const width of [390, 1280]) {
  test(`the harmonic preview keeps Start questions at the same height as Play and Replay at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 920 });
    await page.goto("/intervals");
    await find.settingsSummary(page).click();
    await page.getByRole("radio", { name: /Harmonic/ }).check();
    await find.settingsSummary(page).click();
    const control = (name: string) =>
      find.actionBar(page).getByRole("button", { name, exact: true });
    const position = (name: string) =>
      control(name).evaluate((el) => el.getBoundingClientRect().y);
    const start = await position("Play");
    await control("Play").click();
    expect(await position("Start questions")).toBeCloseTo(start, 0);
    await control("Start questions").click({ position: { x: 32, y: 20 } });
    await expect(control("Replay")).toBeVisible();
    expect(await position("Replay")).toBeCloseTo(start, 0);
  });
}
