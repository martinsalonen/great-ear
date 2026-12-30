import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./clock";
import * as find from "./find";
import { applySettings, closePanel, openSettings } from "./interval-panels";

test.use({ hasTouch: true });

async function checkCompareRow(bar: Locator) {
  const compare = bar.getByRole("button", { name: "Compare", exact: true });
  const next = bar.getByRole("button", { name: /^Next/ });
  const left = (await compare.boundingBox())!;
  const right = (await next.boundingBox())!;
  expect(left.y).toBeCloseTo(right.y, 0);
  expect(left.height).toBeCloseTo(right.height, 0);
  expect(left.x + left.width).toBeLessThan(right.x);
  expect(right.width).toBeGreaterThan(left.width);
  const row = (await bar.boundingBox())!;
  expect(right.x + right.width).toBeCloseTo(row.x + row.width, 0);
  for (const control of await bar.getByRole("button").all()) {
    const box = (await control.boundingBox())!;
    expect(
      await control.evaluate((el) => el.scrollHeight - el.clientHeight),
    ).toBeLessThanOrEqual(1);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(
      await control.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
  }
}

test("the opening pair fills the row and Compare sits beside Next", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Math.random = () => 0.001;
  });
  await page.goto("/intervals");
  const settings = await openSettings(page);
  await settings.getByRole("radio", { name: /Harmonic/ }).check();
  await applySettings(page);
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
  await expect(page.getByRole("group", { name: "Examples" })).toBeVisible();
  await expect(answers).toHaveCount(0);
  await bar.getByRole("button", { name: "Start questions" }).click();
  await expect(fifth).toBeEnabled();
  await expect(find.keyboard(page)).toHaveCount(0);
  const replay = bar.getByRole("button", { name: "Replay" });
  const before = await replay.boundingBox();
  await octave.click();
  const next = bar.getByRole("button", { name: "Next" });
  await expect(next).toBeVisible();
  await expect(replay).toHaveCount(0);
  await checkCompareRow(bar);
  const split = bar.getByRole("button", { name: "Split" });
  expect((await split.locator("..").boundingBox())!.y).toBeCloseTo(
    before!.y,
    0,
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
  await checkCompareRow(bar);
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

test("Musical memory and its step fit one line with the wide CI font", async ({
  page,
}) => {
  // Practice includes a chevron that takes more room than the opening example.
  await page.addInitScript(() => {
    localStorage.setItem(
      "great-ear:musical-memory",
      JSON.stringify({
        version: 1,
        progress: {
          drill: 4,
          points: 2,
          example: false,
          answered: 2,
          correct: 2,
        },
      }),
    );
  });
  await openExercise(page, "musical-memory");
  const heading = page.getByRole("heading", {
    name: "Musical memory",
    exact: true,
  });
  const step = page.getByRole("button", { name: /^Your course, Step 3 of 3/ });
  await expect(step).toContainText("›");
  for (const [width, height] of [
    [360, 800],
    [320, 568],
    [351, 800],
    [390, 844],
    [568, 320],
    [575, 375],
    [600, 375],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const control of [heading, step]) {
      const { lines, overflow } = await control.evaluate((el) => {
        // Count distinct line tops. The font's glyph boxes overlap between lines.
        const range = document.createRange();
        range.selectNodeContents(el);
        const tops = Array.from(range.getClientRects(), (rect) =>
          Math.round(rect.top),
        );
        return {
          lines: new Set(tops).size,
          overflow: el.scrollWidth - el.clientWidth,
        };
      });
      const label = width + "px · " + (await control.innerText());
      expect(lines, label).toBe(1);
      expect(overflow, label).toBe(0);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }
});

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
    for (const path of [...exercises, "musical-memory"]) {
      await openExercise(page, path);
      await setSize(size);
      const overflow = () =>
        page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect.soft(await overflow(), path).toBe(0);
      const panel = await openSettings(page);
      expect.soft(await overflow(), path + " settings").toBe(0);
      {
        expect
          .soft(
            await panel.evaluate((el) => el.scrollWidth - el.clientWidth),
            path,
          )
          .toBe(0);
      }
      const crowded = await panel
        .locator("label, button")
        .evaluateAll((labels) =>
          labels
            .filter((l) => l.scrollWidth > l.clientWidth + 1)
            .map((l) => l.textContent),
        );
      expect.soft(crowded, path).toEqual([]);
      await closePanel(page);
      if (path === "intervals") {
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

async function tapDegree(page: Page, correct: boolean) {
  const rect = (await find
    .keyboard(page)
    .locator('[data-midi][data-degree="' + (correct ? 1 : 5) + '"]')
    .first()
    .boundingBox())!;
  await page.touchscreen.tap(
    rect.x + rect.width / 2,
    rect.y + rect.height * 0.8,
  );
}
async function playOpeningQuestion(page: Page, path: string) {
  const play = find
    .actionBar(page)
    .getByRole("button", { name: /^(Play|Start quiz)/ });
  await play.tap();
  if (path === "progressions") {
    // The first Play introduces the new chords.
    const intro = find.nowPlaying(page).and(page.getByRole("status"));
    await expect(intro).not.toHaveText("");
    await expect(intro).toHaveText("", { timeout: 15000 });
    await play.tap();
    // The cards are never disabled: before the question they only play.
    await expect(
      find.actionBar(page).getByRole("button", { name: "Replay", exact: true }),
    ).toBeVisible({ timeout: 18000 });
  }
  if (path === "degrees") {
    await find.awaitDegrees(page);
    return find.keyboard(page);
  }
  if (path === "melodies") {
    await expect(
      page.getByRole("button", { name: "3 mi", exact: true }),
    ).toBeEnabled({ timeout: 18000 });
    return find.keyboard(page);
  }
  const answers = page.getByRole("group", { name: "Answers" });
  await expect(answers.getByRole("button").last()).toBeEnabled({
    timeout: 18000,
  });
  return answers;
}

function coversCenter(
  button: Element,
  old: { x: number; y: number; width: number; height: number },
) {
  return button.contains(
    document.elementFromPoint(old.x + old.width / 2, old.y + old.height / 2),
  );
}

// Chrome can activate Next on a tap in the gap between buttons, even
// when elementFromPoint finds neither button. Try the tap for real.
for (const [path, correct] of [
  ["intervals", true],
  ["intervals", false],
  ["degrees", false],
] as const) {
  for (const size of [16, 24]) {
    test(`${path} keeps ${correct ? "correct" : "incorrect"} feedback when tapping Replay's old centre with ${size}px text`, async ({
      page,
    }) => {
      await page.addInitScript(() => {
        Math.random = () => 0.001;
      });
      await page.setViewportSize({ width: 360, height: 800 });
      await openExercise(page, path);
      const setSize = await textSize(page);
      await setSize(size);
      const answers = (await playOpeningQuestion(page, path)).getByRole(
        "button",
      );
      if (size === 24) {
        // A prompt near the top can become the browser's scroll anchor.
        const prompt =
          path === "intervals"
            ? page.locator(".practice-display")
            : find.resultSlot(page);
        await prompt.evaluate((el) => el.scrollIntoView());
      }
      const bar = find.actionBar(page);
      const replay = bar.getByRole("button", { name: /^Replay/ });
      await expect(replay).toBeInViewport({ ratio: 1 });
      const old = (await replay.boundingBox())!;
      const y = await page.evaluate(() => scrollY);
      if (path === "degrees") await tapDegree(page, false);
      else await (correct ? answers.first() : answers.last()).tap();
      const feedback = correct
        ? find.rightResult(page)
        : find.wrongResult(page);
      // Not expect, which may wind the clock on: this tap is a quick one.
      await feedback.waitFor({ timeout: 5000 });
      await bar
        .getByRole("button", { name: /^Next/ })
        .waitFor({ timeout: 5000 });
      await page.touchscreen.tap(old.x + old.width / 2, old.y + old.height / 2);
      await expect(feedback).toBeVisible();
      expect(await page.evaluate(() => scrollY)).toBe(y);
      if (path === "intervals") {
        await expect(replay).toHaveCount(0);
        const next = bar.getByRole("button", { name: "Next" });
        if (!correct) {
          // A legacy touch click can arrive as a MouseEvent without pointerType.
          await next.evaluate((el) =>
            el.dispatchEvent(
              new MouseEvent("click", { bubbles: true, detail: 1 }),
            ),
          );
          await expect(feedback).toBeVisible();
          await checkCompareRow(bar);
          await page.clock.runFor(400);
          await next.tap();
          await expect(feedback).toHaveCount(0);
          return;
        }
        expect(await next.evaluate(coversCenter, old)).toBe(false);
        // Wait for the landing note to finish so its caption can't be
        // mistaken for playback from tapping the answer.
        await expect(find.nowPlaying(page)).toHaveText("");
        await answers.first().tap();
        await expect(find.nowPlaying(page)).toContainText("the one asked");
        await expect(feedback).toBeVisible();
      } else {
        expect(await replay.evaluate(coversCenter, old)).toBe(true);
      }
    });
  }
}

// One wrong answer per exercise. Reuse it across sizes so that the
// comparison rows and the listening tools are identical in each layout.
for (const path of exercises) {
  test(`${path} keeps feedback clear and playback available after a mistake`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Math.random = () => 0.001;
    });
    await page.setViewportSize({ width: 360, height: 760 });
    await openExercise(page, path);
    const bar = find.actionBar(page);
    const replay = bar.getByRole("button", { name: /^Replay/ });
    const next = bar.getByRole("button", { name: /^Next/ });
    const answers = await playOpeningQuestion(page, path);
    const last =
      path === "melodies"
        ? answers.getByRole("button", { name: "3 mi", exact: true })
        : answers.getByRole("button").last();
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
      [768, 1024, 16],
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
      const prompt =
        path === "intervals"
          ? page.locator(".practice-display")
          : find.resultSlot(page);
      const start = size === 32 && !sequence ? answers : prompt;
      // Chords keeps all controls in view even with large text.
      const y =
        size === 16 || path === "chords"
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
        card:
          path === "progressions" || path === "intervals"
            ? (await last.boundingBox())!
            : null,
      });
    }

    if (path === "degrees") await tapDegree(page, false);
    else await last.tap();
    await expect(
      path === "chords" || path === "progressions"
        ? find.wrongResult(page)
        : find.resultSlot(page).locator(".wrong,.degree-wrong,.tune-miss"),
    ).toBeVisible();
    if (path === "progressions")
      await expect(find.resultSlot(page)).toContainText(/\d of 2 right/);
    for (const { width, height, size, y, button, card } of before) {
      await test.step(`${width}×${height} with ${size}px text`, async () => {
        await page.setViewportSize({ width, height });
        await setSize(size);
        // Use the same scroll position, without scrolling feedback into view.
        await page.evaluate((y) => window.scrollTo(0, y), y);
        await expect(next).toBeInViewport({ ratio: 1 });
        const top = (await bar.boundingBox())!.y;
        if (path === "progressions") {
          // The hand gives way to both progressions and their replays.
          await expect(answers).toHaveCount(0);
          await expect(replay).toHaveCount(0);
          for (const part of [
            page.getByRole("list", { name: "The progression" }),
            page.getByRole("list", { name: "Your answer" }),
            page.getByRole("button", { name: "Original", exact: true }),
            page.getByRole("button", { name: "Your answer", exact: true }),
          ]) {
            await expect(part).toBeInViewport({ ratio: 1 });
            const box = (await part.boundingBox())!;
            expect(box.y + box.height).toBeLessThanOrEqual(top);
          }
          // Next takes Replay's place, away from the card tapped last, so
          // a double tap on that card can't dismiss the feedback.
          expect((await next.boundingBox())!.y).toBeCloseTo(button.y, 0);
          expect(await next.evaluate(coversCenter, card!)).toBe(false);
          expect(
            await page.evaluate(
              () => document.documentElement.scrollWidth - innerWidth,
            ),
          ).toBe(0);
          return;
        }
        const cards = (await answers.boundingBox())!;
        expect(cards.y).toBeGreaterThanOrEqual(0);
        if (path === "melodies" && width >= 900) {
          // The piano sits beside Next in the two-column layout.
          expect(cards.x).toBeGreaterThanOrEqual(button.x + button.width);
          expect(cards.y + cards.height).toBeLessThanOrEqual(height);
        } else {
          expect(cards.y + cards.height).toBeLessThanOrEqual(top);
        }
        if (path === "melodies") {
          const lists = page.getByRole("list", {
            name: /Your answer|Melody/,
          });
          await expect(lists).toHaveCount(2);
          for (const list of await lists.all()) {
            await expect(list).toBeInViewport({ ratio: 1 });
            const row = (await list.boundingBox())!;
            expect(row.y + row.height).toBeLessThanOrEqual(top);
          }
          await expect(replay).toHaveCount(0);
          for (const name of ["Play your answer", "Play the melody"]) {
            await expect(page.getByRole("button", { name })).toBeInViewport({
              ratio: 1,
            });
          }
          expect((await next.boundingBox())!.y).toBeCloseTo(button.y, 0);
          return;
        }
        await checkCompareRow(bar);
        if (path === "chords") {
          await expect(replay).toHaveCount(0);
          await expect(
            page.getByRole("button", { name: "Compare", exact: true }),
          ).toBeInViewport({ ratio: 1 });
          expect((await next.boundingBox())!.y).toBeCloseTo(button.y, 0);
          expect(
            await page.evaluate(
              () => document.documentElement.scrollWidth - innerWidth,
            ),
          ).toBe(0);
          return;
        }
        if (path === "degrees") {
          expect(await next.evaluate(coversCenter, button)).toBe(false);
          expect(await replay.evaluate(coversCenter, button)).toBe(true);
        }
        const listening =
          path === "intervals"
            ? bar.getByRole("button", { name: "Compare" })
            : replay;
        if (path === "intervals") {
          await expect(replay).toHaveCount(0);
          expect(await next.evaluate(coversCenter, card!)).toBe(false);
        }
        expect((await listening.boundingBox())!.y).toBeCloseTo(button.y, 0);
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

test("progressions plays both progressions and the hand again after a mistake", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Math.random = () => 0.001;
  });
  await page.setViewportSize({ width: 360, height: 760 });
  await openExercise(page, "progressions");
  const answers = await playOpeningQuestion(page, "progressions");
  const cards = answers.getByRole("button");
  await expect(cards).toHaveCount(3);
  await cards.last().tap();
  await cards.last().tap();
  await expect(find.wrongResult(page)).toBeVisible();

  const playing = find.nowPlaying(page);
  const asked = page.getByRole("list", { name: "The progression" });
  const picks = page.getByRole("list", { name: "Your answer" });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Original").tap();
  await expect(playing).toContainText("The progression");
  await button("Your answer").tap();
  await expect(playing).toContainText("Your answer");
  // Each card in either row plays by itself.
  for (const row of [asked, picks]) {
    const card = row.getByRole("button").last();
    await card.tap();
    await expect(card).toHaveClass(/sounding/);
  }

  // The hand comes back to be heard, and the feedback stays.
  await button("Hear cards").tap();
  await expect(picks).toHaveCount(0);
  await expect(asked).toBeVisible();
  await expect(cards).toHaveCount(3);
  await cards.nth(1).tap();
  await expect(playing).toHaveText("IV");
  await expect(cards.nth(1)).toHaveClass(/sounding/);
  await expect(find.wrongResult(page)).toBeVisible();
  await button("Back to picks").tap();
  await expect(answers).toHaveCount(0);
  await expect(picks.getByRole("button")).toHaveCount(3);

  await find.actionBar(page).getByRole("button", { name: "Next" }).tap();
  await expect(find.result(page)).toHaveCount(0);
  await expect(cards).toHaveCount(3);
  await expect(asked).toHaveCount(0);
});

// Let the browser handle scroll anchoring when the piano replaces its
// placeholder. Restoring scrollY after the tap would hide a jump.
for (const path of ["intervals", "chords", "degrees"]) {
  for (const [width, height, correct] of [
    [360, 800, false],
    [390, 844, true],
  ] as const) {
    test(`${path} keeps the page still on a ${correct ? "right" : "wrong"} tap with 200% text at ${width}px`, async ({
      page,
    }) => {
      await page.addInitScript(() => {
        Math.random = () => 0.001;
      });
      await page.setViewportSize({ width, height });
      await openExercise(page, path);
      const setSize = await textSize(page);
      await setSize(32);
      const bar = find.actionBar(page);
      await bar.evaluate((el) => el.scrollIntoView({ block: "nearest" }));
      const answers = (await playOpeningQuestion(page, path)).getByRole(
        "button",
      );
      const answer =
        path === "degrees"
          ? find
              .keyboard(page)
              .locator('[data-midi][data-degree="' + (correct ? 1 : 5) + '"]')
              .first()
          : correct
            ? answers.first()
            : answers.last();
      const replay = bar.getByRole("button", { name: /^Replay/ });
      await expect(replay).toBeInViewport({ ratio: 1 });
      const old = (await replay.boundingBox())!;
      const box = (await answer.boundingBox())!;
      await expect(answer).toBeInViewport({ ratio: 1 });
      const y = await page.evaluate(() => scrollY);
      if (path === "degrees") await tapDegree(page, correct);
      else
        await page.touchscreen.tap(
          box.x + box.width / 2,
          box.y + box.height / 2,
        );
      // Not expect, which may wind the clock on: the next tap is a quick one.
      await (correct ? find.rightResult(page) : find.wrongResult(page)).waitFor(
        { timeout: 5000 },
      );
      const next = bar.getByRole("button", { name: /^Next/ });
      if (path === "chords") {
        // Next takes some or all of the space occupied by Replay. The answer itself
        // must never become Next on a second tap.
        await replay.waitFor({ state: "detached", timeout: 5000 });
        expect(await next.evaluate(coversCenter, box)).toBe(false);
        // A fast tap aimed at Replay must not dismiss the feedback.
        await page.touchscreen.tap(
          old.x + old.width / 2,
          old.y + old.height / 2,
        );
        await expect(next).toBeVisible();
        expect((await answer.boundingBox())!.y).toBeCloseTo(box.y, 0);
        expect(await page.evaluate(() => scrollY)).toBe(y);
        return;
      }
      if (path === "intervals" && !correct) {
        await page.touchscreen.tap(
          old.x + old.width / 2,
          old.y + old.height / 2,
        );
        await expect(find.wrongResult(page)).toBeVisible();
      } else {
        expect(await next.evaluate(coversCenter, old)).toBe(false);
      }
      expect(await page.evaluate(() => scrollY)).toBe(y);
      if (path === "intervals") {
        await expect(replay).toHaveCount(0);
        if (!correct) {
          const compare = bar.getByRole("button", { name: "Compare" });
          expect((await compare.boundingBox())!.y).toBeCloseTo(old.y, 0);
          await checkCompareRow(bar);
        }
        const after = (await answer.boundingBox())!;
        expect(after.y).toBeCloseTo(box.y, 0);
      } else {
        expect((await replay.boundingBox())!.y).toBeCloseTo(old.y, 0);
      }
    });
  }
}

/** The cards whose numeral or chord name breaks or leaves the card. */
function brokenCards(buttons: Element[]) {
  return buttons.flatMap((button) => {
    const card = button
      .querySelector(".progression-card-face")!
      .getBoundingClientRect();
    return [".progression-card-numeral", ".progression-card-name"].flatMap(
      (part) => {
        const text = button.querySelector(part)!;
        const range = document.createRange();
        range.selectNodeContents(text);
        const word = range.getBoundingClientRect();
        const lines = parseFloat(getComputedStyle(text).fontSize) * 2;
        return word.width === 0 ||
          text.clientHeight > lines ||
          word.left < card.left ||
          word.right > card.right ||
          word.top < card.top ||
          word.bottom > card.bottom
          ? [button.getAttribute("aria-label") + " " + part]
          : [];
      },
    );
  });
}

for (const length of [4, 5, 6]) {
  test(`all seven Minor numerals stay whole and clear of the bar in Free practice with ${length} chords`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Math.random = () => 0.001;
    });
    await page.setViewportSize({ width: 360, height: 760 });
    await openExercise(page, "progressions");
    const settings = await openSettings(page);
    for (const name of ["Free", "Minor", length + " chords"]) {
      await settings.getByRole("radio", { name, exact: true }).check();
    }
    await applySettings(page);
    const bar = find.actionBar(page);
    await bar.getByRole("button", { name: "Play progression" }).tap();
    await expect(
      bar.getByRole("button", { name: "Replay", exact: true }),
    ).toBeVisible();
    const answers = page.getByRole("group", { name: "Answers" });
    const tiles = answers.getByRole("button");
    const rows = page.getByRole("list", {
      name: /Your answer|The progression/,
    });
    const names = [
      "i, minor one",
      "♭III, major flat three",
      "iv, minor four",
      "v, minor five",
      "V, major five",
      "♭VI, major flat six",
      "♭VII, major flat seven",
    ];
    await expect(tiles).toHaveCount(names.length);
    for (const [i, name] of names.entries())
      await expect(tiles.nth(i)).toHaveAccessibleName(name);
    const setSize = await textSize(page);
    for (const view of ["picking", "graded", "hearing the cards"]) {
      const cards = rows.getByRole("button");
      // What must stay above the bar: the hand, or the picks and replays.
      let lowest = [answers];
      if (view === "graded") {
        for (let i = 1; i < length; i++) await tiles.last().tap();
        await expect(find.wrongResult(page)).toBeVisible();
        await expect(cards).toHaveCount(length * 2);
        await expect(tiles).toHaveCount(0);
        lowest = [
          rows.last(),
          page.getByRole("button", { name: "Your answer", exact: true }),
        ];
      } else if (view === "hearing the cards") {
        await page.getByRole("button", { name: "Hear cards" }).tap();
        await expect(cards).toHaveCount(length);
        await expect(tiles).toHaveCount(names.length);
      }
      for (const width of [320, 360, 390]) {
        await page.setViewportSize({ width, height: 800 });
        await setSize(32);
        expect
          .soft(
            await tiles.or(cards).evaluateAll(brokenCards),
            `${width}px, ${view}`,
          )
          .toEqual([]);
      }
      await setSize(16);
      for (const [width, height] of [
        [360, 752],
        [360, 832],
        [430, 760],
        [412, 835],
        [390, 844],
        [360, 760],
      ] as const) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => scrollTo(0, 0));
        const top = (await bar.boundingBox())!.y;
        for (const part of lowest) {
          const box = (await part.boundingBox())!;
          expect
            .soft(box.y + box.height, `${width}×${height}, ${view}`)
            .toBeLessThanOrEqual(top);
        }
      }
    }
  });
}

async function openHarmonic(page: Page, scale = "major", step = 1) {
  await page.addInitScript(
    ({ scale, step }) => {
      Math.random = () => 0.001;
      localStorage.setItem(
        "great-ear:intervals",
        JSON.stringify({
          version: 1,
          settings: { sound: "harmonic", progressive: true, scale },
          progress: { [scale]: { harmonic: { step } } },
        }),
      );
    },
    { scale, step },
  );
  await openExercise(page, "intervals");
}

for (const [width, height, gap, singleCount] of [
  [390, 664, 120, false],
  [390, 664, 120, true],
  [390, 664, 300, true],
  [360, 640, 120, true],
  [360, 640, 300, true],
] as const) {
  test(`double-tapping Play at ${width}px, ${gap}ms apart with ${singleCount ? "both counts set to one" : "native counts"}, keeps the preview open`, async ({
    page,
  }) => {
    if (singleCount) {
      // Some browsers report each touch as a separate single click.
      await page.addInitScript(() => {
        Object.defineProperty(UIEvent.prototype, "detail", { get: () => 1 });
      });
    }
    await page.setViewportSize({ width, height });
    await openHarmonic(page);
    const bar = find.actionBar(page);
    const play = bar.getByRole("button", { name: "Play", exact: true });
    await expect(play).toBeInViewport({ ratio: 1 });
    const box = (await play.boundingBox())!;
    const tap = () =>
      page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await tap();
    await page.waitForTimeout(gap); // Reproduce two taps at the same spot.
    await tap();
    await expect(page.getByRole("group", { name: "Examples" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Answers" })).toHaveCount(0);
    await expect(find.nowPlaying(page)).toContainText(/Lower note|Upper note/);
    // Let the pair sound so the deliberate third tap is outside the double-tap guard.
    await expect(find.nowPlaying(page)).toContainText("Together");
    await bar.getByRole("button", { name: "Start questions" }).tap();
    await expect(page.getByRole("group", { name: "Answers" })).toBeVisible();
  });
}

async function checkHarmonicLabels(page: Page) {
  const clipped = await page
    .locator(".answers button, .answer-label, .action-bar button")
    .evaluateAll((els) =>
      els
        .filter(
          (el) =>
            el.scrollWidth > el.clientWidth + 1 ||
            el.scrollHeight > el.clientHeight + 1,
        )
        .map((el) => el.textContent),
    );
  expect(clipped).toEqual([]);
}

for (const size of [16, 24, 32]) {
  for (const correct of [true, false]) {
    test(`Chromatic step 11 keeps the listening tools accessible after a ${correct ? "correct" : "wrong"} answer with ${size}px text`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await openHarmonic(page, "chromatic", 11);
      const setSize = await textSize(page);
      await setSize(size);
      const bar = find.actionBar(page);
      await bar.getByRole("button", { name: "Play", exact: true }).tap();
      const cards = page
        .getByRole("group", { name: "Answers" })
        .getByRole("button");
      await expect(cards).toHaveCount(12);
      const choice = cards.filter({
        hasText: correct ? "Major 2nd" : "Minor 2nd",
      });
      await expect(choice).toBeEnabled();
      await expect(choice).toBeInViewport({ ratio: 1 });
      const replay = bar.getByRole("button", { name: "Replay", exact: true });
      const before = (await replay.boundingBox())!;
      await choice.tap();
      await expect(
        correct ? find.rightResult(page) : find.wrongResult(page),
      ).toBeVisible();
      await expect(replay).toHaveCount(0);
      const next = bar.getByRole("button", { name: "Next" });
      expect(await next.evaluate(coversCenter, before)).toBe(false);
      if (!correct) {
        await checkCompareRow(bar);
      } else {
        expect((await next.boundingBox())!.width).toBe(
          (await bar.boundingBox())!.width,
        );
      }
      await checkHarmonicLabels(page);
      await expect(bar.getByRole("button", { name: "Compare" })).toHaveCount(
        correct ? 0 : 1,
      );
      await expect(bar.getByRole("button", { name: "Split" })).toHaveAttribute(
        "aria-pressed",
        String(!correct),
      );
      await expect(
        bar.getByRole("button", { name: "Together" }),
      ).toHaveAttribute("aria-pressed", String(correct));
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(360);
      const asked = page
        .getByRole("group", { name: "Answers" })
        .getByRole("button", { name: "Major 2nd", exact: true });
      await expect(asked).toBeInViewport({ ratio: 1 });
      await expect(find.nowPlaying(page)).toHaveText("");
      await asked.tap();
      await expect(find.nowPlaying(page)).toHaveText(
        correct ? "Playing: Major 2nd, the one asked" : "Major 2nd · Together",
      );
      await next.tap();
      await expect(find.result(page)).toHaveCount(0);
      await expect(cards.first()).toBeEnabled();
      await expect(cards.first()).toBeInViewport({ ratio: 1 });
    });
  }
}

// Split and Together fill the row above Compare and Next after a mistake.
// Check the actual touch positions at the browser's enlarged text sizes.
for (const [width, height, size] of [
  [320, 568, 16],
  [360, 640, 16],
  [390, 844, 16],
  [320, 640, 24],
  // With 1rem page padding on each side, the bar reaches 12rem at 336px.
  [335, 800, 24],
  [336, 800, 24],
  [360, 800, 24],
  [320, 740, 32],
  [360, 800, 32],
] as const) {
  test(`harmonic preview and listening tools fit at ${width}px with ${size}px text`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openHarmonic(page);
    const setSize = await textSize(page);
    await setSize(size);
    const bar = find.actionBar(page);

    const layout = async () => {
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      await checkHarmonicLabels(page);
      const cards = (await page.locator(".answers").boundingBox())!;
      expect(cards.y + cards.height).toBeLessThanOrEqual(
        (await bar.boundingBox())!.y,
      );
    };
    await bar.getByRole("button", { name: "Play", exact: true }).tap();
    await expect(find.nowPlaying(page)).toContainText(/Lower note|Upper note/);
    await layout();
    // The pair follows the two separate notes. Start is now a distinct tap.
    await expect(find.nowPlaying(page)).toContainText("Together");
    await bar.getByRole("button", { name: "Start questions" }).tap();
    const wrong = page
      .getByRole("group", { name: "Answers" })
      .getByRole("button", { name: "Octave" });
    await expect(wrong).toBeEnabled();
    await expect(wrong).toBeInViewport({ ratio: 1 });
    const replay = bar.getByRole("button", { name: "Replay", exact: true });
    const before = (await replay.boundingBox())!;
    await wrong.tap();
    await expect(find.wrongResult(page)).toBeVisible();
    await layout();
    const next = bar.getByRole("button", { name: "Next" });
    const split = bar.getByRole("button", { name: "Split" });
    const together = bar.getByRole("button", { name: "Together" });
    await expect(replay).toHaveCount(0);
    await checkCompareRow(bar);
    const selector = (await split.locator("..").boundingBox())!;
    expect(selector.y).toBeCloseTo(before.y, 0);
    expect(selector.width).toBeCloseTo((await bar.boundingBox())!.width, 0);
    expect(await next.evaluate(coversCenter, before)).toBe(false);
    let edge = 0;
    for (const control of [split, together]) {
      const box = (await control.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(edge);
      expect(box.y + box.height).toBeLessThanOrEqual(
        (await next.boundingBox())!.y,
      );
      edge = box.x + box.width;
    }

    if (size < 32) await expect(next).toBeInViewport({ ratio: 1 });
    await together.tap();
    await expect(find.nowPlaying(page)).toContainText("the one asked");
    await split.tap();
    await expect(find.nowPlaying(page)).toContainText("· Together");
    await next.tap();
    await expect(find.keyboard(page)).toHaveCount(0);
    await expect(wrong).toBeEnabled();
  });
}

test.describe("Compare with desktop shortcuts and enlarged text", () => {
  test.use({ hasTouch: false });
  for (const path of ["degrees", "intervals", "harmonic", "chords"]) {
    test(path, async ({ page }) => {
      await page.addInitScript(() => {
        Math.random = () => 0.001;
      });
      if (path === "harmonic") {
        await openHarmonic(page);
        const bar = find.actionBar(page);
        await bar.getByRole("button", { name: "Play", exact: true }).click();
        await bar.getByRole("button", { name: "Start questions" }).click();
      } else {
        await openExercise(page, path);
        await find
          .actionBar(page)
          .getByRole("button", { name: /^(Play|Start quiz)/ })
          .click();
        if (path === "degrees") await find.awaitDegrees(page);
      }
      const choices = page
        .getByRole("group", { name: "Answers" })
        .getByRole("button");
      await choices.last().click();
      await expect(find.wrongResult(page)).toBeVisible();
      const setSize = await textSize(page);
      for (const width of [768, 900, 1024, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        for (const size of [16, 20, 24, 32]) {
          await test.step(width + "px at " + size + "px text", async () => {
            await setSize(size);
            await checkCompareRow(find.actionBar(page));
          });
        }
      }
    });
  }
});
