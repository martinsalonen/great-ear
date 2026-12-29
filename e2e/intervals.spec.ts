import {
  devices,
  type Locator,
  type Page,
  type Response,
} from "@playwright/test";
import { expect, playFor, test } from "./clock";
import * as find from "./find";
import {
  applySettings,
  closePanel,
  expectTotals,
  openCourse,
  openSettings,
  openStats,
  settingsPanel,
} from "./interval-panels";

// Exercise Free practice by default. A test's own save overrides this one.
test.beforeEach(async ({ page }, testInfo) => {
  if (testInfo.tags.includes("@first-visit")) return;
  await page.addInitScript(() => {
    if (localStorage.getItem("great-ear:intervals") === null) {
      localStorage.setItem(
        "great-ear:intervals",
        JSON.stringify({ version: 1, settings: { progressive: false } }),
      );
    }
  });
});

// Reading the save while notes play avoids pausing the quiz by opening
// a modal. Other tests also verify the totals shown in Your stats.
async function checkCount(page: Page, count: number) {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const saved = JSON.parse(
          localStorage.getItem("great-ear:intervals") ?? "{}",
        ) as { tally?: Record<string, Record<string, { answered: number }>> };
        if (!saved.tally) return 0;
        return Object.values(saved.tally)
          .flatMap((row) => Object.values(row))
          .reduce((sum, cell) => sum + cell.answered, 0);
      }),
    )
    .toBe(count);
}

function direction(page: Page, name: string) {
  return settingsPanel(page)
    .getByRole("group", { name: "Direction" })
    .getByRole("radio", { name, exact: true });
}

function octave(page: Page, value: string) {
  return settingsPanel(page)
    .getByRole("group", { name: "Octave", exact: true })
    .getByRole("radio", { name: new RegExp("^" + value) });
}

async function automaticChanges(page: Page) {
  const panel = settingsPanel(page);
  await panel.locator("summary", { hasText: "Automatic changes" }).click();
  return {
    rootChanges: panel.getByRole("combobox", { name: "Reference note" }),
    octaveChanges: panel.getByRole("combobox", { name: "Octave", exact: true }),
  };
}

const intervalChips = (page: Page, pressed?: boolean) =>
  settingsPanel(page)
    .getByRole("group", { name: "Intervals", exact: true })
    .getByRole("button", { name: /, /, pressed });

function intervalChip(page: Page, name: string) {
  return settingsPanel(page).getByRole("button", {
    name: new RegExp("^" + name + ", "),
  });
}

async function fourthAndFifth(page: Page) {
  await openSettings(page);
  for (const name of [
    "Major 2nd",
    "Major 3rd",
    "Major 6th",
    "Major 7th",
    "Octave",
  ]) {
    await intervalChip(page, name).click();
  }
  await applySettings(page);
  await expect(
    page.getByRole("group", { name: "Answers" }).getByRole("button"),
  ).toHaveText(["Perfect 4th", "Perfect 5th"]);
}

test(
  "starts in progressive practice with no open panel and discards unapplied settings",
  { tag: "@first-visit" },
  async ({ page }) => {
    await page.goto("/#/intervals");
    await expect(settingsPanel(page)).toBeHidden();
    await expect(find.stepLine(page)).toHaveText("Step 1 of 6 · 0/12 points");
    await expect(
      page.getByRole("group", { name: "Answers" }).getByRole("button"),
    ).toHaveText(["Perfect 5th", "Octave"]);
    const settings = await openSettings(page);
    await expect(settings.getByRole("group").first()).toHaveAccessibleName(
      "Practice",
    );
    const progressive = settings.getByRole("radio", { name: "Progressive" });
    const free = settings.getByRole("radio", { name: "Free" });
    await expect(progressive).toBeChecked();
    await free.check();
    await page.keyboard.press("Escape");
    await expect(settings).toBeHidden();
    await expect(
      page.getByRole("button", { name: "Settings", exact: true }),
    ).toBeFocused();
    await openSettings(page);
    await expect(progressive).toBeChecked();
    await free.check();
    await closePanel(page);
    await openSettings(page);
    await expect(progressive).toBeChecked();
    // Older versions remembered an expanded settings section. Neither that
    // preference nor reloading an unfinished edit should reopen a modal.
    await free.check();
    await page.evaluate(() =>
      localStorage.setItem("great-ear:settings-left-open", "true"),
    );
    await page.reload();
    await expect(settings).toBeHidden();
    await expect(find.stepLine(page)).toHaveText("Step 1 of 6 · 0/12 points");
    await openSettings(page);
    await expect(progressive).toBeChecked();
    await closePanel(page);
  },
);

test("explains melodic and harmonic in the Sound options", async ({ page }) => {
  await page.goto("/#/intervals");
  await openSettings(page);
  await expect(
    page.getByRole("radio", { name: /Melodic.*One at a time/i }),
  ).toBeChecked();
  await expect(
    page.getByRole("radio", { name: /Harmonic.*Together/i }),
  ).not.toBeChecked();
});

/**
 * The root of the question just answered, read from the feedback: the app
 * picks it at random. Ascending, it's the first note: "(E3 ↑ B3)" is from
 * E3.
 */
async function answeredRoot(page: Page): Promise<string> {
  const feedback = page.getByText(/^(Correct|Not quite):/);
  await expect(feedback).toBeVisible();
  const notes = /\((\S+) [↑↓] (\S+)\)/.exec(await feedback.innerText());
  if (!notes?.[1]) throw new Error("no notes in the feedback");
  return notes[1];
}

test("plays a question, takes an answer and counts it", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  // Every piano sample the app fetches must load from the app itself.
  const samples: Response[] = [];
  page.on("response", (response) => {
    if (response.url().endsWith(".mp3")) samples.push(response);
  });

  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  await expect(answers).toHaveCount(7);
  await expect(answers.first()).toBeDisabled();

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByRole("button", { name: "Replay" })).toBeVisible();
  await expect(answers.first()).toBeEnabled();

  // C2 to C6, every minor third (src/audio/samples/piano/README.md).
  expect(samples).toHaveLength(17);
  for (const response of samples) {
    expect(response.status(), response.url()).toBe(200);
    expect(new URL(response.url()).origin).toBe(new URL(page.url()).origin);
  }

  // The question is random, so either feedback is fine; the unit tests
  // cover which one is right.
  await page.getByRole("button", { name: "Perfect 5th" }).click();
  await expect(page.getByText(/^(Correct|Not quite):/)).toBeVisible();
  await expectTotals(page, /^1 answered,/);

  await page.getByRole("button", { name: "Next" }).click();
  await expect(answers.first()).toBeEnabled();
  await answers.first().click();
  await expectTotals(page, /^2 answered,/);

  expect(errors).toEqual([]);
});

test("asks descending intervals and counts them apart", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  await openSettings(page);
  await expect(direction(page, "Ascending")).toBeChecked();

  await direction(page, "Descending").check();
  await applySettings(page);
  await expect(page.getByText("the second lower")).toBeVisible();
  await expect(answers.first()).toBeDisabled();

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(answers.first()).toBeEnabled();
  await page.getByRole("button", { name: "Perfect 5th" }).click();
  // Either way, the feedback shows the notes going down, with a ↓.
  await expect(
    page.getByText(/^(Correct|Not quite).* \(\S+ ↓ \S+\)/),
  ).toBeVisible();
  const stats = await openStats(page);
  await expect(stats.getByTestId("totals")).toHaveText(/^1 answered,/);

  // Ascending and descending remain separate even for the same interval.
  await expect(stats.locator(".summary")).toContainText(/(0|1) of 1 correct/);
  const counted = stats
    .locator(".pairbars")
    .filter({ hasText: /[01]\/1 · (0|100)%/ });
  await expect(counted).toHaveCount(1);
  const rows = counted.locator(".barline");
  await expect(rows).toHaveCount(2);
  await expect(
    rows.first().getByRole("img", { name: "Ascending" }),
  ).toBeVisible();
  await expect(
    rows.last().getByRole("img", { name: "Descending" }),
  ).toBeVisible();
  await expect(rows.first()).toContainText("Not played");
  await expect(rows.last()).toContainText(/^[^0-9]*[01]\/1 · (0|100)%/);
  await closePanel(page);
  // Back to ascending: the descending question is replaced by a new one,
  // which has to be played before it can be answered.
  await openSettings(page);
  await direction(page, "Ascending").check();
  await applySettings(page);
  await expect(page.getByRole("button", { name: "Next" })).toBeHidden();
  await expect(answers.first()).toBeDisabled();
  await expectTotals(page, /^1 answered,/);

  expect(errors).toEqual([]);
});

test("asks from the same root in the chosen octave", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  await openSettings(page);
  await expect(octave(page, "4")).toBeChecked();
  const { rootChanges } = await automaticChanges(page);
  await expect(rootChanges).toHaveValue("manual");
  await closePanel(page);
  // Answer one question, then change the octave: the answered question is
  // replaced, and the new one has to be played first.
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await answers.first().click();
  const root = await answeredRoot(page);
  await openSettings(page);
  await octave(page, "2").check();
  await applySettings(page);
  await openSettings(page);
  await expect(octave(page, "2")).toBeChecked();
  await closePanel(page);
  await expect(answers.first()).toBeDisabled();
  await expect(page.getByRole("button", { name: "Next" })).toBeHidden();
  await expectTotals(page, /^1 answered,/);

  // Still from the same root, now in octave 2: E4 becomes E2.
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await answers.first().click();
  expect(await answeredRoot(page)).toBe(root.replace(/\d+$/, "2"));
  await expectTotals(page, /^2 answered,/);

  expect(errors).toEqual([]);
});

test("asks the natural minor scale's intervals", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  await openSettings(page);
  await expect(
    page.getByRole("radio", { name: "Major", exact: true }),
  ).toBeChecked();

  await page.getByRole("radio", { name: "Minor", exact: true }).check();
  await applySettings(page);
  await openSettings(page);
  await expect(
    page.getByRole("radio", { name: "Minor", exact: true }),
  ).toBeChecked();
  await closePanel(page);

  // Seven answers: the minor 3rd, 6th and 7th replace the major ones.
  await expect(answers).toHaveText([
    "Major 2nd",
    "Minor 3rd",
    "Perfect 4th",
    "Perfect 5th",
    "Minor 6th",
    "Minor 7th",
    "Octave",
  ]);

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("button", { name: "Minor 3rd" }).click();
  await expect(page.getByText(/^(Correct|Not quite):/)).toBeVisible();
  const stats = await openStats(page);
  await expect(stats.getByTestId("totals")).toHaveText(/^1 answered,/);

  // The stats show the minor scale's intervals.
  const rowHeaders = stats.locator(".pairbars strong");
  await expect(rowHeaders).toHaveText([
    "Major 2nd",
    "Minor 3rd",
    "Perfect 4th",
    "Perfect 5th",
    "Minor 6th",
    "Minor 7th",
    "Octave",
  ]);

  expect(errors).toEqual([]);
});

test("changes the root and octave by itself when asked to", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  await openSettings(page);
  const { rootChanges, octaveChanges } = await automaticChanges(page);
  await expect(rootChanges).toHaveValue("manual");
  await expect(octaveChanges).toHaveValue("manual");

  await rootChanges.selectOption({ label: "Every question" });
  await octaveChanges.selectOption({ label: "Every question" });

  // Let the app pick the octave. Check the applied octave after each
  // answer without interrupting playback to open the settings.
  await expect(octave(page, "4")).toBeDisabled();
  await applySettings(page);
  const octaveIn = () =>
    page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("great-ear:intervals")!).settings.key
          .octave as number,
    );
  // Each Next moves to another root and octave. Neither is announced when
  // both change every question. The save records the chosen octave.
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await answers.first().click();
  let root = await answeredRoot(page);
  for (let i = 0; i < 2; i++) {
    const before = await octaveIn();
    await page.getByRole("button", { name: "Next" }).click();
    await expect.poll(octaveIn).not.toBe(before);
    await expect(find.announcements(page)).toHaveCount(0);
    await answers.first().click();
    const next = await answeredRoot(page);
    expect(next).not.toBe(root);
    root = next;
  }
  await expectTotals(page, /^3 answered,/);

  // Back to Never: the octave control is re-enabled, on the octave the app picked.
  const picked = await octaveIn();
  await openSettings(page);
  await automaticChanges(page);
  await octaveChanges.selectOption({ label: "Never" });
  await expect(octave(page, String(picked))).toBeChecked();
  await applySettings(page);

  expect(errors).toEqual([]);
});

test("announces a new root, but not a new octave", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  const announcements = find.announcements(page);
  await openSettings(page);
  const { rootChanges, octaveChanges } = await automaticChanges(page);
  await rootChanges.selectOption({ label: "Every 5 questions" });
  await octaveChanges.selectOption({ label: "Every question" });
  await applySettings(page);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  // The octave changes with each of the first four Nexts, unannounced.
  for (let i = 1; i <= 4; i++) {
    await answers.first().click();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(answers.first()).toBeEnabled();
    await expect(announcements).toHaveCount(0);
  }
  // The fifth also brings a new root, which is announced, without the
  // octave, and without moving the answers, on a narrow phone too.
  await page.setViewportSize({ width: 360, height: 760 });
  const answersTop = () =>
    answers
      .first()
      .evaluate(
        (element) => element.getBoundingClientRect().top + window.scrollY,
      );
  await answers.first().click();
  const before = await answersTop();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(announcements).toHaveText(["New root."]);
  expect(await answersTop()).toBeCloseTo(before, 0);

  expect(errors).toEqual([]);
});

test("leaving mid-question stops it, and the quiz starts afresh", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");

  // Leave at once: while the notes sound, or while the piano still loads.
  // The unit tests in src/audio/piano.test.ts check that the sound stops.
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("link", { name: "← All exercises" }).click();
  await expect(
    page.getByRole("heading", { name: "Choose an exercise" }),
  ).toBeVisible();

  await page.goBack();
  await expect(page.getByRole("heading", { name: "Intervals" })).toBeVisible();
  const play = page.getByRole("button", { name: "Play", exact: true });
  await expect(play).toBeEnabled();
  await expect(answers.first()).toBeDisabled();
  await expectTotals(page, /^0 answered,/);

  // And it still plays after coming back.
  await play.click();
  await expect(page.getByRole("button", { name: "Replay" })).toBeVisible();
  await expect(answers.first()).toBeEnabled();

  expect(errors).toEqual([]);
});

test("after an answer, plays the other intervals to compare", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  const nowPlaying = page.getByText(/^Playing: /);

  // Each answer gains a replay symbol and accessible hint after grading.
  const icons = page
    .getByRole("group", { name: "Answers" })
    .locator(".play-icon");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(icons).toHaveCount(0);
  await page.getByRole("button", { name: "Perfect 5th" }).click();
  await checkCount(page, 1);
  await expect(icons).toHaveCount(7);
  for (const answer of await answers.all())
    await expect(answer).toHaveAccessibleDescription(/^Play again/);
  // Switching to replay doesn't change the buttons' names.
  await expect(
    page.getByRole("button", { name: "Perfect 5th", exact: true }),
  ).toBeVisible();
  const root = await answeredRoot(page);
  await expect(
    page.getByText(`Tap an interval to hear it up from ${root}.`),
  ).toBeVisible();

  // One ✓ on the interval asked; a ✗ on Perfect 5th only if it was wrong.
  await expect(answers.filter({ hasText: "✓" })).toHaveCount(1);
  const wrong = await page.getByText(/^Not quite:/).isVisible();
  await expect(answers.filter({ hasText: "✗" })).toHaveCount(wrong ? 1 : 0);
  if (wrong) {
    await expect(answers.filter({ hasText: "✗" })).toHaveText(/^Perfect 5th/);
  }

  // The answers now play their interval from the same root, without
  // counting. Two that weren't asked, as the interval asked is named
  // differently.
  const asked = (await answers.filter({ hasText: "✓" }).innerText())
    .replace("✓", "")
    .trim();
  const major = [
    "Major 2nd",
    "Major 3rd",
    "Perfect 4th",
    "Perfect 5th",
    "Major 6th",
    "Major 7th",
    "Octave",
  ];
  const [first, second] = major.filter((name) => name !== asked);
  for (const name of [first, second]) {
    if (!name) throw new Error("expected two other intervals");
    // The second tap stops the first and plays straight away.
    await page.getByRole("button", { name }).click();
    await expect(nowPlaying).toHaveText(
      new RegExp(`^Playing: ${name} \\(${root} ↑ \\S+\\)$`),
    );
  }
  await page.getByRole("button", { name: asked }).click();
  await expect(nowPlaying).toHaveText(`Playing: ${asked}, the one asked`);
  await checkCount(page, 1);

  // Replay and Next don't wait for the sound either.
  await expect(
    page.getByRole("button", { name: "Replay", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: asked, exact: true }).click();
  await expect(nowPlaying).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(nowPlaying).toBeHidden();
  await expect(answers.filter({ hasText: /[✓✗]/ })).toHaveCount(0);
  await answers.first().click();
  await checkCount(page, 2);

  expect(errors).toEqual([]);
});

test("after a wrong answer, compares your choice with the right one", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  const compare = page.getByRole("button", { name: "Compare" });
  const nowPlaying = page.getByText(/^Playing: /);
  // The answer sounding is shown only by its outline, so it's found by its
  // class.
  const sounding = page
    .getByRole("group", { name: "Answers" })
    .locator(".sounding");

  await fourthAndFifth(page);

  await page.getByRole("button", { name: "Play", exact: true }).click();
  let seenRight = false;
  let answered = 0;
  for (;;) {
    // Nothing is outlined before answering: that would give it away.
    await expect(sounding).toHaveCount(0);
    await page.getByRole("button", { name: "Perfect 5th" }).click();
    answered += 1;
    await checkCount(page, answered);
    if (await page.getByText(/^Correct:/).isVisible()) {
      // No Compare after a right answer.
      seenRight = true;
      await expect(compare).toBeHidden();
    } else if (seenRight) {
      break;
    }
    // 2⁻³⁰ that a run never sees both; the test fails rather than hangs.
    expect(answered).toBeLessThan(30);
    await page.getByRole("button", { name: "Next" }).click();
    await expect(answers.first()).toBeEnabled();
  }

  // Wrong: the 4th was asked. Compare plays the 5th, then the 4th.
  await expect(page.getByText(/^Not quite:/)).toBeVisible();
  const root = await answeredRoot(page);
  await compare.click();
  await expect(nowPlaying).toHaveText(
    new RegExp(`^Playing: Perfect 5th \\(${root} ↑ \\S+\\), your choice$`),
  );
  await expect(sounding).toHaveText(/^Perfect 5th/);
  // The pause and the 5th take under three seconds.
  await expect(nowPlaying).toHaveText("Playing: Perfect 4th, the one asked", {
    timeout: 5_000,
  });
  await expect(sounding).toHaveText(/^Perfect 4th/);
  await expect(nowPlaying).toBeHidden({ timeout: 5_000 });
  await expect(sounding).toHaveCount(0);
  // Nothing more counted.
  await checkCount(page, answered);

  // Next stops the comparison: no Compare, nothing outlined.
  await compare.click();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(compare).toBeHidden();
  await expect(sounding).toHaveCount(0);

  expect(errors).toEqual([]);
});

test("a right answer plays the note it lands on, a wrong one doesn't", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  const nowPlaying = page.getByText(/^Playing: /);
  // The listening animation ends when playback does.
  const wave = page.locator(".listening-wave");

  await fourthAndFifth(page);

  await page.getByRole("button", { name: "Play", exact: true }).click();
  let seenRight = false;
  let seenWrong = false;
  let answered = 0;
  while (!(seenRight && seenWrong)) {
    // Answer only once the question has finished, so anything playing
    // after the answer comes from the answer.
    await expect(wave).toHaveClass(/\bactive\b/);
    await expect(wave).not.toHaveClass(/\bactive\b/, { timeout: 5000 });
    await page.getByRole("button", { name: "Perfect 5th" }).click();
    answered += 1;
    await checkCount(page, answered);
    if (await page.getByText(/^Correct:/).isVisible()) {
      seenRight = true;
      await expect(nowPlaying).toHaveText(
        "Playing: Perfect 5th, the one asked",
      );
      await expect(nowPlaying).toHaveCount(0);
    } else {
      seenWrong = true;
      // Read once, not retried: a replay would already show here, as the
      // app updates the "Playing" line in the same render as the stats.
      expect(await nowPlaying.count()).toBe(0);
    }
    // Nothing extra is counted.
    await checkCount(page, answered);
    // 2⁻²⁹ that a run never sees both; the test fails rather than hangs.
    expect(answered).toBeLessThan(30);
    await page.getByRole("button", { name: "Next" }).click();
    await expect(answers.first()).toBeEnabled();
  }

  expect(errors).toEqual([]);
});

/**
 * Gives the page the same "random" numbers on every load, from a fixed
 * seed, so with the same save it asks the same questions.
 */
async function fixRandom(page: Page): Promise<void> {
  await page.addInitScript(() => {
    let seed = 137;
    Math.random = () => {
      seed = (seed * 1664525 + 1013904223) % 2 ** 32;
      return seed / 2 ** 32;
    };
  });
}

/**
 * Answers the first question after loading, right. With `fixRandom` and
 * the same save it's the same question on every load, so a first look
 * answers it to learn what it is (the answer note names it), then the save
 * is put back by loading afresh, and it's answered right. A wrong answer
 * costs points (#137), so a test that needs one right can't just guess.
 */
async function answerFirstRight(page: Page): Promise<void> {
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await answers.first().click();
  const note = await page.getByText(/^(Correct|Not quite):/).textContent();
  const asked = /^(?:Correct: |Not quite: it was )(.+?) \(/.exec(
    note ?? "",
  )?.[1];
  expect(asked).toBeTruthy();
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await answers.getByText(asked ?? "", { exact: true }).click();
  await expect(page.getByText(/^Correct:/)).toBeVisible();
}

async function moveCourse(page: Page, count: number) {
  const panel = await openCourse(page);
  const move = panel.getByRole("button", {
    name: count > 0 ? "Step up" : "Step down",
  });
  for (let i = 0; i < Math.abs(count); i++) await move.click();
  await panel
    .getByRole("button", { name: /^(Practise |Start new round$)/ })
    .click();
  await expect(panel).toBeHidden();
}

test("practises progressively: two intervals first, more step by step", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  const stepLine = find.stepLine(page);
  const progressive = page.getByRole("radio", { name: "Progressive" });

  await expect(stepLine).toBeHidden();
  await openSettings(page);
  await progressive.check();
  // Major starts with the 5th and the octave. Check the draft, then apply.
  await expect(intervalChip(page, "Perfect 5th")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(intervalChip(page, "Major 3rd")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await applySettings(page);
  await expect(answers).toHaveText(["Perfect 5th", "Octave"]);
  await expect(stepLine).toHaveText("Step 1 of 6 · 0/12 points");
  const course = await openCourse(page);
  await expect(
    course.getByRole("group", { name: "Rounds" }).getByRole("button"),
  ).toHaveText(["Ascending", "Descending", "Both ways", "All octaves"]);
  await closePanel(page);
  await openSettings(page);
  await expect(octave(page, "3")).toBeChecked();
  await closePanel(page);

  // Step up goes through the step's direction drills (#5), then adds the
  // major 3rd; an answer counts towards the step.
  await moveCourse(page, 1);
  await expect(stepLine).toHaveText("Step 1 of 6 · 0/12 points");
  await expect(find.levelLine(page)).toHaveText(
    "Level 1 of 3 · Major descending",
  );
  await expect(answers).toHaveText(["Perfect 5th", "Octave"]);
  await moveCourse(page, 1);
  await expect(find.levelLine(page)).toHaveText(
    "Level 1 of 3 · Major both ways",
  );
  await expect(stepLine).toHaveText("Step 1 of 6 · 0/12 points");
  await moveCourse(page, 1);
  await expect(stepLine).toHaveText("Step 1 of 6 · every octave · 0/12 points");
  await moveCourse(page, 1);
  await expect(find.levelLine(page)).toHaveText(
    "Level 1 of 3 · Major ascending",
  );
  await expect(answers).toHaveText(["Major 3rd", "Perfect 5th", "Octave"]);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await answers.first().click();
  await expect(stepLine).toHaveText(
    /^Step 2 of 6 · (0\/12 points|1\/12 points( · Major 3rds: 1 of 5)?)$/,
  );

  // Remembered after a reload.
  await page.reload();
  await openSettings(page);
  await expect(progressive).toBeChecked();
  await closePanel(page);
  await expect(stepLine).toHaveText(
    /^Step 2 of 6 · (0\/12 points|1\/12 points( · Major 3rds: 1 of 5)?)$/,
  );
  await expect(answers).toHaveText(["Major 3rd", "Perfect 5th", "Octave"]);

  // Step down goes back, from no answers: to step 1's last drill, then
  // its first.
  await moveCourse(page, -1);
  await expect(answers).toHaveText(["Perfect 5th", "Octave"]);
  await expect(stepLine).toHaveText("Step 1 of 6 · every octave · 0/12 points");
  await moveCourse(page, -3);
  await expect(stepLine).toHaveText("Step 1 of 6 · 0/12 points");
  await openCourse(page);
  await expect(
    course.getByRole("button", { name: "Step down" }),
  ).toBeDisabled();
  await closePanel(page);

  // Overriding the direction switches to Free. Resuming restores the drill.
  await moveCourse(page, 4);
  await openSettings(page);
  await direction(page, "Descending").check();
  await expect(page.getByRole("radio", { name: "Free" })).toBeChecked();
  await applySettings(page);
  await expect(stepLine).toBeHidden();
  await openSettings(page);
  await progressive.check();
  await expect(direction(page, "Ascending")).toBeChecked();
  await applySettings(page);
  await expect(stepLine).toHaveText("Step 2 of 6 · 0/12 points");

  // Choosing a chip by hand goes back to free practice, keeping the chips.
  await openSettings(page);
  await intervalChip(page, "Perfect 4th").click();
  await expect(page.getByRole("radio", { name: "Free" })).toBeChecked();
  await applySettings(page);
  await expect(stepLine).toBeHidden();
  await expect(answers).toHaveText([
    "Major 3rd",
    "Perfect 4th",
    "Perfect 5th",
    "Octave",
  ]);

  expect(errors).toEqual([]);
});

test("moves up a step, and says which interval is new", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  // A save one right answer from moving up: step 1's last octave drill
  // (#137), with 12 points from its last answers, and five on the octave,
  // step 1's newest.
  const recent = Array.from({ length: 12 }, (_, i) => ({
    interval: i % 2 ? "8P" : "5P",
    correct: true,
  }));
  await page.addInitScript(
    (saved) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem("great-ear:intervals", saved);
        sessionStorage.setItem("seeded", "1");
      }
    },
    JSON.stringify({
      version: 1,
      settings: { progressive: true },
      progress: {
        major: { both: { step: 1, drill: 3, newest: 5, recent } },
      },
    }),
  );

  await fixRandom(page);
  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  const stepLine = find.stepLine(page);
  const news = page.getByText("New: Major 3rd");
  await expect(stepLine).toHaveText(
    "Step 1 of 6 · every octave · 12/12 points",
  );

  await answerFirstRight(page);
  await expect(news).toBeVisible();
  await expect(stepLine).toHaveText("Step 2 of 6 · 0/12 points");
  // Answered, so each may carry its ✓ or ✗.
  await expect(answers).toHaveText([/^Major 3rd/, /^Perfect 5th/, /^Octave/]);

  // The note stays for the next question, until it's answered.
  await page.getByRole("button", { name: "Next" }).click();
  await expect(news).toBeVisible();
  await expect(answers.first()).toBeEnabled();
  await answers.first().click();
  await expect(news).toBeHidden();

  expect(errors).toEqual([]);
});

test("counts points up for a right answer and down 3 for a wrong one (#137)", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  // 9 points, with the octave's 5 right answers: only points are needed.
  await seedProgress(page, { step: 1, drill: 0, points: 9, newest: 5 });
  await page.goto("/#/intervals");
  const stepLine = find.stepLine(page);
  await expect(stepLine).toHaveText("Step 1 of 6 · 9/12 points");
  await expect(
    (await openCourse(page)).getByText(
      /Each correct answer earns 1 point\. A mistake costs 3\./,
    ),
  ).toBeVisible();
  await closePanel(page);

  // Always the 5th: right is one more, wrong is 3 fewer.
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("button", { name: "Perfect 5th" }).click();
  await expect(page.getByText(/^(Correct|Not quite):/)).toBeVisible();
  await expect(stepLine).toHaveText(
    (await page.getByText(/^Correct:/).isVisible())
      ? "Step 1 of 6 · 10/12 points"
      : "Step 1 of 6 · 6/12 points",
  );

  expect(errors).toEqual([]);
});

test("says when the newest interval needs more answers", async ({ page }) => {
  // 12 points, but only 3 right on step 1's newest, the octave.
  const recent = Array.from({ length: 12 }, () => ({
    interval: "5P",
    correct: true,
  }));
  await page.addInitScript(
    (saved) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem("great-ear:intervals", saved);
        sessionStorage.setItem("seeded", "1");
      }
    },
    JSON.stringify({
      version: 1,
      settings: { progressive: true },
      progress: { major: { ascending: { step: 1, newest: 3, recent } } },
    }),
  );

  await page.goto("/#/intervals");
  const stepLine = find.stepLine(page);
  // Counted up, so a right one shows (#137).
  await expect(stepLine).toHaveText(
    "Step 1 of 6 · 12/12 points · Octaves: 3 of 5",
  );

  // Answering the octave: if it was, the count goes up; if it was the 5th,
  // it stays, and the mistake takes 3 points away (#137).
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.locator(".progress-toggle")).toHaveText("Octave 3/5");
  await page.getByRole("button", { name: "Octave", exact: true }).click();
  await expect(page.getByText(/^(Correct|Not quite):/)).toBeVisible();
  await expect(stepLine).toHaveText(
    (await page.getByText(/^Correct:/).isVisible())
      ? "Step 1 of 6 · 12/12 points · Octaves: 4 of 5"
      : "Step 1 of 6 · 9/12 points · Octaves: 3 of 5",
  );
});

test("after the last step, changes the root and then the octave", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  // A save at Major's top step, one right answer from its next drill.
  const recent = Array.from({ length: 12 }, () => ({
    interval: "7M",
    correct: true,
  }));
  await page.addInitScript(
    (saved) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem("great-ear:intervals", saved);
        sessionStorage.setItem("seeded", "1");
      }
    },
    JSON.stringify({
      version: 1,
      settings: { progressive: true },
      progress: { major: { both: { step: 6, drill: 0, newest: 5, recent } } },
    }),
  );

  await fixRandom(page);
  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  const stepLine = find.stepLine(page);
  async function checkRotation(root: string, register: string) {
    await openSettings(page);
    const { rootChanges, octaveChanges } = await automaticChanges(page);
    await expect(rootChanges).toHaveValue(root);
    await expect(octaveChanges).toHaveValue(
      register === "every" ? "1" : "manual",
    );
    if (register === "every") await expect(octave(page, "3")).toBeDisabled();
    else await expect(octave(page, register)).toBeChecked();
    await closePanel(page);
  }
  await expect(stepLine).toHaveText("Step 6 of 6, all of them · 12/12 points");
  // At the interval steps the root changes every 5 questions in the middle octave.
  await checkRotation("5", "3");
  await answerFirstRight(page);
  await expect(
    page.getByText("New: low octave, roots change every question"),
  ).toBeVisible();
  await expect(stepLine).toHaveText("Step 6 of 6 · low octave · 0/12 points");
  await checkRotation("1", "2");
  await expect(answers).toHaveCount(7);
  await moveCourse(page, 1);
  await expect(stepLine).toHaveText("Step 6 of 6 · high octave · 0/12 points");
  await checkRotation("1", "4");
  await moveCourse(page, 1);
  await expect(stepLine).toHaveText("Step 6 of 6 · every octave · 0/12 points");
  await checkRotation("1", "every");
  await moveCourse(page, 1);
  await expect(stepLine).toHaveText("Major complete");
  // From complete, › would move on to the next level (#137).
  const course = await openCourse(page);
  await expect(course.getByRole("button", { name: "Step up" })).toBeEnabled();
  await closePanel(page);

  // Back to the interval steps, the root changes every 5 questions again.
  await moveCourse(page, -4);
  await expect(stepLine).toHaveText("Step 6 of 6, all of them · 0/12 points");
  await checkRotation("5", "3");

  // Changing them by hand switches to free practice, keeping the setting.
  await openSettings(page);
  const { rootChanges } = await automaticChanges(page);
  await rootChanges.selectOption({ label: "Every 10 questions" });
  await expect(page.getByRole("radio", { name: "Free" })).toBeChecked();
  await applySettings(page);
  await expect(stepLine).toBeHidden();
  await checkRotation("10", "3");

  expect(errors).toEqual([]);
});

test("the step line keeps the answers still on a 360 px phone (#148)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const stepLine = find.stepLine(page);
  // The grid grows upwards as it gains rows. Compare both edges for the
  // same set of choices and the bottom edge across different row counts.
  const answersBelowHeading = () =>
    page.evaluate(() => {
      const heading = document.querySelector("h2")!.getBoundingClientRect();
      const grid = document
        .querySelector('[aria-label="Answers"]')!
        .getBoundingClientRect();
      return { top: grid.top - heading.top, bottom: grid.bottom - heading.top };
    });

  /** Loads a save at this place on Chromatic's ladder. */
  async function loadAt(place: object): Promise<void> {
    await page.evaluate(
      (saved) => {
        localStorage.setItem("great-ear:intervals", saved);
      },
      JSON.stringify({
        version: 2,
        settings: { progressive: true, scale: "chromatic" },
        progress: { chromatic: { melodic: place } },
      }),
    );
    await page.reload();
  }

  /** The visible progress control must not wrap or clip the score. */
  async function fits() {
    const score = page.getByRole("button", { name: /^Your course,/ });
    await expect(score).toBeVisible();
    return score.evaluate(
      (el) =>
        el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth,
    );
  }

  await page.goto("/#/intervals");

  // The shortest line: step 1, nothing counted yet.
  await loadAt({ step: 1, drill: 0, points: 0, newest: 0 });
  await expect(stepLine).toHaveText("Step 1 of 11 · 0/12 points");
  const shortest = await answersBelowHeading();
  expect(shortest.top).toBeGreaterThan(0);

  await loadAt({ step: 3, drill: 0, points: 0, newest: 0 });
  const fourChoices = await answersBelowHeading();
  expect(fourChoices.bottom).toBe(shortest.bottom);
  expect(fourChoices.top).toBeLessThan(shortest.top);

  // The longest: the longest interval name that can be new, in a named
  // drill, with both counts.
  await loadAt({ step: 3, drill: 5, points: 11, newest: 2 });
  await expect(stepLine).toHaveText(
    "Step 3 of 11 · every octave · 11/12 points · Perfect 4ths: 2 of 5",
  );
  expect(await fits()).toBe(true);
  expect(await answersBelowHeading()).toEqual(fourChoices);
});

test("after completing a group, moves on to the next", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  // Major's last stage, both directions mixed, one answer from complete:
  // the course's third level, after Major ascending and descending.
  const recent = Array.from({ length: 20 }, () => ({
    interval: "5P",
    correct: true,
  }));
  const done = { step: 10, newest: 0, recent: [] };
  await page.addInitScript(
    (saved) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem("great-ear:intervals", saved);
        sessionStorage.setItem("seeded", "1");
      }
    },
    JSON.stringify({
      version: 1,
      settings: { progressive: true, mode: "both" },
      progress: {
        major: {
          ascending: done,
          descending: done,
          // From before the drills: the top step's last (#137), which
          // needs the newest interval's answers too.
          both: { step: 9, newest: 5, recent },
        },
      },
    }),
  );

  await fixRandom(page);
  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  const stepLine = find.stepLine(page);
  const levelLine = find.levelLine(page);
  await expect(levelLine).toHaveText("Level 1 of 3 · Major both ways");
  await answerFirstRight(page);
  await expect(
    page.getByText("Level up! Major complete. Next: Minor."),
  ).toBeVisible();
  await expect(stepLine).toHaveText("Major complete");

  // The move waits for the next question, even after a reload.
  await page.reload();
  await expect(stepLine).toHaveText("Major complete");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await answers.first().click();
  await page.getByRole("button", { name: "Next" }).click();

  await expect(
    page.getByText("Level 2 of 3: Minor (adds m3, m6, m7)"),
  ).toBeVisible();
  await expect(levelLine).toHaveText("Level 2 of 3 · Minor ascending");
  // Minor starts at step 4: only its minor 3rd is new.
  await expect(stepLine).toHaveText("Step 4 of 6 · 0/12 points");
  await expect(answers).toHaveText([
    "Major 2nd",
    "Minor 3rd",
    "Perfect 4th",
    "Perfect 5th",
    "Octave",
  ]);
  await openSettings(page);
  await expect(direction(page, "Ascending")).toBeChecked();
  await expect(page.getByRole("radio", { name: "Minor" })).toBeChecked();
  await closePanel(page);

  expect(errors).toEqual([]);
});

for (const size of [16, 20, 24]) {
  test(`entering Chromatic keeps the answers still at 360 px, ${size} px text`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 915 });
    // One right answer from finishing Minor both ways.
    const done = { step: 7, drill: 0, points: 0, newest: 0 };
    const finished = { ascending: done, descending: done, both: done };
    await page.addInitScript(
      ({ size, saved }) => {
        localStorage.setItem("great-ear:intervals", saved);
        document.addEventListener("DOMContentLoaded", () => {
          document.documentElement.style.fontSize = `${size}px`;
        });
      },
      {
        size,
        saved: JSON.stringify({
          version: 1,
          settings: { progressive: true, scale: "minor", mode: "both" },
          progress: {
            major: finished,
            minor: {
              ...finished,
              both: { step: 6, drill: 3, points: 11, newest: 5 },
            },
          },
        }),
      },
    );
    await fixRandom(page);
    await page.goto("/#/intervals");
    await expect(find.levelLine(page)).toHaveText(
      "Level 2 of 3 · Minor both ways",
    );
    const before = (await tidyLayout(page)).answersBelowHeading;
    await answerFirstRight(page);
    await expect(find.announcements(page)).toHaveText([
      "Level up! Minor complete. Next: Chromatic.",
    ]);
    expect((await tidyLayout(page)).answersBelowHeading).toBe(before);

    await page.getByRole("button", { name: "Next" }).click();
    await expect(find.levelLine(page)).toHaveText(
      "Level 3 of 3 · Chromatic ascending",
    );
    await expect(find.announcements(page)).toHaveText([
      "Level 3 of 3: Chromatic (adds m2, TT)",
    ]);
    expect((await tidyLayout(page)).answersBelowHeading).toBe(before);
  });
}

test("resumes a version 1 descending drill and keeps the earned mixed round on reload (#5)", async ({
  page,
}) => {
  const ascending = { step: 4, drill: 1, points: 7, newest: 2 };
  const descending = { step: 2, drill: 0, points: 11, newest: 5 };
  await page.addInitScript(
    (saved) => {
      if (sessionStorage.getItem("seeded")) return;
      localStorage.setItem("great-ear:intervals", saved);
      sessionStorage.setItem("seeded", "1");
    },
    JSON.stringify({
      version: 1,
      settings: { progressive: true, mode: "descending" },
      progress: { major: { ascending, descending } },
    }),
  );
  await fixRandom(page);
  await page.goto("/#/intervals");
  await expect(find.levelLine(page)).toHaveText(
    "Level 1 of 3 · Major descending",
  );
  await expect(find.stepLine(page)).toHaveText("Step 2 of 6 · 11/12 points");
  await openCourse(page);
  await expect(find.courseNext(page)).toContainText([
    "Next round: both directions",
  ]);
  await closePanel(page);
  await answerFirstRight(page);
  await expect(page.getByText("New: both directions")).toBeVisible();
  await page.reload();
  await expect(find.levelLine(page)).toHaveText(
    "Level 1 of 3 · Major both ways",
  );
  await expect(find.stepLine(page)).toHaveText("Step 2 of 6 · 0/12 points");
  const save = await page.evaluate(() =>
    localStorage.getItem("great-ear:intervals"),
  );
  expect(JSON.parse(save ?? "null")).toMatchObject({
    version: 2,
    progress: {
      major: {
        ascending,
        descending,
        melodic: { step: 2, drill: 2, points: 0, newest: 0 },
      },
    },
  });
});

test("the hint skips a passed round and arrows announce each direction (#5)", async ({
  page,
}) => {
  await seedProgress(page, {
    step: 2,
    drill: 0,
    points: 0,
    newest: 0,
    skipDescending: true,
  });
  await page.goto("/#/intervals");
  await openCourse(page);
  await expect(find.courseNext(page)).toHaveText([
    "Next round: both directions",
    "Step 3 adds Perfect 4th",
  ]);
  // Earned moves skip descending here, but the arrows visit every round.
  await closePanel(page);
  const level = page
    .getByRole("status")
    .filter({ hasText: /^Level 1 of 3 · Major/ });
  await moveCourse(page, 1);
  await expect(level).toHaveText("Level 1 of 3 · Major descending");
  await moveCourse(page, 1);
  await expect(level).toHaveText("Level 1 of 3 · Major both ways");
  await moveCourse(page, -1);
  await expect(level).toHaveText("Level 1 of 3 · Major descending");
  await moveCourse(page, -1);
  await expect(level).toHaveText("Level 1 of 3 · Major ascending");
  await expect(find.stepLine(page)).toHaveText("Step 2 of 6 · 0/12 points");
});

test("earns descending without changing the level or interval set (#5)", async ({
  page,
}) => {
  await seedProgress(page, { step: 2, drill: 0, points: 11, newest: 5 });
  await fixRandom(page);
  await page.goto("/#/intervals");
  const level = find.levelLine(page);
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  await expect(level).toHaveText("Level 1 of 3 · Major ascending");
  await answerFirstRight(page);
  await expect(page.getByText("New: descending")).toBeVisible();
  await expect(find.stepLine(page)).toHaveText("Step 2 of 6 · 0/12 points");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(level).toHaveText("Level 1 of 3 · Major descending");
  await expect(answers).toHaveText(["Major 3rd", "Perfect 5th", "Octave"]);
  await openSettings(page);
  await expect(direction(page, "Descending")).toBeChecked();
  await expect(octave(page, "3")).toBeChecked();
  await closePanel(page);
  await page.reload();
  await expect(level).toHaveText("Level 1 of 3 · Major descending");
  await expect(find.stepLine(page)).toHaveText("Step 2 of 6 · 0/12 points");
});

test("› at a completed level moves on to the next (#137)", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  // Major, complete, with no move waiting: as after reaching it
  // by ›, which doesn't move on by itself.
  await page.addInitScript(
    (saved) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem("great-ear:intervals", saved);
        sessionStorage.setItem("seeded", "1");
      }
    },
    JSON.stringify({
      version: 1,
      settings: { progressive: true },
      progress: { major: { both: { step: 10, newest: 0, recent: [] } } },
    }),
  );

  await page.goto("/#/intervals");
  const stepLine = find.stepLine(page);
  const stepUp = page.getByRole("button", { name: "Step up" });
  await expect(stepLine).toHaveText("Major complete");
  const course = await openCourse(page);
  await expect(stepUp).toBeEnabled();

  await expect(find.ladderBar(page).locator(".step")).toHaveCount(6);
  await expect(find.ladderBar(page).locator(".dot")).toHaveCount(0);
  await stepUp.click();
  await course.getByRole("button", { name: "Practise step 4" }).click();
  await expect(
    page.getByText("Level 2 of 3: Minor (adds m3, m6, m7)"),
  ).toBeVisible();
  await expect(find.levelLine(page)).toHaveText(
    "Level 2 of 3 · Minor ascending",
  );
  await openSettings(page);
  await expect(direction(page, "Ascending")).toBeChecked();
  await closePanel(page);
  await expect(stepLine).toHaveText("Step 4 of 6 · 0/12 points");

  // Back through steps 3, 2 and the shorter opening, then to Major.
  await moveCourse(page, -16);
  await expect(stepLine).toHaveText("Step 1 of 6 · 0/12 points");
  await moveCourse(page, -1);
  await expect(find.levelLine(page)).toHaveText("Level 1 of 3 · Major");
  await openSettings(page);
  await expect(direction(page, "Both ways")).toBeChecked();
  await closePanel(page);
  await expect(stepLine).toHaveText("Major complete");
  await moveCourse(page, -34);
  await expect(stepLine).toHaveText("Step 1 of 6 · 0/12 points");
  await openCourse(page);
  await expect(page.getByRole("button", { name: "Step down" })).toBeDisabled();

  expect(errors).toEqual([]);
});

/** Seeds a progressive save of melodic Major at this progress. */
async function seedProgress(page: Page, progress: object): Promise<void> {
  await page.addInitScript(
    (saved) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem("great-ear:intervals", saved);
        sessionStorage.setItem("seeded", "1");
      }
    },
    JSON.stringify({
      version: 2,
      settings: { progressive: true },
      progress: { major: { melodic: progress } },
    }),
  );
}

/**
 * Each step of the ladder bar, in order: whether it's open, its width and
 * height, and how full each of its drills is, from 0 to 1. It waits for the
 * fold's animations to finish first. The fill's width is set from script,
 * which the security headers allow.
 */
async function ladderSteps(page: Page) {
  await find
    .ladderBar(page)
    .evaluate((bar) =>
      Promise.all(
        bar
          .getAnimations({ subtree: true })
          .map((animation) => animation.finished),
      ),
    );
  return page
    .getByTestId("ladder-bar")
    .locator(".step")
    .evaluateAll((all) =>
      all.map((step) => {
        const box = step.getBoundingClientRect();
        return {
          open: step.classList.contains("open"),
          width: box.width,
          height: box.height,
          fills: Array.from(step.querySelectorAll(".drill")).map((drill) => {
            const fill = drill.querySelector(".fill");
            const whole = drill.getBoundingClientRect().width;
            return fill && whole > 0
              ? fill.getBoundingClientRect().width / whole
              : -1;
          }),
        };
      }),
    );
}

test("shows the ladder as a bar, filling towards the next step", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  // Major's step 2, first drill, with 6 of the 12 points needed.
  await seedProgress(page, { step: 2, drill: 0, points: 6, newest: 2 });
  await page.goto("/#/intervals");
  const panel = await openCourse(page);

  // 6 steps: step 1 a full dot, step 2 open into its 6 drills, the
  // rest empty dots.
  const steps = await ladderSteps(page);
  expect(steps.map((step) => step.open)).toEqual([
    false,
    true,
    false,
    false,
    false,
    false,
  ]);
  expect(steps[0]?.fills).toEqual([1, 1, 1, 1]);
  expect(steps[1]?.fills[0]).toBeCloseTo(0.5, 2);
  expect(steps[1]?.fills.slice(1)).toEqual([0, 0, 0, 0, 0]);
  for (const later of steps.slice(2)) {
    expect(later.fills).toEqual([0, 0, 0, 0, 0, 0]);
  }
  await expect(
    page
      .getByTestId("ladder-bar")
      .locator(".step")
      .nth(1)
      .locator(".drill")
      .first(),
  ).toHaveClass(/current/);

  // Complete: every step open and full. Moving from a partly completed
  // round warns about the saved progress before committing the change.
  const stepUp = page.getByRole("button", { name: "Step up" });
  for (let i = 0; i < 30; i++) await stepUp.click();
  await expect(panel.getByRole("heading", { name: "Complete" })).toBeVisible();
  await expect(
    panel.getByRole("button", { name: "Start new round" }),
  ).toBeVisible();
  await expect(panel.getByRole("status")).toContainText(
    "Starting a new round resets your Major round progress (6 of 12 points).",
  );
  const full = await ladderSteps(page);
  await panel.getByRole("button", { name: "Start new round" }).click();
  await expect(find.stepLine(page)).toHaveText("Major complete");
  await expect(page.locator(".step-caption")).toContainText("Complete");
  await expect(page.locator(".progress-toggle")).toHaveText("Major");
  expect(full.every((step) => step.open)).toBe(true);
  expect(full.flatMap((step) => step.fills).every((fill) => fill === 1)).toBe(
    true,
  );

  expect(errors).toEqual([]);
});

test("draws passed and later steps as dots, and the current one as its drills", async ({
  page,
}) => {
  await seedProgress(page, { step: 3, drill: 3, newest: 0, recent: [] });
  await page.goto("/#/intervals");
  await openCourse(page);

  const steps = await ladderSteps(page);
  expect(steps).toHaveLength(6);
  for (const [i, step] of steps.entries()) {
    expect(step.height).toBeGreaterThan(0);
    if (i === 2) {
      // Open: much wider than the dots, and its drills too.
      expect(step.width).toBeGreaterThan(step.height * 8);
    } else {
      expect(step.width).toBeCloseTo(step.height, 0);
    }
  }
  // Step 3's three middle drills passed, the low octave's current and empty.
  expect(steps[2]?.fills).toEqual([1, 1, 1, 0, 0, 0]);
  await closePanel(page);
  await expect(find.stepLine(page)).toHaveText(
    "Step 3 of 6 · low octave · 0/12 points",
  );
});

test("folds one step shut and opens the next when it moves on", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await seedProgress(page, { step: 1, drill: 3, newest: 0, recent: [] });
  await page.goto("/#/intervals");
  const panel = await openCourse(page);
  const step = find.ladderBar(page).locator(".step");

  expect((await ladderSteps(page)).map((s) => s.open)).toEqual([
    true,
    false,
    false,
    false,
    false,
    false,
  ]);
  // The width changes with a transition, both ways.
  const transition = await step
    .first()
    .evaluate((el) => getComputedStyle(el).transitionProperty);
  expect(transition).toContain("flex-grow");

  // › to step 2: step 1 shuts into a full dot, step 2 opens.
  await page.getByRole("button", { name: "Step up" }).click();
  await expect(panel.getByText("Major · melodic · Step 2")).toBeVisible();
  await expect(panel.getByText("0 / 12 points")).toBeVisible();
  await expect(
    panel.getByRole("button", { name: "Ascending", pressed: true }),
  ).toBeVisible();
  const moved = await ladderSteps(page);
  expect(moved.map((s) => s.open)).toEqual([
    false,
    true,
    false,
    false,
    false,
    false,
  ]);
  expect(moved[0]?.width).toBeCloseTo(moved[0]?.height ?? 0, 0);
  expect(moved[0]?.fills).toEqual([1, 1, 1, 1]);

  // ‹ back: step 1 opens again at its last drill.
  await page.getByRole("button", { name: "Step down" }).click();
  await expect(panel.getByText("Major · melodic · Step 1")).toBeVisible();
  await expect(panel.getByText("0 / 12 points")).toBeVisible();
  await expect(
    panel.getByRole("button", { name: "All octaves", pressed: true }),
  ).toBeVisible();
  const back = await ladderSteps(page);
  expect(back.map((s) => s.open)).toEqual([
    true,
    false,
    false,
    false,
    false,
    false,
  ]);
  expect(back[0]?.fills).toEqual([1, 1, 1, 0]);

  expect(errors).toEqual([]);
});

/** The keycap after an answer's name, as CSS draws it, or "none". The
 * keycap is only drawn, so the label is found by its class. */
async function keycap(answer: Locator): Promise<string> {
  return answer
    .locator(".answer-label")
    .evaluate((label) => getComputedStyle(label, "::after").content);
}

test("answers, plays and goes on with the keyboard", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");

  const nowPlaying = page.getByText(/^Playing: /);
  const fifth = page.getByRole("button", { name: "Perfect 5th" });

  // Each answer shows its key, and tells screen readers about it, without
  // changing its name. Minor intervals use the letter under the number.
  await expect(fifth).toHaveAttribute("aria-keyshortcuts", "5");
  expect(await keycap(fifth)).toContain('"5"');
  await expect(
    page.getByRole("button", { name: "Perfect 5th", exact: true }),
  ).toBeVisible();

  // Nothing to answer before the question has been heard.
  await page.keyboard.press("Digit5");
  await checkCount(page, 0);

  // A plays it.
  await page.keyboard.press("KeyA");
  await expect(page.getByRole("button", { name: "Replay" })).toBeVisible();
  await expect(answers.first()).toBeEnabled();

  // E is a minor 3rd, which the Major group doesn't ask: nothing happens.
  await page.keyboard.press("KeyE");
  await checkCount(page, 0);

  await page.keyboard.press("Digit5");
  await checkCount(page, 1);
  await expect(page.getByText(/^(Correct|Not quite):/)).toBeVisible();

  // After answering, the keys play their interval, and A replays.
  await page.keyboard.press("Digit3");
  await expect(nowPlaying).toHaveText(/^Playing: Major 3rd/);
  await page.keyboard.press("KeyA");
  await expect(nowPlaying).toHaveText(/, the one asked$/);
  await checkCount(page, 1);

  // C compares after a wrong answer, and does nothing after a right one.
  await page.keyboard.press("KeyC");
  if (await page.getByText(/^Not quite:/).isVisible()) {
    await expect(nowPlaying).toHaveText(
      /^Playing: Perfect 5th \(.*\), your choice$/,
    );
  } else {
    await expect(nowPlaying).not.toHaveText(/your choice/);
  }

  // Enter goes on to the next question, which plays by itself. (Space
  // does too; see below.)
  await page.keyboard.press("Enter");
  await expect(page.getByText(/^(Correct|Not quite):/)).toBeHidden();
  await expect(answers.first()).toBeEnabled();

  // In the settings, keys keep their usual jobs: Space toggles an interval,
  // and a number doesn't answer.
  await openSettings(page);
  const chip = intervalChip(page, "Major 3rd");
  await expect(chip).toBeEnabled({ timeout: 5_000 });
  await chip.focus();
  await page.keyboard.press("Space");
  await expect(chip).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Digit5");
  await checkCount(page, 1);
  await applySettings(page);
  // If the Major 3rd was being asked, removing it replaced the question,
  // which has to be heard before it can be answered.
  await page.getByRole("button", { name: /^(Play|Replay)$/ }).click();
  await expect(answers.first()).toBeEnabled();

  await page.getByRole("button", { name: "Perfect 4th" }).click();
  await checkCount(page, 2);

  // An answer reached with Tab is pressed by Space, as usual: it plays
  // that interval rather than going on.
  const other = answers.filter({ hasNotText: "✓" }).first();
  const name = (await other.innerText()).replace("✗", "").trim();
  await other.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(other).toBeFocused();
  await page.keyboard.press("Space");
  await expect(nowPlaying).toHaveText(new RegExp(`^Playing: ${name} \\(`));
  await checkCount(page, 2);

  // A clicked button keeps focus, but Space still goes on to the next
  // question rather than pressing it.
  await answers.filter({ hasText: "✓" }).click();
  await page.keyboard.press("Space");
  await expect(page.getByText(/^(Correct|Not quite):/)).toBeHidden();
  await expect(answers.filter({ hasText: /[✓✗]/ })).toHaveCount(0);

  expect(errors).toEqual([]);
});

test.describe("in a narrow window with a mouse", () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test("fits the buttons and their keys on screen", async ({ page }) => {
    await page.goto("/#/intervals");
    const answers = page
      .getByRole("group", { name: "Answers" })
      .getByRole("button");
    const fifth = page.getByRole("button", { name: "Perfect 5th" });
    // Keycaps show here: a mouse, not a touch screen.
    expect(await keycap(fifth)).toContain('"5"');

    // A wrong answer, so Compare joins Next. Six in seven
    // questions aren't the Major 2nd; the test fails rather than hangs.
    await page.getByRole("button", { name: "Play", exact: true }).click();
    for (let tries = 0; ; tries++) {
      expect(tries).toBeLessThan(20);
      await answers.first().click();
      // Wait for the answer to show before reading which it was.
      await expect(page.getByText(/^(Correct|Not quite):/)).toBeVisible();
      if (await page.getByText(/^Not quite:/).isVisible()) break;
      await page.getByRole("button", { name: "Next" }).click();
      await expect(answers.first()).toBeEnabled();
    }
    await expect(page.getByRole("button", { name: "Compare" })).toBeVisible();

    // Nothing runs off the side, and every button is fully on screen.
    // Only layout is measured here, so the answer labels are found by their
    // class.
    const layout = await page.evaluate(() => {
      const root = document.documentElement;
      const buttons = [
        ...document.querySelectorAll(
          '.controls button, [aria-label="Answers"] button',
        ),
      ];
      // An answer's name on one line: its pieces all share a top.
      const lines = [...document.querySelectorAll(".answer-label")].map(
        (label) => {
          const range = document.createRange();
          range.selectNodeContents(label);
          const tops = [...range.getClientRects()].map((r) =>
            Math.round(r.top + r.height / 2),
          );
          return Math.max(...tops) - Math.min(...tops) < 8 ? 1 : 2;
        },
      );
      return {
        sideways: root.scrollWidth - root.clientWidth,
        offScreen: buttons.filter(
          (b) => b.getBoundingClientRect().right > root.clientWidth,
        ).length,
        lines,
      };
    });
    expect(layout.sideways).toBe(0);
    expect(layout.offScreen).toBe(0);
    expect(layout.lines.every((n) => n === 1)).toBe(true);
  });
});

test.describe("on a wide screen", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("keeps every answer on one line, and nothing moves on answering", async ({
    page,
  }) => {
    await page.goto("/#/intervals");
    // Chromatic has every name, the longest included.
    await openSettings(page);
    await page.getByRole("radio", { name: "Chromatic", exact: true }).check();
    await applySettings(page);
    const answers = page
      .getByRole("group", { name: "Answers" })
      .getByRole("button");
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(answers.first()).toBeEnabled();
    const height = async () =>
      (await page.getByRole("group", { name: "Answers" }).boundingBox())
        ?.height;
    const before = await height();

    // Answering the 5th marks it, right or wrong: the widest marked name.
    await page.getByRole("button", { name: "Perfect 5th" }).click();
    await expect(page.getByText(/^(Correct|Not quite):/)).toBeVisible();
    await expect(answers.filter({ hasText: /[✓✗]/ }).first()).toBeVisible();
    expect(await height()).toBe(before);

    // Only layout is measured here, so the labels and marks are found by
    // their class.
    const layout = await page.evaluate(() =>
      [...document.querySelectorAll('[aria-label="Answers"] button')].map(
        (button) => {
          const label = button.querySelector(".answer-label");
          const range = document.createRange();
          if (label) range.selectNodeContents(label);
          const rects = [...range.getClientRects()];
          const middles = rects.map((r) => r.top + r.height / 2);
          const mark = button.querySelector(".mark")?.getBoundingClientRect();
          return {
            name: label?.textContent?.trim(),
            oneLine: Math.max(...middles) - Math.min(...middles) < 8,
            // The mark sits left of the name and the play icon to the right.
            clear: mark
              ? Math.min(...rects.map((r) => r.left)) - mark.right
              : null,
            right:
              button.querySelector(".play-icon")!.getBoundingClientRect().left -
              Math.max(...rects.map((r) => r.right)),
          };
        },
      ),
    );
    expect(layout.filter((answer) => !answer.oneLine)).toEqual([]);
    for (const { name, clear, right } of layout) {
      expect(right, name).toBeGreaterThan(0);
      if (clear !== null) expect(clear, name).toBeGreaterThan(0);
    }
  });
});

test("answer names stay put when replay becomes available", async ({
  page,
}) => {
  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  // Where each name's text starts, left to right on the page. Only layout is
  // measured, so the labels are found by their class.
  const starts = () =>
    page.evaluate(() =>
      [...document.querySelectorAll(".answer-label")].map((label) => {
        const text = [...label.childNodes].find(
          (node) => node.nodeType === Node.TEXT_NODE,
        );
        const range = document.createRange();
        if (text) range.selectNodeContents(text);
        return Math.round(range.getBoundingClientRect().left);
      }),
    );

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(answers.first()).toBeEnabled();
  // Replay icons should not shift the text when they appear.
  await expect(answers.locator(".play-icon")).toHaveCount(0);
  const before = await starts();

  await answers.first().click();
  await expect(answers.locator(".play-icon")).toHaveCount(7);
  expect(await starts()).toEqual(before);
});

test.describe("on a phone", () => {
  // A touch screen, as on a phone; the browser stays Chromium.
  const { viewport, deviceScaleFactor, isMobile, hasTouch } =
    devices["Pixel 7"];
  test.use({ viewport, deviceScaleFactor, isMobile, hasTouch });

  test("shows no keys, as there's no keyboard", async ({ page }) => {
    await page.goto("/#/intervals");
    const fifth = page.getByRole("button", { name: "Perfect 5th" });
    await expect(fifth).toBeVisible();
    expect(await keycap(fifth)).toBe("none");
  });
});

test("switches from Chromatic to Blues under More scales and returns to Major", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  const more = page.getByRole("combobox", { name: "More scales" });
  await expect(answers).toHaveCount(7);
  await openSettings(page);
  await expect(more).toHaveValue("");

  const chromatic = page.getByRole("radio", { name: "Chromatic", exact: true });
  await chromatic.check();
  const chips = intervalChips(page);
  await expect(chips).toHaveCount(12);
  await expect(chips.first()).toHaveAccessibleName(/^Minor 2nd, /);
  await expect(intervalChips(page, true)).toHaveCount(12);
  await expect(page.getByRole("radio", { name: "Major" })).not.toBeChecked();
  await applySettings(page);
  await openSettings(page);
  await expect(chromatic).toBeChecked();
  await expect(more).toHaveValue("");
  await closePanel(page);
  // All 12, from the smallest to the octave.
  await expect(answers).toHaveText([
    "Minor 2nd",
    "Major 2nd",
    "Minor 3rd",
    "Major 3rd",
    "Perfect 4th",
    "Tritone",
    "Perfect 5th",
    "Minor 6th",
    "Major 6th",
    "Minor 7th",
    "Major 7th",
    "Octave",
  ]);

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("button", { name: "Tritone" }).click();
  await expect(page.getByText(/^(Correct|Not quite):/)).toBeVisible();
  const stats = await openStats(page);
  await expect(stats.getByTestId("totals")).toHaveText(/^1 answered,/);
  // The stats list all 12 as well.
  await expect(stats.locator(".pairbars strong")).toHaveCount(12);
  await closePanel(page);

  // Blues: six intervals, the tritone among them.
  await openSettings(page);
  await more.selectOption({ label: "Blues" });
  await applySettings(page);
  await expect(answers).toHaveText([
    "Minor 3rd",
    "Perfect 4th",
    "Tritone",
    "Perfect 5th",
    "Minor 7th",
    "Octave",
  ]);

  // Back to Major: seven answers, the menu empty again, the tally kept.
  await openSettings(page);
  await page.getByRole("radio", { name: "Major", exact: true }).check();
  await expect(more).toHaveValue("");
  await applySettings(page);
  await expect(answers).toHaveCount(7);
  await expectTotals(page, /^1 answered,/);

  expect(errors).toEqual([]);
});

test("practises only the chosen intervals, and remembers them", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  const settings = await openSettings(page);
  const chip = (name: string) => intervalChip(page, name);
  const all = settings.getByRole("button", { name: "Select all", exact: true });
  await expect(intervalChips(page, true)).toHaveCount(7);
  // Only the 4th and 5th.
  for (const name of [
    "Major 2nd",
    "Major 3rd",
    "Major 6th",
    "Major 7th",
    "Octave",
  ]) {
    await chip(name).click();
  }
  // At least two stay on.
  await expect(chip("Perfect 4th")).toHaveAttribute("aria-pressed", "true");
  await expect(chip("Perfect 4th")).toBeDisabled();
  await expect(chip("Perfect 5th")).toBeDisabled();
  await expect(chip("Octave")).toBeEnabled();

  await expect(all).toBeEnabled();
  await applySettings(page);
  await expect(answers).toHaveText(["Perfect 4th", "Perfect 5th"]);
  // Every question asks one of them.
  const feedback = page.getByText(/^(Correct|Not quite):/);
  for (let i = 0; i < 4; i++) {
    await page.getByRole("button", { name: i ? "Replay" : "Play" }).click();
    await answers.first().click();
    await expect(feedback).toHaveText(/(it was|Correct:) Perfect (4th|5th) /);
    await page.getByRole("button", { name: "Next" }).click();
  }

  // Minor has both: the choice carries over. And it's remembered.
  await openSettings(page);
  await page.getByRole("radio", { name: "Minor", exact: true }).check();
  await applySettings(page);
  await expect(answers).toHaveText(["Perfect 4th", "Perfect 5th"]);
  await page.reload();
  await expect(answers).toHaveText(["Perfect 4th", "Perfect 5th"]);
  await openSettings(page);
  await expect(
    settings.getByRole("radio", { name: "Minor", exact: true }),
  ).toBeChecked();
  await expect(chip("Perfect 4th")).toHaveAttribute("aria-pressed", "true");
  await expect(chip("Perfect 5th")).toHaveAttribute("aria-pressed", "true");
  await expect(intervalChips(page, true)).toHaveCount(2);
  // All of the group again.
  await all.click();
  await expect(intervalChips(page, true)).toHaveCount(7);
  await applySettings(page);
  await expect(answers).toHaveCount(7);
  expect(errors).toEqual([]);
});

test("adds 9ths to free melodic practice and fits all 14 answers at 360 px (#4)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/intervals");
  await openSettings(page);
  await page.getByRole("radio", { name: "Chromatic", exact: true }).check();
  const ninths = page.getByRole("group", { name: "9ths" });
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  await applySettings(page);
  await expect(answers).toHaveCount(12);
  await openSettings(page);
  await ninths.getByRole("button", { name: "Minor 9th" }).click();
  await ninths.getByRole("button", { name: "Major 9th" }).click();
  await applySettings(page);
  await expect(answers).toHaveCount(14);
  await expect(answers.nth(12)).toHaveText("Minor 9th");
  await expect(answers.nth(13)).toHaveText("Major 9th");
  await openSettings(page);
  await intervalChip(page, "Minor 2nd").click();
  await applySettings(page);
  await expect(answers).toHaveCount(13);
  await openSettings(page);
  await page.getByRole("button", { name: "Select all", exact: true }).click();
  await applySettings(page);
  await expect(answers).toHaveCount(14);

  await page.reload();
  await expect(answers).toHaveCount(14);
  await openSettings(page);
  await expect(
    page.getByRole("radio", { name: "Chromatic", exact: true }),
  ).toBeChecked();
  await expect(ninths.getByRole("button", { pressed: true })).toHaveCount(2);
  await closePanel(page);
  const fit = () =>
    answers.evaluateAll(
      (buttons) =>
        document.documentElement.scrollWidth <= window.innerWidth &&
        buttons.every((button) => {
          const box = button.getBoundingClientRect();
          return (
            box.left >= 0 &&
            box.right <= window.innerWidth &&
            button.scrollWidth <= button.clientWidth
          );
        }),
    );
  expect(await fit()).toBe(true);

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await answers.last().click();
  await expect(find.result(page)).toBeVisible();
  expect(await fit()).toBe(true);
});

test("leaves 9ths out of harmonic practice and the course (#4)", async ({
  page,
}) => {
  await page.goto("/intervals");
  const chip = intervalChip(page, "Major 9th");
  const answer = page.getByRole("button", { name: "Major 9th" });
  await openSettings(page);
  await chip.click();
  await applySettings(page);
  await expect(answer).toBeVisible();
  await openSettings(page);
  await page.getByRole("radio", { name: /Harmonic/ }).check();
  await expect(chip).toHaveCount(0);
  await applySettings(page);
  await expect(answer).toHaveCount(0);
  await openSettings(page);
  await page.getByRole("radio", { name: /Melodic/ }).check();
  await chip.click();
  await applySettings(page);
  await expect(answer).toBeVisible();
  const course = await openCourse(page);
  await course.getByRole("button", { name: /^Resume step 1/ }).click();
  await openSettings(page);
  await expect(chip).toHaveCount(0);
  await closePanel(page);
  await expect(answer).toHaveCount(0);
  await expect(find.stepLine(page)).toContainText("Step 1 of 6");
});

test("distinguishes a major 9th from a major 2nd in feedback and Compare (#4)", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Math.random = () => 0.99;
    localStorage.setItem(
      "great-ear:intervals",
      JSON.stringify({
        version: 1,
        settings: { key: { root: "C", octave: 4 }, intervals: ["2M", "9M"] },
      }),
    );
  });
  await page.goto("/intervals");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("button", { name: "Major 2nd" }).click();
  await expect(find.result(page)).toHaveText(
    "Not quite: it was Major 9th (C4 ↑ D5). You chose Major 2nd.",
  );
  await page.getByRole("button", { name: "Compare" }).click();
  await expect(
    page.getByText("Playing: Major 2nd (C4 ↑ D4), your choice"),
  ).toBeVisible();
  await expect(
    page.getByText("Playing: Major 9th, the one asked"),
  ).toBeVisible();
  await expect(
    find.keyboard(page).locator('[data-midi="74"].lit'),
  ).toBeVisible();
});

test("answers a descending minor 9th with O (#4)", async ({ page }) => {
  await page.addInitScript(() => {
    Math.random = () => 0;
    localStorage.setItem(
      "great-ear:intervals",
      JSON.stringify({
        version: 1,
        settings: {
          key: { root: "C", octave: 4 },
          mode: "descending",
          intervals: ["9m", "9M"],
        },
      }),
    );
  });
  await page.goto("/intervals");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByRole("button", { name: "Minor 9th" })).toBeEnabled();
  await page.keyboard.press("o");
  await expect(find.result(page)).toHaveText("Correct: Minor 9th (D♭5 ↓ C4)");
  await expect(
    find.keyboard(page).locator('[data-midi="73"].lit'),
  ).toBeVisible();
});

test("plays harmonic intervals, both notes together", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/#/intervals");
  await openSettings(page);
  const direction = page.getByRole("radio", { name: "Ascending" });
  await expect(page.getByRole("radio", { name: "Melodic" })).toBeChecked();
  await expect(direction).toBeVisible();

  await page.getByRole("radio", { name: "Harmonic" }).check();
  // Notes together don't go up or down: the direction setting goes.
  await expect(direction).toBeHidden();
  await applySettings(page);
  await expect(page.locator(".exercise-mode")).toHaveText("Harmonic");
  await expect(
    page.getByText(
      "Listen to two notes played together, and name the interval.",
    ),
  ).toBeVisible();

  await page.getByRole("button", { name: "Play", exact: true }).click();
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  await answers.first().click();
  // The notes, lower first, joined with a +.
  const feedback = page.getByText(/^(Correct|Not quite):.* \((\S+) \+ (\S+)\)/);
  await expect(feedback).toBeVisible();
  const root = /\((\S+) \+/.exec(await feedback.innerText())?.[1] ?? "";
  await expect(
    page.getByText(`Tap an interval to hear it with ${root}.`),
  ).toBeVisible();
  // Split works on any card, regardless of which playback mode grading chose.
  await find.actionBar(page).getByRole("button", { name: "Split" }).click();
  const other = answers.filter({ hasNotText: "✓" }).last();
  const label = await other.locator(".answer-label").innerText();
  await other.click();
  await expect(find.nowPlaying(page)).toHaveText(label + " · Together");
  await expect(page.locator(".interval-readout strong")).toContainText(label);
  await find.actionBar(page).getByRole("button", { name: "Together" }).click();
  await expect(page.getByText(/^Playing: .*\+/)).toBeVisible();

  // Counted apart. Switching back to melodic still leaves the harmonic
  // result available in the Harmonic tab.
  const stats = await openStats(page);
  const tab = (name: string) => stats.getByRole("radio", { name, exact: true });
  await expect(tab("Harmonic")).toBeChecked();
  const summary = stats.locator(".summary");
  await expect(summary).toContainText(/[01] of 1 correct/);
  const counted = stats
    .locator(".barline")
    .filter({ hasText: /[01]\/1 · (0|100)%/ });
  await expect(counted).toHaveCount(1);
  await expect(counted.getByRole("img", { name: "Harmonic" })).toBeVisible();
  await closePanel(page);
  await openSettings(page);
  await page.getByRole("radio", { name: /Melodic/ }).check();
  await expect(direction).toBeVisible();
  await applySettings(page);
  await openStats(page);
  await expect(tab("Melodic")).toBeChecked();
  await expect(
    stats.getByRole("heading", { name: "No melodic answers yet" }),
  ).toBeVisible();
  await expect(counted).toHaveCount(0);
  await tab("Harmonic").check();
  await expect(counted).toHaveCount(1);
  await expect(stats.getByTestId("totals")).toHaveText(/^1 answered,/);
  expect(errors).toEqual([]);
});

test("remembers settings and stats after a reload, until reset", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/#/intervals");
  const totals = page.getByTestId("totals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  await openStats(page);
  await expect(page.getByRole("button", { name: "Reset stats" })).toBeHidden();
  await closePanel(page);

  // Change some settings and answer once.
  const settings = await openSettings(page);
  const minor = settings.getByRole("radio", { name: "Minor", exact: true });
  const descending = direction(page, "Descending");
  await minor.check();
  await descending.check();
  await octave(page, "2").check();
  await applySettings(page);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await answers.first().click();
  await expectTotals(page, /^1 answered,/);

  // A new visit carries on with the same settings and stats, a new question.
  const checkSetup = async () => {
    await openSettings(page);
    await expect(minor).toBeChecked();
    await expect(descending).toBeChecked();
    await expect(octave(page, "2")).toBeChecked();
    await closePanel(page);
  };
  await page.reload();
  await checkSetup();
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  await openStats(page);
  await expect(totals).toHaveText(/^1 answered,/);
  // Reset asks first and focuses the safe choice. Cancel preserves the tally.
  const reset = page.getByRole("button", { name: "Reset stats" });
  await reset.click();
  const cancel = page.getByRole("button", { name: "Cancel" });
  await expect(cancel).toBeFocused();
  await cancel.click();
  await expect(reset).toBeFocused();
  await expect(totals).toHaveText(/^1 answered,/);
  await reset.click();
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "No answers yet" }),
  ).toBeFocused();
  await expect(reset).toHaveCount(0);
  await expect(totals).toHaveText(/^0 answered,/);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: "Your stats" })).toBeFocused();

  // The reset is remembered too, and the settings stay.
  await page.reload();
  await expectTotals(page, /^0 answered,/);
  await checkSetup();

  expect(errors).toEqual([]);
});

test("starts afresh from a broken or foreign save", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem("great-ear:intervals", "{ not json");
  });

  await page.goto("/#/intervals");
  await expectTotals(page, /^0 answered,/);
  await openSettings(page);
  await expect(page.getByRole("radio", { name: "Major" })).toBeChecked();
  await closePanel(page);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByRole("button", { name: "Replay" })).toBeVisible();

  expect(errors).toEqual([]);
});

test.describe("on a phone-sized screen", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("keeps practice visible and opens settings on demand", async ({
    page,
  }) => {
    await page.goto("/#/intervals");
    await expect(
      page.getByRole("button", { name: "Settings", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Resume course" }),
    ).toBeVisible();
    await expect(page.locator(".exercise-mode")).toHaveText(/ascending/i);
    await expect(settingsPanel(page)).toBeHidden();
    await expect(
      page.getByRole("button", { name: "Play", exact: true }),
    ).toBeInViewport();
    const settings = await openSettings(page);
    await expect(
      settings.getByRole("radio", { name: "Major", exact: true }),
    ).toBeChecked();
    await expect(octave(page, "4")).toBeChecked();
    await expect(direction(page, "Ascending")).toBeChecked();
  });
});

/**
 * With the page at its top: how far the answers are below the heading,
 * where the button bar's bottom edge is on the screen, and how tall the
 * page is. Measured from the heading, so it doesn't matter whether the
 * build line above it has arrived yet.
 */
function tidyLayout(page: Page) {
  return page.evaluate(() => {
    window.scrollTo(0, 0);
    const rect = (selector: string) =>
      document.querySelector(selector)?.getBoundingClientRect();
    return {
      answersBelowHeading: Math.round(
        (rect('[aria-label="Answers"]')?.top ?? NaN) - (rect("h2")?.top ?? NaN),
      ),
      barBottom: Math.round(rect(".action-bar")?.bottom ?? NaN),
      pageHeight: document.documentElement.scrollHeight,
    };
  });
}

test("keeps the answers in place, with the buttons in a bar at the bottom, on a phone (#174)", async ({
  page,
}) => {
  // A short screen, so the page is sure to be taller than it.
  await page.setViewportSize({ width: 390, height: 520 });
  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  const bar = find.actionBar(page);
  const slot = find.resultSlot(page);

  // Before an answer: what to do, and only Play in the bar.
  await expect(slot.getByText(/name the interval\.$/)).toBeVisible();
  await expect(bar.getByRole("button")).toHaveText(["Play"]);
  await bar.getByRole("button", { name: "Play", exact: true }).click();
  await expect(answers.first()).toBeEnabled();
  const before = await tidyLayout(page);
  // The bar is at the bottom of the screen, though the page goes on under it.
  expect(before.pageHeight).toBeGreaterThan(520);
  expect(before.barBottom).toBe(520);

  // An answer: the result takes the instruction's place, Next joins the
  // bar, and the answers stay where they were.
  await answers.first().click();
  await expect(slot.getByText(/^(Correct|Not quite):/)).toBeVisible();
  await expect(slot.getByText(/name the interval\.$/)).toHaveCount(0);
  await expect(bar.getByRole("button", { name: "Next" })).toBeVisible();
  const after = await tidyLayout(page);
  expect(after.answersBelowHeading).toBe(before.answersBelowHeading);
  expect(after.barBottom).toBe(520);
});

test("keeps Play in place when opening and closing desktop settings (#174)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/#/intervals");
  const play = find
    .actionBar(page)
    .getByRole("button", { name: "Play", exact: true });
  await expect(play).toBeInViewport({ ratio: 1 });
  const before = await play.boundingBox();
  const panel = await openSettings(page);
  await expect(panel).toBeInViewport();
  await expect(
    panel.getByRole("button", { name: "Apply changes" }),
  ).toBeInViewport({ ratio: 1 });
  await closePanel(page);
  await expect(play).toBeInViewport({ ratio: 1 });
  expect(await play.boundingBox()).toEqual(before);
});

test("shows what to do until a question is heard", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/#/intervals");
  const todo = page.getByText(/^Listen to two notes/);
  const answers = page.getByRole("group", { name: "Answers" });
  await expect(todo).toBeVisible();
  const before = await answers.boundingBox();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(answers.getByRole("button").first()).toBeEnabled();
  await expect(todo).toHaveCount(0);
  // Its room is kept, so the answers don't move.
  expect(await answers.boundingBox()).toEqual(before);

  // It doesn't return with the next question.
  await answers.getByRole("button").first().click();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(find.result(page)).toHaveCount(0);
  await expect(todo).toHaveCount(0);

  // Another kind of question says what to do again.
  await openSettings(page);
  await page.getByRole("radio", { name: "Harmonic" }).check();
  await applySettings(page);
  await expect(todo).toHaveText(/played together/);
});

test.describe("the keyboard (#22)", () => {
  /** The notes in the result, "C4 ↑ E4", lower first. */
  async function resultNotes(page: Page): Promise<string[]> {
    const text = await find.result(page).innerText();
    const notes = /\((\S+) ([↑↓+]) (\S+)\)/.exec(text);
    if (!notes?.[1] || !notes[3]) throw new Error("no notes in the result");
    return notes[2] === "↓" ? [notes[3], notes[1]] : [notes[1], notes[3]];
  }

  /** Notes as the keys name them, without the octave, in any order. */
  function keyNames(notes: readonly string[]): string[] {
    return notes.map((note) => note.replace(/-?\d+$/, "")).sort();
  }

  async function litNames(page: Page): Promise<string[]> {
    return (await find.litKeyNames(page).allTextContents()).sort();
  }

  /**
   * Records which keys are lit each time the page changes, as MIDI
   * numbers, lowest first; `litLog` reads the record. It watches the page,
   * not the keyboard, as the keyboard comes and goes with the answer (#29).
   */
  async function watchLit(page: Page): Promise<void> {
    await page.evaluate(() => {
      const log: number[][] = [];
      (window as unknown as { litLog: number[][] }).litLog = log;
      new MutationObserver(() => {
        log.push(
          [...document.querySelectorAll<SVGGElement>(".keyboard .lit")]
            .map((key) => Number(key.dataset.midi))
            .sort((a, b) => a - b),
        );
      }).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
      });
    });
  }

  function litLog(page: Page): Promise<number[][]> {
    return page.evaluate(
      () => (window as unknown as { litLog: number[][] }).litLog,
    );
  }

  /** Practises only the 4th and 5th, and answers the 5th until it's wrong. */
  async function answerWrongly(page: Page): Promise<void> {
    await fourthAndFifth(page);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    for (let tries = 0; ; tries++) {
      // 2⁻³⁰ that it's never wrong; the test fails rather than hangs.
      expect(tries).toBeLessThan(30);
      await page.getByRole("button", { name: "Perfect 5th" }).click();
      await expect(find.result(page)).toBeVisible();
      if (await page.getByText(/^Not quite:/).isVisible()) return;
      await page.getByRole("button", { name: "Next" }).click();
      await expect(find.result(page)).toBeHidden();
    }
  }

  test("stays dark until an answer, then names the interval's two notes", async ({
    page,
  }) => {
    await page.goto("/#/intervals");
    const keyboard = find.keyboard(page);
    // No keyboard at all before an answer, so nothing on it, its place
    // included, can give the answer away (#29).
    await expect(keyboard).toHaveCount(0);

    // Play and Replay light nothing before an answer, and the settings
    // come back once the sound is over.
    await watchLit(page);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.getByRole("button", { name: "Replay" }).click();
    const wave = page.locator(".listening-wave");
    await expect(wave).toHaveClass(/\bactive\b/);
    await expect(wave).not.toHaveClass(/\bactive\b/, { timeout: 5000 });
    await openSettings(page);
    await expect(intervalChips(page).first()).toBeEnabled();
    await closePanel(page);
    expect((await litLog(page)).flat()).toEqual([]);
    await expect(keyboard).toHaveCount(0);

    // After an answer, right or wrong: both notes by name, a dot on the
    // root, and the keyboard starting on the root, or the white key just
    // below a black one (#29).
    await page
      .getByRole("group", { name: "Answers" })
      .getByRole("button")
      .first()
      .click();
    const notes = await resultNotes(page);
    await expect.poll(() => litNames(page)).toEqual(keyNames(notes));
    const marks = keyboard.locator("g:has(> .mark)");
    await expect(marks).toHaveCount(1);
    const root = Number(await marks.getAttribute("data-midi"));
    const lit = (await litLog(page)).at(-1) ?? [];
    expect(root).toBe(Math.min(...lit));
    const start = await keyboard
      .locator("[data-midi]")
      .first()
      .getAttribute("data-midi");
    const black = [1, 3, 6, 8, 10].includes(root % 12);
    expect(Number(start)).toBe(black ? root - 1 : root);
  });

  test("answering while the question sounds shows both notes at once", async ({
    page,
  }) => {
    await page.goto("/#/intervals");
    await watchLit(page);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page
      .getByRole("group", { name: "Answers" })
      .getByRole("button")
      .first()
      .click();
    const notes = await resultNotes(page);
    await expect.poll(() => litNames(page)).toEqual(keyNames(notes));
    // A right answer's short reply, and the rest of the question, play
    // under both notes: never one key alone, and both stay.
    await playFor(2_000);
    expect((await litLog(page)).filter((keys) => keys.length === 1)).toEqual(
      [],
    );
    expect(await litNames(page)).toEqual(keyNames(notes));
  });

  test("lights the keys in the order heard, or together", async ({ page }) => {
    await page.goto("/#/intervals");
    const nowPlaying = page.getByText(/^Playing: /);
    const answer = page
      .getByRole("group", { name: "Answers" })
      .getByRole("button")
      .first();

    // Going down: the top key first, then both, as heard.
    await openSettings(page);
    await direction(page, "Descending").check();
    await applySettings(page);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await answer.click();
    const down = keyNames(await resultNotes(page));
    await expect.poll(() => litNames(page)).toEqual(down);
    await watchLit(page);
    await page
      .getByRole("group", { name: "Answers" })
      .getByRole("button")
      .filter({ hasText: "✓" })
      .click();
    await expect(nowPlaying).toBeVisible();
    await expect(nowPlaying).toBeHidden({ timeout: 5_000 });
    const log = await litLog(page);
    const top = Math.max(...(log.at(-1) ?? []));
    expect(log.find((keys) => keys.length === 1)).toEqual([top]);
    expect(await litNames(page)).toEqual(down);

    // In Split mode the card separates the two pitches before replaying the pair.
    await page.getByRole("button", { name: "Next" }).click();
    await openSettings(page);
    await page.getByRole("radio", { name: /^Harmonic/ }).check();
    await applySettings(page);
    await page.getByRole("button", { name: /^(Play|Replay)$/ }).click();
    await answer.click();
    const together = keyNames(await resultNotes(page));
    await expect.poll(() => litNames(page)).toEqual(together);
    await find.actionBar(page).getByRole("button", { name: "Split" }).click();
    await expect(find.nowPlaying(page)).toContainText("· Together");
    await watchLit(page);
    await page
      .getByRole("group", { name: "Answers" })
      .getByRole("button")
      .filter({ hasText: "✓" })
      .click();
    await expect(find.nowPlaying(page)).toContainText("· Together");
    await expect(find.nowPlaying(page)).toHaveText("");
    const frames = await litLog(page);
    const chord = frames.at(-1)!;
    expect(chord).toHaveLength(2);
    const singles = frames
      .filter((keys) => keys.length === 1)
      .map(([midi]) => midi);
    expect([...new Set(singles)]).toEqual(chord);
    await watchLit(page);
    await find
      .actionBar(page)
      .getByRole("button", { name: "Together" })
      .click();
    await expect(nowPlaying).toBeVisible();
    await expect(nowPlaying).toBeHidden({ timeout: 5_000 });
    expect((await litLog(page)).filter((keys) => keys.length === 1)).toEqual(
      [],
    );
    expect(await litNames(page)).toEqual(together);
  });

  test("Compare shows your choice, then the one asked", async ({ page }) => {
    await page.goto("/#/intervals");
    const nowPlaying = page.getByText(/^Playing: /);
    await answerWrongly(page);
    const asked = keyNames(await resultNotes(page));
    await expect.poll(() => litNames(page)).toEqual(asked);

    await page.getByRole("button", { name: "Compare" }).click();
    await expect(nowPlaying).toHaveText(/, your choice$/);
    const chosen = /\((\S+) ↑ (\S+)\)/.exec(await nowPlaying.innerText());
    await expect
      .poll(() => litNames(page))
      .toEqual(keyNames([chosen?.[1] ?? "", chosen?.[2] ?? ""]));
    await expect(nowPlaying).toHaveText(/, the one asked$/, { timeout: 5_000 });
    await expect.poll(() => litNames(page)).toEqual(asked);
    await expect(nowPlaying).toBeHidden({ timeout: 5_000 });
    expect(await litNames(page)).toEqual(asked);
    await expect(find.keyboard(page).locator(".mark")).toHaveCount(1);
  });

  test("goes back to the interval asked if the last cue never runs", async ({
    page,
  }) => {
    await page.goto("/#/intervals");
    const nowPlaying = page.getByText(/^Playing: /);
    await openSettings(page);
    await direction(page, "Descending").check();
    await applySettings(page);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page
      .getByRole("group", { name: "Answers" })
      .getByRole("button")
      .first()
      .click();
    const asked = keyNames(await resultNotes(page));
    await expect.poll(() => litNames(page)).toEqual(asked);

    // Replay lights the top key first. Then the page stops drawing, as a
    // background tab may, and the cues after it never run.
    await page
      .getByRole("group", { name: "Answers" })
      .getByRole("button")
      .filter({ hasText: "✓" })
      .click();
    await expect(find.litKeyNames(page)).toHaveCount(1);
    await page.evaluate(() => {
      window.requestAnimationFrame = () => 0;
    });
    await expect(nowPlaying).toBeVisible();
    await expect(nowPlaying).toBeHidden({ timeout: 5_000 });
    await expect.poll(() => litNames(page)).toEqual(asked);
  });

  test("Next during Compare brings back none of its keys", async ({ page }) => {
    await page.goto("/#/intervals");
    await answerWrongly(page);
    await page.getByRole("button", { name: "Compare" }).click();
    await expect(page.getByText(/^Playing: .*, your choice$/)).toBeVisible();
    await page.getByRole("button", { name: "Next" }).click();
    await watchLit(page);
    await expect(find.keyboard(page).locator(".lit, .mark")).toHaveCount(0);

    // Answered at once, while the comparison would still be playing: only
    // the new question's notes ever show.
    await page.getByRole("button", { name: "Perfect 5th" }).click();
    const notes = await resultNotes(page);
    await expect.poll(() => litNames(page)).toEqual(keyNames(notes));
    const shown = (await litLog(page)).at(-1) ?? [];
    // Longer than the rest of the comparison would have taken.
    await playFor(4_000);
    for (const keys of await litLog(page)) {
      if (keys.length > 0) expect(keys).toEqual(shown);
    }
  });

  test("fits a 360 px screen with larger text, names inside their keys", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    await page.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        document.documentElement.style.fontSize = "20px";
      });
    });
    await page.goto("/#/intervals");
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page
      .getByRole("group", { name: "Answers" })
      .getByRole("button")
      .first()
      .click();
    await expect(find.litKeyNames(page)).toHaveCount(2);
    const box = await find.keyboard(page).boundingBox();
    expect((box?.x ?? NaN) + (box?.width ?? NaN)).toBeLessThanOrEqual(360);
    const keys = await find
      .keyboard(page)
      .locator(".lit")
      .evaluateAll((all) =>
        all.map((key) => ({
          key: key.querySelector("rect")?.getBoundingClientRect(),
          name: key.querySelector("text")?.getBoundingClientRect(),
        })),
      );
    for (const { key, name } of keys) {
      expect(name?.left).toBeGreaterThanOrEqual(key?.left ?? NaN);
      expect(name?.right).toBeLessThanOrEqual(key?.right ?? NaN);
    }
    const [a, b] = keys.map(({ name }) => name);
    const apart =
      (a?.right ?? NaN) <= (b?.left ?? NaN) ||
      (b?.right ?? NaN) <= (a?.left ?? NaN) ||
      (a?.bottom ?? NaN) <= (b?.top ?? NaN) ||
      (b?.bottom ?? NaN) <= (a?.top ?? NaN);
    expect(apart).toBe(true);
  });
});

test("Resume course remembers the scale and sound across a Free practice visit", async ({
  page,
}) => {
  await seedProgress(page, { step: 4, drill: 1, points: 7, newest: 3 });
  await page.goto("/intervals");
  const panel = await openSettings(page);
  await panel.getByRole("radio", { name: "Free", exact: true }).check();
  await panel.getByRole("radio", { name: "Chromatic", exact: true }).check();
  await panel.getByRole("radio", { name: /Harmonic/ }).check();
  await expect(panel.getByRole("status")).toContainText(
    "Switching to Free practice",
  );
  await applySettings(page);
  await page.reload();
  await expect(page.locator(".exercise-mode")).toHaveText("Harmonic");
  const course = await openCourse(page);
  await expect(
    course.getByRole("button", { name: /Major step 4,/ }),
  ).toHaveAttribute("aria-current", "step");
  await expect(
    course.getByRole("button", { name: /Major step 3,/ }),
  ).toHaveAccessibleDescription("Earlier step");
  await course.getByRole("button", { name: "Resume step 4" }).click();
  await expect(find.levelLine(page)).toContainText("Major descending");
  await expect(find.stepLine(page)).toContainText("7/12 points");
});

test("shows the missing interval requirement at full points", async ({
  page,
}) => {
  await seedProgress(page, { step: 2, drill: 0, points: 12, newest: 3 });
  await page.goto("/intervals");
  await expect(page.locator(".progress-toggle")).toHaveText("Major 3rd 3/5");
});
test(
  "a mistake at zero points reports no phantom penalty",
  { tag: "@first-visit" },
  async ({ page }) => {
    await page.addInitScript(() => {
      Math.random = () => 0.001;
    });
    await page.goto("/intervals");
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.getByRole("button", { name: "Octave", exact: true }).click();
    await expect(find.wrongResult(page)).toBeVisible();
    await expect(page.locator(".verdict-line")).not.toContainText("−3");
    await expect(page.locator(".progress-toggle")).toHaveText("0 / 12 points");
  },
);
