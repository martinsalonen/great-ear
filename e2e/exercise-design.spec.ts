import { expect, test, type Page } from "@playwright/test";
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

const exercises = [
  "intervals",
  "chords",
  "degrees",
  "progressions",
  "melodies",
];

// Use the wide CI font for these measurements on macOS too.
async function openExercise(page: Page, path: string) {
  for (const file of ["DejaVuSans.ttf", "DejaVuSans-Bold.ttf"]) {
    await page.route("**/" + file, (route) =>
      route.fulfill({ path: "e2e/fonts/" + file }),
    );
  }
  await page.goto("/" + path);
  await page.evaluate(async () => {
    for (const [name, weight] of [
      ["DejaVuSans", "400"],
      ["DejaVuSans-Bold", "700"],
    ] as const) {
      const face = new FontFace("Wide", "url(/" + name + ".ttf)", { weight });
      document.fonts.add(await face.load());
    }
    document.documentElement.style.fontFamily = "Wide";
  });
}

// The browser's text setting also scales rem breakpoints in media queries.
async function textSize(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return async (standard: number) => {
    await cdp.send("Page.setFontSizes", { fontSizes: { standard } });
    await expect(page.locator("html")).toHaveCSS("font-size", standard + "px");
  };
}

for (const size of [24, 32]) {
  test(`all exercises and open settings fit a 360px phone with ${size}px text`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const setSize = await textSize(page);
    for (const path of exercises) {
      await openExercise(page, path);
      await setSize(size);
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

// One wrong answer per exercise. Reuse it across sizes so that the
// comparison rows and the listening tools are identical in each layout.
for (const path of exercises) {
  test(`${path} keeps feedback clear and Next away from Replay after a mistake`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Math.random = () => 0.001;
    });
    await page.setViewportSize({ width: 360, height: 760 });
    await openExercise(page, path);
    const bar = find.actionBar(page);
    const play = bar.getByRole("button", { name: /^Play/ });
    const replay = bar.getByRole("button", { name: /^Replay/ });
    const next = bar.getByRole("button", { name: /^Next/ });
    const answers = page.getByRole("group", { name: "Answers" });
    const last = answers.getByRole("button").last();
    await play.tap();
    if (path === "chords" || path === "progressions") {
      // The first Play introduces the new chords.
      const intro = find.nowPlaying(page).and(page.getByRole("status"));
      await expect(intro).not.toHaveText("");
      await expect(intro).toHaveText("", { timeout: 15000 });
      await play.tap();
    }
    await expect(last).toBeEnabled({ timeout: 18000 });
    const sequence = path === "progressions" || path === "melodies";
    if (sequence) await last.tap();
    if (path === "melodies") await last.tap();

    const setSize = await textSize(page);
    const before = [];
    for (const [width, height, size] of [
      [360, 800, 24],
      [390, 844, 24],
      [360, 800, 32],
      [1280, 960, 16],
      [412, 835, 16],
      [480, 752, 16],
      [360, 800, 16],
      [360, 780, 16],
      [360, 832, 16],
      [390, 844, 16],
      [430, 760, 16],
      [360, 752, 16],
      [360, 760, 16],
    ] as const) {
      await page.setViewportSize({ width, height });
      await setSize(size);
      // With enlarged text the heading and course scroll away first.
      // At 200% the piano scrolls with the page below the answer cards.
      const start = size === 32 && !sequence ? answers : find.resultSlot(page);
      const y =
        size === 16
          ? 0
          : await start.evaluate((el) =>
              Math.floor(el.getBoundingClientRect().top + scrollY),
            );
      await page.evaluate((y) => window.scrollTo(0, y), y);
      await expect(replay).toBeInViewport({ ratio: 1 });
      before.push({
        width,
        height,
        size,
        y,
        button: (await replay.boundingBox())!,
      });
    }

    await last.tap();
    await expect(find.resultSlot(page).locator(".wrong")).toBeVisible();
    for (const { width, height, size, y, button } of before) {
      await test.step(`${width}×${height} with ${size}px text`, async () => {
        await page.setViewportSize({ width, height });
        await setSize(size);
        // Use the same scroll position, without scrolling feedback into view.
        await page.evaluate((y) => window.scrollTo(0, y), y);
        await expect(next).toBeInViewport({ ratio: 1 });
        const top = (await bar.boundingBox())!.y;
        const cards = (await answers.boundingBox())!;
        expect(cards.y).toBeGreaterThanOrEqual(0);
        expect(cards.y + cards.height).toBeLessThanOrEqual(top);
        if (sequence) {
          const lists = page.getByRole("list", {
            name: /Your answer|The progression|Melody/,
          });
          await expect(lists).toHaveCount(2);
          for (const list of await lists.all()) {
            await expect(list).toBeInViewport({ ratio: 1 });
            const row = (await list.boundingBox())!;
            expect(row.y + row.height).toBeLessThanOrEqual(top);
          }
        }
        const covered = await next.evaluate(
          (el, old) =>
            el.contains(
              document.elementFromPoint(
                old.x + old.width / 2,
                old.y + old.height / 2,
              ),
            ),
          button,
        );
        expect(covered).toBe(false);
        expect((await replay.boundingBox())!.y).toBeCloseTo(button.y, 0);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth,
          ),
        ).toBe(0);
      });
    }
    // At 200% on the narrowest phones the site links and the controls
    // may both need another line. Neither should widen the page.
    await page.setViewportSize({ width: 320, height: 760 });
    await setSize(32);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
  });
}
