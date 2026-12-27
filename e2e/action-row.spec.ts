import { expect, test } from "@playwright/test";
import * as find from "./find";
import { chooseFree } from "./interval-panels";

test.describe("touch controls (#61)", () => {
  test.use({ hasTouch: true });
  for (const exercise of ["intervals", "degrees", "chords"]) {
    for (const [width, height, size] of [
      [360, 640, 16],
      [360, 760, 20],
      [390, 844, 20],
    ] as const) {
      test(`${exercise} keeps the action row and answers still at ${width}×${height}, ${size}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height });
        await page.goto(`/${exercise}`);
        await page.evaluate(
          (size) => (document.documentElement.style.fontSize = size + "px"),
          size,
        );
        await chooseFree(page);
        await page
          .getByRole("button", {
            name: exercise === "chords" ? "Start quiz" : /^Play/,
          })
          .click();
        const answers =
          exercise === "degrees"
            ? find.keyboard(page)
            : page.getByRole("group", { name: "Answers" });
        const replay = page.getByRole("button", { name: /^Replay/ });
        // After grading, Intervals and Chords put Next in Replay’s place.
        const positionControl =
          exercise !== "degrees"
            ? find
                .actionBar(page)
                .getByRole("button", { name: /^(Replay|Next)/ })
            : replay;
        await expect(replay).toBeVisible();
        if (exercise === "chords")
          await expect(answers.getByRole("button").first()).toBeEnabled();
        await page.evaluate(() => window.scrollTo(0, 0));
        const positions = async () => [
          (await answers.boundingBox())?.y,
          (await positionControl.boundingBox())?.y,
        ];
        const before = await positions();
        // Keyboard shortcuts avoid scrolling an answer into view.
        for (let tries = 0; ; tries++) {
          expect(tries).toBeLessThan(30);
          if (exercise === "degrees") await find.awaitDegrees(page);
          await page.keyboard.press(exercise === "intervals" ? "5" : "1");
          await expect(find.result(page)).toBeVisible();
          if (exercise !== "degrees") {
            await expect(positionControl).toHaveAccessibleName("Next");
            await expect(replay).toHaveCount(0);
          }
          expect(await positions()).toEqual(before);
          const wrong = await find.wrongResult(page).isVisible();
          await page.keyboard.press("Space");
          await expect(find.result(page)).toBeHidden();
          await expect(replay).toBeVisible();
          if (exercise === "chords")
            await expect(answers.getByRole("button").first()).toBeEnabled();
          expect(await positions()).toEqual(before);
          if (wrong) break;
        }
      });
    }
  }
});
