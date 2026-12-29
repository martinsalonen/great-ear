import { expect, test } from "./clock";
import * as find from "./find";
import { chooseFree, openSettings, applySettings } from "./interval-panels";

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
    await chooseFree(page);
    const answer = (
      exercise === "degrees"
        ? find.degreeKeys(page)
        : page.getByRole("group", { name: "Answers" }).getByRole("button")
    ).first();
    const bar = find.actionBar(page).getByRole("button");
    await page
      .getByRole("button", {
        name: exercise === "chords" ? "Start quiz" : /^Play/,
      })
      .click();

    await expect(async () => {
      const next = page.getByRole("button", { name: /^Next/ });
      if (await next.isVisible()) await next.click();
      await expect(answer).toBeEnabled({ timeout: 12000 });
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

// The live status carries the full sentence. The visible verdict, pitch
// readout and piano must fit the space reserved before answering.
test("intervals keeps room for long results at 360px with 20px text (#62)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.addInitScript(() => {
    Math.random = () => 0.9;
    localStorage.setItem(
      "great-ear:intervals",
      JSON.stringify({
        version: 2,
        settings: {
          progressive: false,
          key: { root: "Db", octave: 4 },
          intervals: ["4P", "5P"],
        },
      }),
    );
  });
  await page.goto("/intervals");
  await page.evaluate(() => (document.documentElement.style.fontSize = "20px"));
  await page.getByRole("button", { name: "Play", exact: true }).click();
  const answers = page.getByRole("group", { name: "Answers" });
  const fourth = answers.getByRole("button", {
    name: "Perfect 4th",
    exact: true,
  });
  await expect(fourth).toBeEnabled();
  const top = () =>
    answers.evaluate((el) => el.getBoundingClientRect().top + scrollY);
  const before = await top();
  await fourth.click();
  await expect(find.wrongResult(page)).toHaveText(
    "Not quite: it was Perfect 5th (D♭4 ↑ A♭4). You chose Perfect 4th.",
  );
  const readout = page.locator(".interval-readout");
  await expect(readout).toContainText("D♭4");
  await expect(readout).toContainText("A♭4");
  await expect(page.locator(".verdict")).toBeVisible();
  expect(await top()).toBeCloseTo(before, 0);
  const piano = (await find.keyboard(page).boundingBox())!;
  expect(piano.y + piano.height).toBeLessThanOrEqual(
    (await answers.boundingBox())!.y,
  );
});

// Chords tests the real long answers in chords.spec.ts. Here the result
// slot itself displays the full scale-degree explanation.
test("degrees keeps room for long results at 360px with 20px text (#62)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/degrees");
  await page.evaluate(() => (document.documentElement.style.fontSize = "20px"));
  await chooseFree(page);
  await page.getByRole("button", { name: /^Play/ }).click();
  await expect(page.getByRole("button", { name: /^Replay/ })).toBeVisible();
  await find.awaitDegrees(page);
  const slot = find.resultSlot(page);
  const before = (await slot.boundingBox())!.height;
  await page.keyboard.press("1");
  await expect(find.result(page)).toBeVisible();
  await find.result(page).evaluate((p) => {
    p.textContent =
      "Not quite: it was ♭5 se (B𝄫 in E♭ major). You chose ♯4 fi. Path to do: se → fa → mi → re → do.";
  });
  expect((await slot.boundingBox())!.height).toEqual(before);
});

for (const length of [3, 4, 5, 6]) {
  test(`progressions keeps the answers still when comparing ${length} chords (#62)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    await page.goto("/progressions");
    await page.evaluate(
      () => (document.documentElement.style.fontSize = "20px"),
    );
    await openSettings(page);
    await page.getByText("Free", { exact: true }).click();
    await page.getByRole("radio", { name: "Minor" }).check();
    await page.getByRole("radio", { name: length + " chords" }).check();
    await applySettings(page);
    await page
      .getByRole("button", { name: "Play progression", exact: true })
      .click();
    await expect(page.getByRole("button", { name: "Replay" })).toBeVisible();
    const answers = page.getByRole("group", { name: "Answers" });
    const top = () =>
      answers.evaluate((el) => el.getBoundingClientRect().top + scrollY);
    const before = await top();
    for (let i = 1; i < length; i++) await page.keyboard.press("1");
    await expect(find.wrongResult(page)).toContainText("you named");
    await expect(
      page.getByRole("list", { name: "The progression" }),
    ).toBeVisible();
    const picks = page.getByRole("list", { name: "Your answer" });
    const picksTop = () =>
      picks.evaluate((el) => el.getBoundingClientRect().top + scrollY);
    const graded = await picksTop();
    await page
      .getByRole("button", { name: "Your answer", exact: true })
      .click();
    expect(await picksTop()).toBeCloseTo(graded, 0);
    await page.getByRole("button", { name: "Original" }).click();
    expect(await picksTop()).toBeCloseTo(graded, 0);
    // A transient two-line prompt can move the hand before Playwright
    // measures it. Capture the first layout as well as the settled one.
    const firstLayout = await page.evaluateHandle(() => {
      const first: { top?: number } = {};
      new MutationObserver((_, observer) => {
        const hand = document.querySelector(".pg-hand");
        if (!hand) return;
        first.top = hand.getBoundingClientRect().top + scrollY;
        observer.disconnect();
      }).observe(document.body, { childList: true, subtree: true });
      return first;
    });
    await page.keyboard.press("Space");
    await expect(find.result(page)).toBeHidden();
    expect(await top()).toBeCloseTo(before, 0);
    expect(await firstLayout.evaluate((first) => first.top)).toBeCloseTo(
      before,
      0,
    );
  });
}

for (const width of [320, 360]) {
  test(`long progressions leave no extra gap at ${width}px with default text (#62)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 760 });
    await page.goto("/progressions");
    await openSettings(page);
    await page.getByText("Free", { exact: true }).click();
    await page.getByRole("radio", { name: "Minor" }).check();
    await applySettings(page);

    const height = () =>
      page
        .locator(".pg-prompt")
        .evaluate((slot) => slot.getBoundingClientRect().height);
    const threeChords = await height();
    for (const length of [5, 6]) {
      await openSettings(page);
      await page.getByRole("radio", { name: length + " chords" }).check();
      await applySettings(page);
      expect(await height()).toBe(threeChords);
    }
  });
}

test("progressions keeps length and practice labels inside the settings panel at double text size", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32 } });
  await page.goto("/progressions");
  const panel = await openSettings(page);
  await panel.getByRole("radio", { name: "Free" }).check();
  await expect(panel.getByRole("radio", { name: /chords$/ })).toHaveCount(4);
  const clipped = await panel
    .locator("label")
    .evaluateAll((labels) =>
      labels
        .filter((l) => l.scrollWidth > l.clientWidth + 1)
        .map((l) => l.textContent),
    );
  expect(clipped).toEqual([]);
  await panel.getByRole("radio", { name: "4 chords" }).check();
  await applySettings(page);
  await expect(
    page.getByRole("list", { name: "Your answer" }).getByRole("listitem"),
  ).toHaveCount(4);
});
