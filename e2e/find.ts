import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

/*
 * How the browser tests find things on the quiz pages (#194). Most are
 * found as a person or a screen reader finds them: by role and name, or by
 * what they say. Then restyling a page, or renaming a CSS class, doesn't
 * break a test. A few things can only be told apart by their look; those
 * keep their CSS class, and say why.
 */

/**
 * The step line in progressive practice: "Step 1 of 6 · …", or "Major
 * complete" at the end of a level. It's one of several status
 * lines, told apart by its wording: the announcements around it start
 * with "New:" or "Level", or end in "!" or ".".
 */
export function stepLine(page: Page): Locator {
  return page
    .getByRole("status")
    .filter({ hasText: /^Step \d+ of \d+|^[^!.:]+ complete$/ });
}

/** The level line in progressive practice: "Level 1 of 3 · Major ascending". */
export function levelLine(page: Page): Locator {
  return page.getByText(/^Level \d+ of \d+ · /);
}

/**
 * The lines saying what the course brings next: "Next round: low octave" and
 * "Step 2 adds Major 3rd". A test that checks there are none must catch any
 * wording, so they're found by their class.
 */
export function courseNext(page: Page): Locator {
  return page.locator(".course-next p");
}

/** The result of an answer, right or wrong: "Correct: …" or "Not quite: …". */
export function result(within: Page | Locator): Locator {
  return within
    .getByRole("status")
    .filter({ hasText: /^(Correct|Not quite):/ });
}

/** The result of a right answer: "Correct: …". */
export function rightResult(within: Page | Locator): Locator {
  return within.getByRole("status").filter({ hasText: /^Correct:/ });
}

/** The result of a wrong answer: "Not quite: …". */
export function wrongResult(within: Page | Locator): Locator {
  return within.getByRole("status").filter({ hasText: /^Not quite:/ });
}

/**
 * The settings' summary line: "Settings Major (P5 P8) · octave 3 · …".
 * Playwright gives a <summary> no role, so it's found by its HTML element
 * and its first word. HTML elements, unlike classes, don't change when a
 * page is restyled.
 */
export function settingsSummary(page: Page): Locator {
  return page.locator("summary", { hasText: /^Settings\b/ });
}

/** The settings panel: the <details> that summary opens and closes. */
export function settingsPanel(page: Page): Locator {
  return page.locator("details", { has: settingsSummary(page) });
}

/**
 * The announcements: status lines saying what just changed, such as "New
 * root." or "New: Major 3rd". A test that checks nothing is announced must
 * catch any wording, so they're found by their class.
 */
export function announcements(within: Page | Locator): Locator {
  return within.locator(".announcement");
}

/**
 * The ladder bar, the row of bars showing progress through a level, found
 * by its test id. It's hidden from screen readers on purpose, as the step
 * line says the same in words, so the steps and drills in it, and whether
 * they're open or current, are found by their classes (decided on #194).
 */
export function ladderBar(page: Page): Locator {
  return page.getByTestId("ladder-bar");
}

/**
 * The line naming what's sounding. Its wording changes with what plays
 * ("Playing: …", "Your choice: …", or just "IV"), so only its class tells
 * it apart from the other status lines.
 */
export function nowPlaying(page: Page): Locator {
  return page.locator(".now-playing");
}

/**
 * The bar of buttons at the bottom of the screen. Layout tests check where
 * the bar itself sits; it has no name a person sees, so it's found by its
 * class (decided on #194).
 */
export function actionBar(page: Page): Locator {
  return page.locator(".action-bar, .degree-actions, .ch-controls");
}

/**
 * The space that holds the instructions before an answer and the result
 * after it, so the answers don't move. Layout tests check that space
 * itself; it has no name a person sees, so it's found by its class.
 */
export function resultSlot(page: Page): Locator {
  return page.locator(".result-slot, .degree-message, .ch-feedback");
}

/**
 * The piano keyboard that lights the keys sounding. As a picture it's
 * hidden from screen readers on purpose, as the "now playing" line says
 * the same, so it, its lit keys and its marks are found by their classes
 * (decided on #194). Once its keys can be played, they're buttons, found
 * by role (#31).
 */
export function keyboard(page: Page): Locator {
  return page.locator(".keyboard");
}

/** The names on the keyboard's lit keys. */
export function litKeyNames(page: Page): Locator {
  return keyboard(page).locator(".lit text");
}

// On Scale degrees the piano itself is the answer surface. Its two Dos
// count as one degree, and some drills use only a subset of its keys.
export function degreeKeys(page: Page) {
  return keyboard(page).locator("[role=button][data-degree]");
}
export async function awaitDegrees(page: Page) {
  await expect(
    page.getByText("Which note did you hear?", { exact: true }),
  ).toBeVisible({ timeout: 12000 });
}
export async function wrongDegree(page: Page) {
  await page.getByRole("button", { name: "Play question" }).click();
  await awaitDegrees(page);
  await page.keyboard.press("1");
  await expect(result(page)).toBeVisible();
  if (await rightResult(page).isVisible()) {
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await awaitDegrees(page);
    await page.keyboard.press("1");
  }
  await expect(wrongResult(page)).toBeVisible();
}
