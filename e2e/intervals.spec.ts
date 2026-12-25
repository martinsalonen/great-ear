import {
  devices,
  expect,
  test,
  type Locator,
  type Page,
  type Response,
} from "@playwright/test";
import * as find from "./find";

/**
 * Most tests here are about free practice with the settings in view on a
 * computer, as someone who left them open sees them, so each starts with a
 * save and a preference that say so. A first visit starts in progressive
 * practice with the settings folded (#122); tests tagged @first-visit see
 * that instead. A test's own save, added after this one, replaces it.
 */
test.beforeEach(async ({ page }, testInfo) => {
  if (testInfo.tags.includes("@first-visit")) return;
  await page.addInitScript(() => {
    if (localStorage.getItem("great-ear:intervals") === null) {
      localStorage.setItem(
        "great-ear:intervals",
        JSON.stringify({ version: 1, settings: { progressive: false } }),
      );
    }
    if (
      localStorage.getItem("great-ear:settings-left-open") === null &&
      window.matchMedia("(min-width: 40rem)").matches
    ) {
      localStorage.setItem("great-ear:settings-left-open", "true");
    }
  });
});

test.describe("a first visit", () => {
  test(
    "starts in progressive practice, with the settings folded",
    { tag: "@first-visit" },
    async ({ page }) => {
      await page.goto("/#/intervals");
      const settings = find.settingsPanel(page);
      await expect(settings).not.toHaveAttribute("open");
      await expect(find.stepLine(page)).toHaveText("Step 1 of 6 · 0/12 points");
      await expect(
        page.getByRole("group", { name: "Answers" }).getByRole("button"),
      ).toHaveText(["Perfect 5th", "Octave"]);

      // Practice is the first setting, on Progressive.
      await find.settingsSummary(page).click();
      await expect(settings.getByRole("group").first()).toHaveAccessibleName(
        "Practice",
      );
      await expect(
        page.getByRole("radio", { name: "Progressive" }),
      ).toBeChecked();

      // Left open, the settings stay open after a reload; folded, folded.
      // The browser reports the change a moment after the click, so wait
      // for it to be saved before reloading.
      const remembered = () =>
        page.evaluate(() =>
          localStorage.getItem("great-ear:settings-left-open"),
        );
      await expect.poll(remembered).toBe("true");
      await page.reload();
      await expect(settings).toHaveAttribute("open");
      await find.settingsSummary(page).click();
      await expect(settings).not.toHaveAttribute("open");
      await expect.poll(remembered).toBe("false");
      await page.reload();
      await expect(settings).not.toHaveAttribute("open");
      // And it's no longer a first visit: still where it was.
      await expect(find.stepLine(page)).toHaveText("Step 1 of 6 · 0/12 points");
    },
  );
});

test("explains melodic and harmonic in the Sound options", async ({ page }) => {
  await page.goto("/#/intervals");
  await expect(
    page.getByRole("radio", { name: "Melodic one after the other" }),
  ).toBeChecked();
  await expect(
    page.getByRole("radio", { name: "Harmonic at the same time" }),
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

  await page.getByRole("button", { name: "Play" }).click();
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
  await expect(page.getByTestId("totals")).toHaveText(/^1 answered,/);

  await page.getByRole("button", { name: "Next" }).click();
  await expect(answers.first()).toBeEnabled();
  await answers.first().click();
  await expect(page.getByTestId("totals")).toHaveText(/^2 answered,/);

  expect(errors).toEqual([]);
});

test("asks descending intervals and counts them apart", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  await expect(page.getByRole("radio", { name: "Ascending" })).toBeChecked();

  await page.getByRole("radio", { name: "Descending" }).check();
  await expect(page.getByText("the second lower")).toBeVisible();
  await expect(answers.first()).toBeDisabled();

  await page.getByRole("button", { name: "Play" }).click();
  await expect(answers.first()).toBeEnabled();
  await page.getByRole("button", { name: "Perfect 5th" }).click();
  // Either way, the feedback shows the notes going down, with a ↓.
  await expect(
    page.getByText(/^(Correct|Not quite).* \(\S+ ↓ \S+\)/),
  ).toBeVisible();
  await expect(page.getByTestId("totals")).toHaveText(/^1 answered,/);

  // The answer is counted in one row, in the Descending column only.
  const counted = page
    .getByRole("table")
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: /of 1 \(/ }) });
  await expect(counted).toHaveCount(1);
  const ascending = counted.getByRole("cell").nth(0);
  const descending = counted.getByRole("cell").nth(1);
  await expect(ascending).toHaveText("–");
  await expect(descending).toHaveText(/^[01] of 1 \((0|100)%\)$/);

  // Back to ascending: the descending question is replaced by a new one,
  // which has to be played before it can be answered.
  await page.getByRole("radio", { name: "Ascending" }).check();
  await expect(page.getByRole("button", { name: "Next" })).toBeHidden();
  await expect(answers.first()).toBeDisabled();
  await expect(page.getByTestId("totals")).toHaveText(/^1 answered,/);

  expect(errors).toEqual([]);
});

test("asks from the same root in the chosen octave", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  const octave = page.getByRole("combobox", { name: "Octave", exact: true });
  const rootChanges = page.getByRole("combobox", { name: "Root changes" });
  await expect(octave).toHaveValue("4");
  // The app picks the root, and by default keeps it.
  await expect(rootChanges).toHaveValue("manual");

  // Answer one question, then change the octave: the answered question is
  // replaced, and the new one has to be played first.
  await page.getByRole("button", { name: "Play" }).click();
  await answers.first().click();
  const root = await answeredRoot(page);
  await octave.selectOption("2");
  await expect(page.getByText(/^Settings .* · octave 2 · /)).toBeVisible();
  await expect(answers.first()).toBeDisabled();
  await expect(page.getByRole("button", { name: "Next" })).toBeHidden();
  await expect(page.getByTestId("totals")).toHaveText(/^1 answered,/);

  // Still from the same root, now in octave 2: E4 becomes E2.
  await page.getByRole("button", { name: "Play" }).click();
  await answers.first().click();
  expect(await answeredRoot(page)).toBe(root.replace(/\d+$/, "2"));
  await expect(page.getByTestId("totals")).toHaveText(/^2 answered,/);

  expect(errors).toEqual([]);
});

test("asks the natural minor scale's intervals", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  await expect(page.getByRole("radio", { name: "Major" })).toBeChecked();

  await page.getByRole("radio", { name: "Minor" }).check();
  await expect(page.getByText(/^Settings Minor · /)).toBeVisible();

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

  await page.getByRole("button", { name: "Play" }).click();
  await page.getByRole("button", { name: "Minor 3rd" }).click();
  await expect(page.getByText(/^(Correct|Not quite):/)).toBeVisible();
  await expect(page.getByTestId("totals")).toHaveText(/^1 answered,/);

  // The stats table lists the minor scale's intervals.
  const rowHeaders = page.getByRole("table").getByRole("rowheader");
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
  const octave = page.getByRole("combobox", { name: "Octave", exact: true });
  const rootChanges = page.getByRole("combobox", { name: "Root changes" });
  const octaveChanges = page.getByRole("combobox", { name: "Octave changes" });
  await expect(rootChanges).toHaveValue("manual");
  await expect(octaveChanges).toHaveValue("manual");

  await rootChanges.selectOption({ label: "Every question" });
  await octaveChanges.selectOption({ label: "Every question" });

  // The app picks the octave now, so its menu goes; the summary shows it.
  await expect(octave).toBeHidden();
  const summary = find.settingsSummary(page);
  const octaveIn = async () =>
    /octave (\d)/.exec((await summary.innerText()) ?? "")?.[1];

  // Each Next moves to another root and octave. Neither is announced: a
  // root changing with every question isn't, nor named, and an octave
  // never is; the summary line shows it.
  await page.getByRole("button", { name: "Play" }).click();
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
  await expect(page.getByTestId("totals")).toHaveText(/^3 answered,/);

  // Back to Never: the menu returns, on the octave the app picked.
  const picked = await octaveIn();
  await octaveChanges.selectOption({ label: "Never" });
  await expect(octave).toHaveValue(picked ?? "");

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
  await page
    .getByRole("combobox", { name: "Root changes" })
    .selectOption({ label: "Every 5 questions" });
  await page
    .getByRole("combobox", { name: "Octave changes" })
    .selectOption({ label: "Every question" });

  await page.getByRole("button", { name: "Play" }).click();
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
  await page.getByRole("button", { name: "Play" }).click();
  await page.getByRole("link", { name: "← All exercises" }).click();
  await expect(
    page.getByRole("heading", { name: "Choose an exercise" }),
  ).toBeVisible();

  await page.goBack();
  await expect(page.getByRole("heading", { name: "Intervals" })).toBeVisible();
  const play = page.getByRole("button", { name: "Play" });
  await expect(play).toBeEnabled();
  await expect(answers.first()).toBeDisabled();
  await expect(page.getByTestId("totals")).toHaveText(/^0 answered,/);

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

  // The answers share one replay hint. It only appears after grading,
  // when every button becomes playable.
  const icons = page
    .getByRole("group", { name: "Answers" })
    .locator(".play-icon");
  await page.getByRole("button", { name: "Play" }).click();
  await expect(icons).toHaveCount(0);
  await page.getByRole("button", { name: "Perfect 5th" }).click();
  await expect(page.getByTestId("totals")).toHaveText(/^1 answered,/);
  await expect(icons).toHaveCount(0);
  await expect(find.nowPlaying(page)).toHaveAttribute(
    "data-prompt",
    /Tap an interval to replay/,
  );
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
  await expect(page.getByTestId("totals")).toHaveText(/^1 answered,/);

  // Replay and Next don't wait for the sound either.
  await page.getByRole("button", { name: "Replay" }).click();
  await expect(nowPlaying).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(nowPlaying).toBeHidden();
  await expect(answers.filter({ hasText: /[✓✗]/ })).toHaveCount(0);
  await answers.first().click();
  await expect(page.getByTestId("totals")).toHaveText(/^2 answered,/);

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

  // Only the 4th and 5th, so always answering the 5th is right about half
  // the time and wrong the rest: the 4th was asked.
  for (const name of [
    "Major 2nd",
    "Major 3rd",
    "Major 6th",
    "Major 7th",
    "Octave",
  ]) {
    await page
      .getByRole("group", { name: "Practise" })
      .getByRole("checkbox", { name, exact: true })
      .uncheck();
  }
  await expect(answers).toHaveText(["Perfect 4th", "Perfect 5th"]);

  await page.getByRole("button", { name: "Play" }).click();
  let seenRight = false;
  let answered = 0;
  for (;;) {
    // Nothing is outlined before answering: that would give it away.
    await expect(sounding).toHaveCount(0);
    await page.getByRole("button", { name: "Perfect 5th" }).click();
    answered += 1;
    await expect(page.getByTestId("totals")).toHaveText(
      new RegExp(`^${answered} answered,`),
    );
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
  await expect(page.getByTestId("totals")).toHaveText(
    new RegExp(`^${answered} answered,`),
  );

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
  // The settings are disabled while anything sounds.
  const quiet = page.getByRole("radio", { name: "Ascending" });

  // Only the 4th and 5th, so always answering the 5th is right about half
  // the time.
  for (const name of [
    "Major 2nd",
    "Major 3rd",
    "Major 6th",
    "Major 7th",
    "Octave",
  ]) {
    await page
      .getByRole("group", { name: "Practise" })
      .getByRole("checkbox", { name, exact: true })
      .uncheck();
  }
  await expect(answers).toHaveText(["Perfect 4th", "Perfect 5th"]);

  await page.getByRole("button", { name: "Play" }).click();
  let seenRight = false;
  let seenWrong = false;
  let answered = 0;
  while (!(seenRight && seenWrong)) {
    // Answer only once the question has finished, so anything playing
    // after the answer comes from the answer.
    await expect(quiet).toBeEnabled({ timeout: 5_000 });
    await page.getByRole("button", { name: "Perfect 5th" }).click();
    answered += 1;
    await expect(page.getByTestId("totals")).toHaveText(
      new RegExp(`^${answered} answered,`),
    );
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
    await expect(page.getByTestId("totals")).toHaveText(
      new RegExp(`^${answered} answered,`),
    );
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
  await page.getByRole("button", { name: "Play" }).click();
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
  await page.getByRole("button", { name: "Play" }).click();
  await answers.getByText(asked ?? "", { exact: true }).click();
  await expect(page.getByText(/^Correct:/)).toBeVisible();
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
  await progressive.check();
  await expect(
    page.getByText(/Practise up, down, then both in the middle octave/),
  ).toBeVisible();
  // Major starts with the 5th and the octave; the chips follow.
  await expect(answers).toHaveText(["Perfect 5th", "Octave"]);
  await expect(stepLine).toHaveText("Step 1 of 6 · 0/12 points");
  const chip = (name: string) =>
    page
      .getByRole("group", { name: "Practise" })
      .getByRole("checkbox", { name, exact: true });
  await expect(chip("Perfect 5th")).toBeChecked();
  await expect(chip("Major 3rd")).not.toBeChecked();

  // Step up goes through the step's direction drills (#5), then adds the
  // major 3rd; an answer counts towards the step.
  const stepUp = page.getByRole("button", { name: "Step up" });
  const stepDown = page.getByRole("button", { name: "Step down" });
  await stepUp.click();
  await expect(stepLine).toHaveText("Step 1 of 6 · 0/12 points");
  await expect(find.levelLine(page)).toHaveText(
    "Level 1 of 3 · Major descending",
  );
  await expect(answers).toHaveText(["Perfect 5th", "Octave"]);
  await stepUp.click();
  await expect(find.levelLine(page)).toHaveText(
    "Level 1 of 3 · Major both ways",
  );
  await expect(stepLine).toHaveText("Step 1 of 6 · 0/12 points");
  await stepUp.click();
  await expect(stepLine).toHaveText("Step 1 of 6 · every octave · 0/12 points");
  await stepUp.click();
  await expect(find.levelLine(page)).toHaveText(
    "Level 1 of 3 · Major ascending",
  );
  await expect(answers).toHaveText(["Major 3rd", "Perfect 5th", "Octave"]);
  await page.getByRole("button", { name: "Play" }).click();
  await answers.first().click();
  await expect(stepLine).toHaveText(
    /^Step 2 of 6 · (0\/12 points|1\/12 points( · Major 3rds: 1 of 5)?)$/,
  );

  // Remembered after a reload.
  await page.reload();
  await expect(progressive).toBeChecked();
  await expect(stepLine).toHaveText(
    /^Step 2 of 6 · (0\/12 points|1\/12 points( · Major 3rds: 1 of 5)?)$/,
  );
  await expect(answers).toHaveText(["Major 3rd", "Perfect 5th", "Octave"]);

  // Step down goes back, from no answers: to step 1's last drill, then
  // its first.
  await stepDown.click();
  await expect(answers).toHaveText(["Perfect 5th", "Octave"]);
  await expect(stepLine).toHaveText("Step 1 of 6 · every octave · 0/12 points");
  for (let i = 0; i < 3; i++) await stepDown.click();
  await expect(stepLine).toHaveText("Step 1 of 6 · 0/12 points");
  await expect(stepDown).toBeDisabled();

  // Overriding the direction switches to Free. Resuming restores the drill.
  for (let i = 0; i < 4; i++) await stepUp.click();
  await page.getByRole("radio", { name: "Descending" }).check();
  await expect(page.getByRole("radio", { name: "Free" })).toBeChecked();
  await expect(stepLine).toBeHidden();
  await progressive.check();
  await expect(page.getByRole("radio", { name: "Ascending" })).toBeChecked();
  await expect(stepLine).toHaveText("Step 2 of 6 · 0/12 points");

  // Choosing a chip by hand goes back to free practice, keeping the chips.
  await chip("Perfect 4th").check();
  await expect(page.getByRole("radio", { name: "Free" })).toBeChecked();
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
    page.getByText(/1 for each right answer, minus 3 for each wrong one/),
  ).toBeVisible();

  // Always the 5th: right is one more, wrong is 3 fewer.
  await page.getByRole("button", { name: "Play" }).click();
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
  await page.getByRole("button", { name: "Play" }).click();
  await page.getByRole("button", { name: "Octave" }).click();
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
  const rootChanges = page.getByRole("combobox", { name: "Root changes" });
  const octaveChanges = page.getByRole("combobox", { name: "Octave changes" });
  await expect(stepLine).toHaveText("Step 6 of 6, all of them · 12/12 points");
  // At the interval steps the root changes every 5 questions (#125).
  await expect(rootChanges).toHaveValue("5");
  await expect(octaveChanges).toHaveValue("manual");

  // The steps are in the middle octave (#137).
  const octave = page.getByRole("combobox", { name: "Octave", exact: true });
  await expect(octave).toHaveValue("3");

  await answerFirstRight(page);
  await expect(
    page.getByText("New: low octave, roots change every question"),
  ).toBeVisible();
  await expect(stepLine).toHaveText("Step 6 of 6 · low octave · 0/12 points");
  await expect(rootChanges).toHaveValue("1");
  await expect(octave).toHaveValue("2");
  await expect(answers).toHaveCount(7);

  // › goes on through the stages to complete, setting the changes.
  const stepUp = page.getByRole("button", { name: "Step up" });
  await stepUp.click();
  await expect(stepLine).toHaveText("Step 6 of 6 · high octave · 0/12 points");
  await expect(rootChanges).toHaveValue("1");
  await expect(octaveChanges).toHaveValue("manual");
  await expect(octave).toHaveValue("4");
  await stepUp.click();
  await expect(stepLine).toHaveText("Step 6 of 6 · every octave · 0/12 points");
  await expect(octaveChanges).toHaveValue("1");
  await stepUp.click();
  await expect(stepLine).toHaveText("Major complete");
  // From complete, › would move on to the next level (#137).
  await expect(stepUp).toBeEnabled();

  // ‹ back to the interval steps: the root every 5 questions again, the
  // octave fixed.
  for (let i = 0; i < 4; i++) {
    await page.getByRole("button", { name: "Step down" }).click();
  }
  await expect(stepLine).toHaveText("Step 6 of 6, all of them · 0/12 points");
  await expect(rootChanges).toHaveValue("5");
  await expect(octaveChanges).toHaveValue("manual");
  await expect(octave).toHaveValue("3");

  // Changing them by hand switches to free practice, keeping the setting.
  await rootChanges.selectOption({ label: "Every 10 questions" });
  await expect(page.getByRole("radio", { name: "Free" })).toBeChecked();
  await expect(stepLine).toBeHidden();
  await expect(rootChanges).toHaveValue("10");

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

  /** How many lines the step line's text takes. */
  async function lines(): Promise<number> {
    return stepLine.evaluate((element) =>
      Math.round(
        element.getBoundingClientRect().height /
          Number.parseFloat(getComputedStyle(element).lineHeight),
      ),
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
  expect(await lines()).toBeLessThanOrEqual(2);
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
  await page.getByRole("button", { name: "Play" }).click();
  await answers.first().click();
  await page.getByRole("button", { name: "Next" }).click();

  await expect(
    page.getByText("Level 2 of 3: Minor (adds m3, m6, m7)"),
  ).toBeVisible();
  await expect(levelLine).toHaveText("Level 2 of 3 · Minor ascending");
  await expect(page.getByRole("radio", { name: "Ascending" })).toBeChecked();
  // Minor starts at step 4: only its minor 3rd is new.
  await expect(stepLine).toHaveText("Step 4 of 6 · 0/12 points");
  await expect(answers).toHaveText([
    "Major 2nd",
    "Minor 3rd",
    "Perfect 4th",
    "Perfect 5th",
    "Octave",
  ]);
  await expect(page.getByRole("radio", { name: "Minor" })).toBeChecked();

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
  await expect(find.courseNext(page)).toContainText([
    "Next round: both directions",
  ]);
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
  await expect(find.courseNext(page)).toHaveText([
    "Next round: both directions",
    "Step 3 adds Perfect 4th",
  ]);
  // Earned moves skip descending here, but the arrows visit every round.
  const up = page.getByRole("button", { name: "Step up" });
  const down = page.getByRole("button", { name: "Step down" });
  const level = page
    .getByRole("status")
    .filter({ hasText: /^Level 1 of 3 · Major/ });
  await up.click();
  await expect(level).toHaveText("Level 1 of 3 · Major descending");
  await up.click();
  await expect(level).toHaveText("Level 1 of 3 · Major both ways");
  await down.click();
  await expect(level).toHaveText("Level 1 of 3 · Major descending");
  await down.click();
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
  const octave = page.getByRole("combobox", { name: "Octave", exact: true });
  await expect(level).toHaveText("Level 1 of 3 · Major ascending");
  await answerFirstRight(page);
  await expect(page.getByText("New: descending")).toBeVisible();
  await expect(find.stepLine(page)).toHaveText("Step 2 of 6 · 0/12 points");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(level).toHaveText("Level 1 of 3 · Major descending");
  await expect(page.getByRole("radio", { name: "Descending" })).toBeChecked();
  await expect(answers).toHaveText(["Major 3rd", "Perfect 5th", "Octave"]);
  await expect(octave).toHaveValue("3");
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
  await expect(stepUp).toBeEnabled();

  await expect(find.ladderBar(page).locator(".step")).toHaveCount(6);
  await expect(find.ladderBar(page).locator(".dot")).toHaveCount(0);
  await stepUp.click();
  await expect(
    page.getByText("Level 2 of 3: Minor (adds m3, m6, m7)"),
  ).toBeVisible();
  await expect(find.levelLine(page)).toHaveText(
    "Level 2 of 3 · Minor ascending",
  );
  await expect(page.getByRole("radio", { name: "Ascending" })).toBeChecked();
  await expect(stepLine).toHaveText("Step 4 of 6 · 0/12 points");

  // Back through steps 3, 2 and the shorter opening, then to Major.
  const down = page.getByRole("button", { name: "Step down" });
  for (let i = 0; i < 16; i++) await down.click();
  await expect(stepLine).toHaveText("Step 1 of 6 · 0/12 points");
  await down.click();
  await expect(find.levelLine(page)).toHaveText("Level 1 of 3 · Major");
  await expect(page.getByRole("radio", { name: "Both" })).toBeChecked();
  await expect(stepLine).toHaveText("Major complete");
  for (let i = 0; i < 34; i++) await down.click();
  await expect(stepLine).toHaveText("Step 1 of 6 · 0/12 points");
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
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((done) => done.finished)),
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

  // Complete: every step open and full.
  const stepUp = page.getByRole("button", { name: "Step up" });
  for (let i = 0; i < 30; i++) await stepUp.click();
  await expect(find.stepLine(page)).toHaveText("Major complete");
  const full = await ladderSteps(page);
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
  await expect(find.stepLine(page)).toHaveText("Step 2 of 6 · 0/12 points");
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
  await expect(find.stepLine(page)).toHaveText(
    "Step 1 of 6 · every octave · 0/12 points",
  );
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
  const totals = page.getByTestId("totals");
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
  await expect(totals).toHaveText(/^0 answered,/);

  // A plays it.
  await page.keyboard.press("KeyA");
  await expect(page.getByRole("button", { name: "Replay" })).toBeVisible();
  await expect(answers.first()).toBeEnabled();

  // E is a minor 3rd, which the Major group doesn't ask: nothing happens.
  await page.keyboard.press("KeyE");
  await expect(totals).toHaveText(/^0 answered,/);

  await page.keyboard.press("Digit5");
  await expect(totals).toHaveText(/^1 answered,/);
  await expect(page.getByText(/^(Correct|Not quite):/)).toBeVisible();

  // After answering, the keys play their interval, and A replays.
  await page.keyboard.press("Digit3");
  await expect(nowPlaying).toHaveText(/^Playing: Major 3rd/);
  await page.keyboard.press("KeyA");
  await expect(nowPlaying).toHaveText(/, the one asked$/);
  await expect(totals).toHaveText(/^1 answered,/);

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

  // In the settings, keys keep their usual jobs: Space ticks a checkbox,
  // and a number doesn't answer.
  const chip = page
    .getByRole("group", { name: "Practise" })
    .getByRole("checkbox", { name: "Major 3rd", exact: true });
  await expect(chip).toBeEnabled({ timeout: 5_000 });
  await chip.focus();
  await page.keyboard.press("Space");
  await expect(chip).not.toBeChecked();
  await page.keyboard.press("Digit5");
  await expect(totals).toHaveText(/^1 answered,/);
  // If the Major 3rd was being asked, unticking it replaced the question,
  // which has to be heard before it can be answered.
  await page.getByRole("button", { name: /^(Play|Replay)$/ }).click();
  await expect(answers.first()).toBeEnabled();

  await page.getByRole("button", { name: "Perfect 4th" }).click();
  await expect(totals).toHaveText(/^2 answered,/);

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
  await expect(totals).toHaveText(/^2 answered,/);

  // A clicked button keeps focus, but Space still goes on to the next
  // question rather than pressing it.
  await page.getByRole("button", { name: "Replay" }).click();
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

    // A wrong answer, so Compare joins Replay and Next. Six in seven
    // questions aren't the Major 2nd; the test fails rather than hangs.
    await page.getByRole("button", { name: "Play" }).click();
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
    await page
      .getByRole("combobox", { name: "More scales" })
      .selectOption({ label: "Chromatic" });
    const answers = page
      .getByRole("group", { name: "Answers" })
      .getByRole("button");
    await page.getByRole("button", { name: "Play" }).click();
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
            // How far the mark starts after the name ends; null without one.
            clear: mark
              ? mark.left - Math.max(...rects.map((r) => r.right))
              : null,
          };
        },
      ),
    );
    expect(layout.filter((answer) => !answer.oneLine)).toEqual([]);
    for (const { name, clear } of layout) {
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

  await page.getByRole("button", { name: "Play" }).click();
  await expect(answers.first()).toBeEnabled();
  // The whole set shares the replay hint.
  await expect(page.locator(".play-icon")).toHaveCount(0);
  const before = await starts();

  await answers.first().click();
  await expect(page.locator(".play-icon")).toHaveCount(0);
  await expect(find.nowPlaying(page)).toHaveAttribute(
    "data-prompt",
    /Tap an interval to replay/,
  );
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

test("asks the groups behind More: Chromatic, Blues, and back", async ({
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
  await expect(more).toHaveValue("");

  await more.selectOption({ label: "Chromatic" });
  await expect(page.getByText(/^Settings Chromatic · /)).toBeVisible();
  // All 12 can be practised, from the smallest, and all are on.
  const chips = page
    .getByRole("group", { name: "Practise" })
    .getByRole("checkbox");
  await expect(chips).toHaveCount(12);
  await expect(chips.first()).toHaveAccessibleName("Minor 2nd");
  for (const chip of await chips.all()) await expect(chip).toBeChecked();
  await expect(page.getByRole("radio", { name: "Major" })).not.toBeChecked();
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

  await page.getByRole("button", { name: "Play" }).click();
  await page.getByRole("button", { name: "Tritone" }).click();
  await expect(page.getByText(/^(Correct|Not quite):/)).toBeVisible();
  await expect(page.getByTestId("totals")).toHaveText(/^1 answered,/);
  // The stats list all 12 as well.
  await expect(page.getByRole("table").getByRole("rowheader")).toHaveCount(12);

  // Blues: six intervals, the tritone among them.
  await more.selectOption({ label: "Blues" });
  await expect(answers).toHaveText([
    "Minor 3rd",
    "Perfect 4th",
    "Tritone",
    "Perfect 5th",
    "Minor 7th",
    "Octave",
  ]);

  // Back to Major: seven answers, the menu empty again, the tally kept.
  await page.getByRole("radio", { name: "Major" }).check();
  await expect(answers).toHaveCount(7);
  await expect(more).toHaveValue("");
  await expect(page.getByTestId("totals")).toHaveText(/^1 answered,/);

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
  const chip = (name: string) =>
    page
      .getByRole("group", { name: "Practise" })
      .getByRole("checkbox", { name, exact: true });
  await expect(page.getByRole("button", { name: "All" })).toBeHidden();

  // Only the 4th and 5th.
  for (const name of [
    "Major 2nd",
    "Major 3rd",
    "Major 6th",
    "Major 7th",
    "Octave",
  ]) {
    await chip(name).uncheck();
  }
  await expect(answers).toHaveText(["Perfect 4th", "Perfect 5th"]);
  await expect(find.settingsSummary(page)).toHaveText(
    /^Settings Major \(P4 P5\) · /,
  );
  // At least two stay on.
  await expect(chip("Perfect 4th")).toBeChecked();
  await expect(chip("Perfect 4th")).toBeDisabled();
  await expect(chip("Perfect 5th")).toBeDisabled();
  await expect(chip("Octave")).toBeEnabled();

  // Every question asks one of them.
  const feedback = page.getByText(/^(Correct|Not quite):/);
  for (let i = 0; i < 4; i++) {
    await page.getByRole("button", { name: i ? "Replay" : "Play" }).click();
    await answers.first().click();
    await expect(feedback).toHaveText(/(it was|Correct:) Perfect (4th|5th) /);
    await page.getByRole("button", { name: "Next" }).click();
  }

  // Minor has both: the choice carries over. And it's remembered.
  await page.getByRole("radio", { name: "Minor" }).check();
  await expect(answers).toHaveText(["Perfect 4th", "Perfect 5th"]);
  await page.reload();
  await expect(find.settingsSummary(page)).toHaveText(
    /^Settings Minor \(P4 P5\) · /,
  );
  await expect(answers).toHaveText(["Perfect 4th", "Perfect 5th"]);

  // All of the group again.
  await page.getByRole("button", { name: "All" }).click();
  await expect(answers).toHaveCount(7);
  await expect(page.getByRole("button", { name: "All" })).toBeHidden();

  expect(errors).toEqual([]);
});

test("adds 9ths to free melodic practice and fits all 14 answers at 360 px (#4)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/intervals");
  await find.settingsSummary(page).click();
  await page
    .getByRole("combobox", { name: "More scales" })
    .selectOption("chromatic");
  const ninths = page.getByRole("group", { name: "9ths" });
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  await expect(answers).toHaveCount(12);
  await ninths.getByRole("checkbox", { name: "Minor 9th" }).check();
  await ninths.getByRole("checkbox", { name: "Major 9th" }).check();
  await expect(answers).toHaveCount(14);
  await expect(answers.nth(12)).toHaveText("Minor 9th");
  await expect(answers.nth(13)).toHaveText("Major 9th");
  await page.getByRole("checkbox", { name: "Minor 2nd" }).uncheck();
  await expect(answers).toHaveCount(13);
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(answers).toHaveCount(14);
  await expect(find.settingsSummary(page)).toContainText("Chromatic + m9 + M9");
  await page.reload();
  await expect(answers).toHaveCount(14);
  await expect(ninths.getByRole("checkbox").first()).toBeChecked();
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
  await find.settingsSummary(page).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await answers.last().click();
  await expect(find.result(page)).toBeVisible();
  expect(await fit()).toBe(true);
});

test("leaves 9ths out of harmonic practice and the course (#4)", async ({
  page,
}) => {
  await page.goto("/intervals");
  const chip = page.getByRole("checkbox", { name: "Major 9th" });
  const answer = page.getByRole("button", { name: "Major 9th" });
  await chip.check();
  await expect(answer).toBeVisible();
  await page.getByRole("radio", { name: /Harmonic/ }).check();
  await expect(chip).toHaveCount(0);
  await expect(answer).toHaveCount(0);
  await page.getByRole("radio", { name: /Melodic/ }).check();
  await chip.check();
  await page.getByRole("button", { name: "Resume course" }).click();
  await expect(chip).toHaveCount(0);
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
  const direction = page.getByRole("radio", { name: "Ascending" });
  await expect(page.getByRole("radio", { name: "Melodic" })).toBeChecked();
  await expect(direction).toBeVisible();

  await page.getByRole("radio", { name: "Harmonic" }).check();
  // Notes together don't go up or down: the direction setting goes.
  await expect(direction).toBeHidden();
  await expect(page.getByText(/^Settings .* · harmonic$/)).toBeVisible();
  await expect(
    page.getByText(
      "Listen to two notes played together, and name the interval.",
    ),
  ).toBeVisible();

  await page.getByRole("button", { name: "Play" }).click();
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
  // One that wasn't asked: the one asked is named without its notes.
  await answers.filter({ hasNotText: "✓" }).last().click();
  await expect(page.getByText(/^Playing: .*\+/)).toBeVisible();

  // Counted apart: harmonic practice shows only the Harmonic column.
  const columns = page.getByRole("table").getByRole("columnheader");
  await expect(columns).toHaveText(["Interval", "Harmonic"]);

  // Back to melodic: the direction returns, and the stats show both
  // directions next to the harmonic answer.
  await page.getByRole("radio", { name: "Melodic" }).check();
  await expect(direction).toBeVisible();
  await expect(columns).toHaveText([
    "Interval",
    "Ascending",
    "Descending",
    "Harmonic",
  ]);
  await expect(page.getByTestId("totals")).toHaveText(/^1 answered,/);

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
  await expect(page.getByRole("button", { name: "Reset stats" })).toBeHidden();

  // Change some settings and answer once.
  await page.getByRole("radio", { name: "Minor" }).check();
  await page.getByRole("radio", { name: "Descending" }).check();
  await page
    .getByRole("combobox", { name: "Octave", exact: true })
    .selectOption("2");
  await page.getByRole("button", { name: "Play" }).click();
  await answers.first().click();
  await expect(totals).toHaveText(/^1 answered,/);
  const summary = await find.settingsSummary(page).innerText();

  // A new visit carries on: the same settings and stats, a new question.
  await page.reload();
  await expect(totals).toHaveText(/^1 answered,/);
  await expect(find.settingsSummary(page)).toHaveText(summary);
  await expect(page.getByRole("radio", { name: "Minor" })).toBeChecked();
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();

  // Reset asks first; Cancel keeps everything.
  await page.getByRole("button", { name: "Reset stats" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(totals).toHaveText(/^1 answered,/);
  await page.getByRole("button", { name: "Reset stats" }).click();
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(totals).toHaveText(/^0 answered,/);

  // The reset is remembered too, and the settings stay.
  await page.reload();
  await expect(totals).toHaveText(/^0 answered,/);
  await expect(find.settingsSummary(page)).toHaveText(summary);

  expect(errors).toEqual([]);
});

test("starts afresh from a broken or foreign save", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem("great-ear:intervals", "{ not json");
  });

  await page.goto("/#/intervals");
  await expect(page.getByTestId("totals")).toHaveText(/^0 answered,/);
  await expect(page.getByRole("radio", { name: "Major" })).toBeChecked();
  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.getByRole("button", { name: "Replay" })).toBeVisible();

  expect(errors).toEqual([]);
});

test.describe("on a phone-sized screen", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("folds the settings away, with a summary", async ({ page }) => {
    await page.goto("/#/intervals");
    const summary = page.getByText("Settings Major · octave 4 · ascending");
    await expect(summary).toBeVisible();
    const octave = page.getByRole("combobox", { name: "Octave", exact: true });
    await expect(octave).toBeHidden();
    await expect(page.getByRole("button", { name: "Play" })).toBeInViewport();

    await summary.click();
    await expect(octave).toBeVisible();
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
  await bar.getByRole("button", { name: "Play" }).click();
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

test("keeps Play on screen on a computer with the settings open (#174)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/#/intervals");
  const settings = find.settingsPanel(page);
  if ((await settings.getAttribute("open")) === null) {
    await find.settingsSummary(page).click();
  }
  await expect(settings).toHaveAttribute("open", "");
  // The page is far taller than the screen, and the bar stays at its
  // bottom.
  expect(
    await page.evaluate(() => document.documentElement.scrollHeight),
  ).toBeGreaterThan(720);
  await expect(
    find.actionBar(page).getByRole("button", { name: /^Play/ }),
  ).toBeInViewport({ ratio: 1 });
});

test("shows what to do until a question is heard", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/#/intervals");
  const todo = page.getByText(/^Listen to two notes/);
  const answers = page.getByRole("group", { name: "Answers" });
  await expect(todo).toBeVisible();
  const before = await answers.boundingBox();
  await page.getByRole("button", { name: "Play" }).click();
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
  await find.settingsSummary(page).click();
  await page.getByRole("radio", { name: "Harmonic" }).check();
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
    for (const name of [
      "Major 2nd",
      "Major 3rd",
      "Major 6th",
      "Major 7th",
      "Octave",
    ]) {
      await page
        .getByRole("group", { name: "Practise" })
        .getByRole("checkbox", { name, exact: true })
        .uncheck();
    }
    await page.getByRole("button", { name: "Play" }).click();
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
    await page.getByRole("button", { name: "Play" }).click();
    await page.getByRole("button", { name: "Replay" }).click();
    await expect(
      page
        .getByRole("group", { name: "Practise" })
        .getByRole("checkbox")
        .first(),
    ).toBeEnabled({ timeout: 5_000 });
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
    await page.getByRole("button", { name: "Play" }).click();
    await page
      .getByRole("group", { name: "Answers" })
      .getByRole("button")
      .first()
      .click();
    const notes = await resultNotes(page);
    await expect.poll(() => litNames(page)).toEqual(keyNames(notes));
    // A right answer's short reply, and the rest of the question, play
    // under both notes: never one key alone, and both stay.
    await page.waitForTimeout(2_000);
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
    await page.getByRole("radio", { name: "Descending" }).check();
    await page.getByRole("button", { name: "Play" }).click();
    await answer.click();
    const down = keyNames(await resultNotes(page));
    await expect.poll(() => litNames(page)).toEqual(down);
    await watchLit(page);
    await page.getByRole("button", { name: "Replay" }).click();
    await expect(nowPlaying).toBeVisible();
    await expect(nowPlaying).toBeHidden({ timeout: 5_000 });
    const log = await litLog(page);
    const top = Math.max(...(log.at(-1) ?? []));
    expect(log.find((keys) => keys.length === 1)).toEqual([top]);
    expect(await litNames(page)).toEqual(down);

    // Together: never one key alone.
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("radio", { name: /^Harmonic/ }).check();
    await page.getByRole("button", { name: /^(Play|Replay)$/ }).click();
    await answer.click();
    const together = keyNames(await resultNotes(page));
    await expect.poll(() => litNames(page)).toEqual(together);
    await watchLit(page);
    await page.getByRole("button", { name: "Replay" }).click();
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
    await page.getByRole("radio", { name: "Descending" }).check();
    await page.getByRole("button", { name: "Play" }).click();
    await page
      .getByRole("group", { name: "Answers" })
      .getByRole("button")
      .first()
      .click();
    const asked = keyNames(await resultNotes(page));
    await expect.poll(() => litNames(page)).toEqual(asked);

    // Replay lights the top key first. Then the page stops drawing, as a
    // background tab may, and the cues after it never run.
    await page.getByRole("button", { name: "Replay" }).click();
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
    await page.waitForTimeout(4_000);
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
    await page.getByRole("button", { name: "Play" }).click();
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
