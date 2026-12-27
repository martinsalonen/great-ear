import { expect, test } from "@playwright/test";
import * as find from "./find";
import { chooseFree } from "./interval-panels";

for (const exercise of ["intervals", "degrees", "chords", "progressions"]) {
  test(`${exercise} keeps the same result status through answers and Next (#3, #63)`, async ({
    page,
  }) => {
    await page.goto("/#/" + exercise);
    if (exercise === "progressions") {
      // The comparison is shown in two rows here. Its full text should
      // still be available in the result's live region.
      await page.setViewportSize({ width: 360, height: 760 });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "20px";
      });
    }
    if (
      exercise === "intervals" ||
      exercise === "degrees" ||
      exercise === "chords"
    ) {
      await chooseFree(page);
    } else {
      await find.settingsSummary(page).click();
      await page.getByText("Free", { exact: true }).click();
      await find.settingsSummary(page).click();
    }
    const slot = find.resultSlot(page);
    const status = slot.locator("p[role=status]");
    await expect(status).toBeEmpty();
    const original = await status.elementHandle();
    await page
      .getByRole("button", {
        name: exercise === "chords" ? "Start quiz" : /^Play/,
      })
      .click();
    const first = (
      exercise === "degrees"
        ? find.degreeKeys(page)
        : page.getByRole("group", { name: "Answers" }).getByRole("button")
    ).first();
    for (let i = 0; i < 2; i++) {
      if (exercise === "degrees") await find.awaitDegrees(page);
      await expect(first).toBeEnabled();
      await page.keyboard.press(exercise === "intervals" ? "5" : "1");
      if (exercise === "progressions") await page.keyboard.press("1");
      await expect(find.result(slot)).toBeVisible();
      if (exercise === "progressions") {
        expect(await status.ariaSnapshot()).toContain(
          "Not quite: you named I – I – I; it was I –",
        );
      }
      await expect(slot.locator("[role=status] [role=status]")).toHaveCount(0);
      expect(
        await find
          .result(slot)
          .evaluate((el, before) => el === before, original),
      ).toBe(true);
      await page.getByRole("button", { name: /^Next/ }).click();
      await expect(status).toBeEmpty();
      expect(
        await status.evaluate((el, before) => el === before, original),
      ).toBe(true);
    }
  });
}
