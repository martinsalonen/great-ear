import { expect, test } from "@playwright/test";
import * as find from "./find";

/**
 * After a rollback, or with an older offline copy, the app can find a save
 * from a newer version that it can't read. It must still be there when the
 * newer version is back.
 */
const exercises = [
  { route: "intervals", newer: 2 },
  { route: "degrees", newer: 2 },
  { route: "chords", newer: 2 },
  { route: "progressions", newer: 3 },
];

for (const { route, newer } of exercises) {
  test(`practising ${route} leaves a newer version's save alone`, async ({
    page,
  }) => {
    const key = `ear-trainer:${route}`;
    const save = JSON.stringify({ version: newer, somethingNew: [1, 2, 3] });
    const stored = () =>
      page.evaluate((name) => localStorage.getItem(name), key);
    const totals = page.getByTestId("totals");
    const none = /^0 (answered|chords named)/;

    await page.goto("/");
    await page.evaluate(([name, data]) => localStorage.setItem(name, data), [
      key,
      save,
    ] as const);
    await page.goto(`/#/${route}`);
    await expect(totals).toHaveText(none);

    // Free practice starts with a question, not with new sounds to learn.
    if ((await find.settingsPanel(page).getAttribute("open")) === null) {
      await find.settingsSummary(page).click();
    }
    await page.getByText("Free", { exact: true }).click();
    await page.getByRole("button", { name: /^Play( question)?$/ }).click();
    const answer = page
      .getByRole("group", { name: "Answers" })
      .getByRole("button")
      .first();
    await expect(answer).toBeEnabled();
    await expect(async () => {
      // A progression takes an answer for each of its chords.
      if (await answer.isEnabled()) await answer.click();
      await expect(totals).not.toHaveText(none, { timeout: 200 });
    }).toPass();
    expect(await stored()).toBe(save);

    // The next visit finds it too.
    await page.reload();
    await expect(totals).toHaveText(none);
    expect(await stored()).toBe(save);

    // Without such a save, it's saved as usual.
    await page.evaluate((name) => localStorage.removeItem(name), key);
    await page.reload();
    await expect(totals).toBeVisible();
    await expect.poll(stored).toContain(`"version":${newer - 1}`);
  });
}
