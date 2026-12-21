import { expect, test } from "@playwright/test";
import * as find from "./find";

test.use({ hasTouch: true });

test("the opening pair fills the row and Replay stays put above Next", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/intervals");
  await find.settingsSummary(page).click();
  await page.getByRole("radio", { name: /Harmonic/ }).check();
  await find.settingsSummary(page).click();
  const answers = page.getByRole("group", { name: "Answers" });
  const fifth = answers.getByRole("button", {
    name: "Perfect 5th",
    exact: true,
  });
  const octave = answers.getByRole("button", { name: "Octave", exact: true });
  await expect(page.locator(".exercise-mode")).toHaveText("Harmonic");
  await expect(page.locator(".exercise-mode")).toBeVisible();
  await expect(fifth).toHaveAttribute("data-symbol", "P5");
  await expect(octave).toHaveAttribute("data-symbol", "P8");
  const bar = find.actionBar(page);
  await bar.getByRole("button", { name: "Play", exact: true }).click();
  await expect(fifth).toBeEnabled();
  await expect(find.keyboard(page)).toHaveCount(0);
  const replay = bar.getByRole("button", { name: "Replay" });
  const before = await replay.boundingBox();
  await fifth.click();
  const next = bar.getByRole("button", { name: "Next" });
  await expect(next).toBeVisible();
  expect((await replay.boundingBox())?.y).toBe(before?.y);
  expect((await next.boundingBox())?.width).toBe(
    (await bar.boundingBox())?.width,
  );
  expect((await next.boundingBox())!.y).toBeGreaterThan(
    before!.y + before!.height,
  );

  // With the play icons and marks in the cards, the pair should still
  // share the full width on desktop.
  await page.setViewportSize({ width: 1280, height: 960 });
  const row = (await answers.boundingBox())!;
  const last = (await octave.boundingBox())!;
  expect(last.x + last.width).toBeCloseTo(row.x + row.width, 0);
  expect(last.y).toBe((await fifth.boundingBox())?.y);
});

for (const size of [24, 32]) {
  test(`all exercises and open settings fit a 360px phone with ${size}px text`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    // Use the wide CI font for these measurements on macOS too.
    for (const file of ["DejaVuSans.ttf", "DejaVuSans-Bold.ttf"]) {
      await page.route("**/" + file, (route) =>
        route.fulfill({ path: "e2e/fonts/" + file }),
      );
    }
    for (const path of [
      "intervals",
      "chords",
      "degrees",
      "progressions",
      "melodies",
    ]) {
      await page.goto("/" + path);
      await page.evaluate(async (size) => {
        for (const [name, weight] of [
          ["DejaVuSans", "400"],
          ["DejaVuSans-Bold", "700"],
        ] as const) {
          const face = new FontFace("Wide", "url(/" + name + ".ttf)", {
            weight,
          });
          document.fonts.add(await face.load());
        }
        document.documentElement.style.fontFamily = "Wide";
        document.documentElement.style.fontSize = size + "px";
      }, size);
      const overflow = () =>
        page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect.soft(await overflow(), path).toBe(0);
      await page.locator("summary").click();
      expect.soft(await overflow(), path + " settings").toBe(0);
      const crowded = await page
        .locator("details label")
        .evaluateAll((labels) =>
          labels
            .filter((l) => l.scrollWidth > l.clientWidth + 1)
            .map((l) => l.textContent),
        );
      expect.soft(crowded, path).toEqual([]);
      if (path === "intervals") {
        await find.settingsSummary(page).click();
        const bar = find.actionBar(page);
        await bar.getByRole("button", { name: "Play", exact: true }).click();
        const answer = page.getByRole("button", {
          name: "Perfect 5th",
          exact: true,
        });
        await expect(answer).toBeEnabled();
        await answer.click();
        const next = bar.getByRole("button", { name: "Next" });
        await expect(next).toBeVisible();
        expect(await overflow()).toBe(0);
        // A word can break across lines even when the button itself fits.
        const lines = await next.evaluate((button) => {
          const label = document.createRange();
          label.selectNodeContents(button.firstChild!);
          return label.getClientRects().length;
        });
        expect(lines).toBe(1);
      }
    }
  });
}
