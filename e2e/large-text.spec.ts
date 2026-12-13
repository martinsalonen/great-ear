import { expect, test } from "@playwright/test";
import * as find from "./find";

/**
 * After an answer, the page is no wider than a narrow phone with text at
 * 150%, and every button is on the screen (#26). A wrong answer has the most
 * buttons; the question is drawn, so it guesses until one is wrong, and
 * checks the right ones on the way.
 */
for (const exercise of ["intervals", "degrees", "chords", "progressions"]) {
  test(`${exercise} fits a 360 px screen with larger text after an answer`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    await page.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        document.documentElement.style.fontSize = "24px";
      });
    });
    await page.goto(`/#/${exercise}`);
    await find.settingsSummary(page).click();
    await page.getByText("Free", { exact: true }).click();
    await find.settingsSummary(page).click();
    const answer = page
      .getByRole("group", { name: "Answers" })
      .getByRole("button")
      .first();
    const bar = find.actionBar(page).getByRole("button");
    await page.getByRole("button", { name: /^Play/ }).click();

    await expect(async () => {
      const next = page.getByRole("button", { name: /^Next/ });
      if (await next.isVisible()) await next.click();
      await answer.click({ timeout: 1000 });
      if (exercise === "progressions") await answer.click({ timeout: 1000 });
      await expect(find.result(page)).toBeVisible({ timeout: 1000 });
      await expect(next).toBeVisible({ timeout: 1000 });

      const width = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      const buttons = await bar.evaluateAll((all) =>
        all.map((button) => button.getBoundingClientRect().right),
      );
      expect.soft(width).toBeLessThanOrEqual(360);
      for (const right of buttons) expect.soft(right).toBeLessThanOrEqual(360);
      await expect(find.wrongResult(page)).toBeVisible({ timeout: 100 });
    }).toPass({ intervals: [0] });
  });
}
