import type { Locator, Page } from "@playwright/test";
import { expect } from "./clock";

export const settingsPanel = (page: Page) =>
  page.getByRole("dialog", { name: "Practice settings", exact: true });

export const statsPanel = (page: Page) =>
  page.getByRole("dialog", { name: "Your stats", exact: true });

export const coursePanel = (page: Page) =>
  page.getByRole("dialog", { name: "Your course", exact: true });

async function open(page: Page, name: string | RegExp, panel: Locator) {
  await page.getByRole("button", { name, exact: true }).click();
  await expect(panel).toBeVisible();
  // Playwright waits for a moving button to stop before it clicks. Skip to
  // the end of the panel's slide instead.
  await panel.evaluate((element) => {
    for (const animation of element.getAnimations()) animation.finish();
  });
  return panel;
}

export const openSettings = (page: Page) =>
  open(page, "Settings", settingsPanel(page));

export const openStats = (page: Page) =>
  open(page, "Your stats", statsPanel(page));

export const openCourse = (page: Page) =>
  open(page, /^(Your course,|Resume course$)/, coursePanel(page));

export async function applySettings(page: Page) {
  const panel = settingsPanel(page);
  await panel
    .getByRole("button", { name: "Apply changes", exact: true })
    .click();
  await expect(panel).toBeHidden();
}

export async function closePanel(page: Page) {
  const panel = page.getByRole("dialog");
  await panel.getByRole("button", { name: "Close", exact: true }).click();
  await expect(panel).toBeHidden();
}

export async function chooseFree(page: Page) {
  const panel = await openSettings(page);
  await panel.getByRole("radio", { name: "Free", exact: true }).check();
  await applySettings(page);
}

export async function expectTotals(page: Page, expected: string | RegExp) {
  const panel = await openStats(page);
  await expect(panel.getByTestId("totals")).toContainText(expected);
  await closePanel(page);
}
