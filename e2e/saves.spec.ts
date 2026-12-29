import { expect, test } from "./clock";
import * as find from "./find";
import {
  chooseFree,
  expectTotals,
  openStats,
  settingsPanel,
} from "./interval-panels";

/**
 * After a rollback, or with an older offline copy, the app can find a save
 * from a newer version that it can't read. It must still be there when the
 * newer version is back.
 */
const exercises = [
  { route: "intervals", newer: 3 },
  { route: "degrees", newer: 2 },
  { route: "chords", newer: 2 },
  { route: "progressions", newer: 4 },
];

for (const { route, newer } of exercises) {
  test(`practising ${route} leaves a newer version's save alone`, async ({
    page,
  }) => {
    const key = `great-ear:${route}`;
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
    await expectTotals(page, none);
    await chooseFree(page);
    await page
      .getByRole("button", {
        name:
          route === "chords" ? "Start quiz" : /^Play( question| progression)?$/,
      })
      .click();
    // The full cadence and note take 4.3 seconds after the piano loads.
    if (route === "degrees") await find.awaitDegrees(page);
    const answer = (
      route === "degrees"
        ? find.degreeKeys(page)
        : page.getByRole("group", { name: "Answers" }).getByRole("button")
    ).first();
    await expect(answer).toBeEnabled();
    await answer.click();
    if (route === "progressions") await answer.click();
    await expectTotals(
      page,
      route === "progressions" ? /^2 chords named/ : /^1 answered,/,
    );
    expect(await stored()).toBe(save);

    // The next visit finds it too.
    await page.reload();
    await expectTotals(page, none);
    expect(await stored()).toBe(save);

    // Without such a save, it's saved as usual.
    await page.evaluate((name) => localStorage.removeItem(name), key);
    await page.reload();
    await openStats(page);
    await expect(totals).toBeVisible();
    await expect.poll(stored).toContain(`"version":${newer - 1}`);
  });
}

test("what was saved under the app's old name is kept", async ({ page }) => {
  // A newer version's save, which the app never writes over, so what's
  // stored afterwards is exactly what was moved.
  const save = JSON.stringify({ version: 99, somethingNew: [1, 2, 3] });
  const stored = (name: string) =>
    page.evaluate((key) => localStorage.getItem(key), name);

  await page.goto("/");
  await page.evaluate((data) => {
    localStorage.clear();
    localStorage.setItem("ear-trainer:intervals", data);
    localStorage.setItem("ear-trainer:settings-open", "true");
  }, save);
  // The move happens as the app starts, so start it again.
  await page.reload();
  await page.goto("/#/intervals");

  await expect.poll(() => stored("great-ear:intervals")).toBe(save);
  expect(await stored("great-ear:settings-open")).toBe("true");
  expect(await stored("ear-trainer:intervals")).toBeNull();
  expect(await stored("ear-trainer:settings-open")).toBeNull();
  // The old name's "open" is kept but not followed: the app used to store it
  // without the learner opening the settings.
  await expect(settingsPanel(page)).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Settings", exact: true }),
  ).toBeVisible();
});
