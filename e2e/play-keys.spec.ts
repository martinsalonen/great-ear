import type { Locator, Page } from "@playwright/test";
import { expect, playFor, test } from "./clock";
import * as find from "./find";

/**
 * After an answer, the keys of the on-screen piano can be played (#31):
 * each plays its note, named on the key and in the line under it, and
 * when it ends the keys the exercise showed come back. Before an answer,
 * or during a new degree's introduction, there's nothing to play.
 */
const SAVES = {
  intervals: [
    "great-ear:intervals",
    {
      version: 1,
      // From E♭4 every time: a key with flats, the root a black key.
      settings: {
        progressive: false,
        scale: "chromatic",
        key: { root: "Eb", octave: 4 },
      },
    },
  ],
  degrees: [
    "great-ear:degrees",
    {
      version: 1,
      settings: {
        scale: "chromatic",
        degrees: [1, "b2", 2, "b3", 3, 4, "#4", "b5", 5, "b6", 6, "b7", 7],
      },
      progressive: false,
    },
  ],
} as const;

type Exercise = keyof typeof SAVES;

/** Opens the exercise with its save and answers the question wrongly. */
async function answerWrongly(page: Page, exercise: Exercise): Promise<void> {
  const [key, save] = SAVES[exercise];
  await page.addInitScript(
    ({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
    { key, save },
  );
  await page.goto(`/#/${exercise}`);
  if (exercise === "degrees") return find.wrongDegree(page);
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  await page.getByRole("button", { name: /^Play/ }).click();
  await expect(async () => {
    const next = page.getByRole("button", { name: /^Next/ });
    if (await next.isVisible()) await next.click();
    await answers.first().click({ timeout: 1000 });
    await expect(find.result(page)).toBeVisible({ timeout: 1000 });
    expect(await find.wrongResult(page).isVisible()).toBe(true);
  }).toPass({ intervals: [0] });
}

function piano(page: Page): Locator {
  return page.getByRole("group", { name: "Piano" });
}

/** A key not lit now, as a button. */
async function unlitKey(page: Page): Promise<Locator> {
  const midi = await find
    .keyboard(page)
    .locator('[role="button"]:not(.lit)')
    .first()
    .getAttribute("data-midi");
  return find.keyboard(page).locator(`[data-midi="${midi}"]`);
}

/** What the exercise has saved: the stats and settings. */
function saved(page: Page, exercise: Exercise): Promise<string | null> {
  const key = SAVES[exercise][0];
  return page.evaluate((key) => localStorage.getItem(key), key);
}

for (const exercise of ["intervals", "degrees"] as const) {
  test(`${exercise}: a key played after an answer sounds its note, then the keys come back (#31)`, async ({
    page,
  }) => {
    await answerWrongly(page, exercise);
    if (exercise === "degrees") {
      await page
        .getByRole("group", { name: "Resolutions" })
        .getByRole("button")
        .nth(4)
        .click();
      await expect(
        find.keyboard(page).locator(".ringing").first(),
      ).toBeVisible();
      await expect(find.nowPlaying(page)).toHaveText("", { timeout: 10000 });
      await expect(
        find.keyboard(page).locator("[data-midi].target, [data-midi].mistake"),
      ).toHaveCount(2);
    }
    const before = await find.litKeyNames(page).allTextContents();
    const marks = await find.keyboard(page).locator(".mark").count();
    const stats = await saved(page, exercise);

    const key = await unlitKey(page);
    const name = (await key.getAttribute("aria-label")) ?? "";
    // A note with its octave, spelled.
    expect(name).toMatch(/^[A-G][♭♯]?\d$/);
    await key.click();
    await expect(find.nowPlaying(page)).toHaveText(`Playing: ${name}`);
    // The pitch appears on the key or in the rail above the degree labels.
    await expect(key).toHaveClass(/\bpressed\b/);
    if (exercise === "degrees") {
      const pitch = page.locator(".piano-rail .degree-pitch");
      await expect(pitch).toBeVisible();
      await expect(pitch).toHaveText(name);
      await expect(key.locator("text")).toHaveCount(0);
    } else {
      await expect(find.litKeyNames(page)).toHaveText([name.slice(0, -1)]);
    }

    // When it ends, the keys shown before, and nothing else changed.
    await expect(find.nowPlaying(page)).toHaveText("");
    await expect(key).not.toHaveClass(/\bpressed\b/);
    if (exercise === "degrees")
      await expect(page.locator(".piano-rail")).toHaveText("Single notes");
    await expect(find.litKeyNames(page)).toHaveText(before);
    await expect(find.keyboard(page).locator(".mark")).toHaveCount(marks);
    await expect(find.wrongResult(page)).toBeVisible();
    expect(await saved(page, exercise)).toBe(stats);
  });

  test(`${exercise}: the keys are played with the keyboard too, one tab stop, and Space never goes to Next (#31)`, async ({
    page,
  }) => {
    await answerWrongly(page, exercise);
    const midis = (
      await find
        .keyboard(page)
        .locator('[role="button"]')
        .evaluateAll((all) =>
          all.map((key) => Number((key as SVGGElement).dataset.midi)),
        )
    ).sort((a, b) => a - b);
    expect(midis.length).toBeGreaterThan(10);
    // One tab stop for the whole piano.
    await expect(
      find.keyboard(page).locator('[role="button"][tabindex="0"]'),
    ).toHaveCount(1);
    const focusedMidi = () =>
      page.evaluate(() =>
        Number((document.activeElement as SVGGElement | null)?.dataset.midi),
      );

    // ← and → go by pitch, black keys included; Home and End to the ends.
    await find.keyboard(page).locator('[tabindex="0"]').focus();
    await page.keyboard.press("Home");
    expect(await focusedMidi()).toBe(midis[0]);
    await page.keyboard.press("ArrowRight");
    expect(await focusedMidi()).toBe(midis[1]);
    await page.keyboard.press("ArrowRight");
    expect(await focusedMidi()).toBe(midis[2]);
    await page.keyboard.press("ArrowLeft");
    expect(await focusedMidi()).toBe(midis[1]);
    await page.keyboard.press("End");
    expect(await focusedMidi()).toBe(midis.at(-1));
    await page.keyboard.press("ArrowRight");
    expect(await focusedMidi()).toBe(midis.at(-1));
    // The key focused is the one tab stop now.
    await expect(
      find.keyboard(page).locator('[role="button"][tabindex="0"]'),
    ).toHaveAttribute("data-midi", String(midis.at(-1)));

    // Enter and Space play the key focused, and the question stays.
    const lastName = (await page.locator(":focus").getAttribute("aria-label"))!;
    expect(lastName).toBeTruthy();
    await page.keyboard.press("Enter");
    await expect(find.nowPlaying(page)).toHaveText(`Playing: ${lastName}`);
    await page.keyboard.press("Home");
    const firstName = (await page
      .locator(":focus")
      .getAttribute("aria-label"))!;
    await page.keyboard.press(" ");
    await expect(find.nowPlaying(page)).toHaveText(`Playing: ${firstName}`);
    await expect(find.wrongResult(page)).toBeVisible();

    // A key clicked, not tabbed to, still takes Space: not Next.
    const key = await unlitKey(page);
    await key.click();
    await expect(find.nowPlaying(page)).toHaveText(/^Playing: /);
    await page.keyboard.press(" ");
    await page.keyboard.press("Enter");
    await expect(find.wrongResult(page)).toBeVisible();
    await expect(find.keyboard(page)).toBeVisible();
  });
}

test("intervals: keys are named as the key spells them, flats in E♭ (#31)", async ({
  page,
}) => {
  await answerWrongly(page, "intervals");
  const names = await find
    .keyboard(page)
    .locator('.black[role="button"]')
    .evaluateAll((all) => all.map((key) => key.getAttribute("aria-label")));
  // D4 to F5: every black key spelled in E♭ major, or with a flat.
  expect(names).toEqual(["E♭4", "G♭4", "A♭4", "B♭4", "D♭5", "E♭5"]);
  await expect(piano(page).getByRole("button", { name: "C5" })).toHaveCount(1);
});

test("intervals: a key played during Compare stops it, and Compare stops a key (#31)", async ({
  page,
}) => {
  await answerWrongly(page, "intervals");
  const before = await find.litKeyNames(page).allTextContents();
  const compare = page.getByRole("button", { name: /^Compare/ });

  // A key during Compare: Compare's later lines and keys never come.
  await compare.click();
  await expect(find.nowPlaying(page)).toContainText("your choice");
  const key = await unlitKey(page);
  const name = (await key.getAttribute("aria-label")) ?? "";
  await key.click();
  await expect(find.nowPlaying(page)).toHaveText(`Playing: ${name}`);
  await expect(find.nowPlaying(page)).toHaveText("");
  await expect(find.litKeyNames(page)).toHaveText(before);
  // Past where Compare would have played the one asked.
  await playFor(2500);
  await expect(find.nowPlaying(page)).toHaveText("");
  await expect(find.litKeyNames(page)).toHaveText(before);

  // Compare during a key: it takes over, and the key's end changes nothing.
  await key.click();
  await expect(key).toHaveClass(/\bpressed\b/);
  await compare.click();
  await expect(key).not.toHaveClass(/\bpressed\b/);
  await expect(find.nowPlaying(page)).toContainText("your choice");
  await expect(find.nowPlaying(page)).toContainText("the one asked", {
    timeout: 5000,
  });
  await expect(find.nowPlaying(page)).toHaveText("", { timeout: 5000 });
  await expect(find.litKeyNames(page)).toHaveText(before);
});

test("intervals: Next stops a key, and the keyboard goes with the answer (#31)", async ({
  page,
}) => {
  await answerWrongly(page, "intervals");
  await (await unlitKey(page)).click();
  await page.getByRole("button", { name: /^Next/ }).click();
  await expect(find.keyboard(page)).toHaveCount(0);
  await expect(piano(page)).toHaveCount(0);
});
