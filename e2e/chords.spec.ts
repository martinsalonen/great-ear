import { expect, test, type Page } from "@playwright/test";
import { Note } from "tonal";
import * as find from "./find";

/**
 * The chords exercise (#161). Each test gives the page the same "random"
 * numbers on every load, from a fixed seed.
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    let seed = 161;
    Math.random = () => {
      seed = (seed * 1664525 + 1013904223) % 2 ** 32;
      return seed / 2 ** 32;
    };
  });
});

const answers = (page: Page) =>
  page.getByRole("group", { name: "Answers" }).getByRole("button");

async function openSettings(page: Page) {
  const settings = find.settingsPanel(page);
  if ((await settings.getAttribute("open")) === null) {
    await find.settingsSummary(page).click();
  }
}

test("the start page links to Chords", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Chords/ }).click();
  await expect(page.getByRole("heading", { name: "Chords" })).toBeVisible();
});

test("a first visit opens the course at Triads step 1, broken", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/#/chords");
  await expect(find.settingsPanel(page)).not.toHaveAttribute("open");
  await expect(find.levelLine(page)).toHaveText("Level 1 of 2 · Triads");
  const step = find.stepLine(page);
  await expect(step).toHaveText("Step 1 of 3 · 0/12 points");
  await expect(answers(page)).toHaveText(["Major", "Minor"]);
  await expect(answers(page).first()).toBeDisabled();
  // The first Play introduces both chords, named; the answers still wait.
  await expect(page.getByText("New: Major and Minor")).toBeVisible();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  // The line under the answers, not the keyboard's, which comes only
  // with an answer (#23).
  const line = find.nowPlaying(page).and(page.getByRole("status"));
  await expect(line).toHaveText("Major, then Minor: the 3rd falls a semitone");
  await expect(answers(page).first()).toBeDisabled();
  // Then the question.
  await expect(line).toHaveText("", { timeout: 15000 });
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(answers(page).first()).toBeEnabled();
  await answers(page).first().click();
  await expect(find.result(page)).toHaveText(
    /^(Correct|Not quite).* \([A-G](♯|♭|𝄪|𝄫)? [A-G]/u,
  );
  await expect(page.getByTestId("totals")).toContainText("1 answered");

  // › goes a drill at a time: together, then inversions.
  await page.getByRole("button", { name: "Step up" }).click();
  await expect(step).toHaveText("Step 1 of 3 · together · 0/12 points");
  await page.getByRole("button", { name: "Step up" }).click();
  await expect(step).toHaveText("Step 1 of 3 · inversions · 0/12 points");
  expect(errors).toEqual([]);
});

test("retries the introduction after a failed first piano load (#64)", async ({
  page,
}) => {
  await page.route("**/*.mp3", (route) => route.abort());
  await page.goto("/chords");
  const play = page.getByRole("button", { name: "Play", exact: true });
  const intro = find.nowPlaying(page).and(page.getByRole("status"));
  await play.click();
  await expect(page.getByRole("alert")).toContainText("Couldn't load");
  await expect(intro).toBeEmpty();
  await expect(answers(page).first()).toBeDisabled();
  await expect(find.keyboard(page)).toHaveCount(0);

  await page.unroute("**/*.mp3");
  await play.click();
  await expect(intro).toHaveText("Major, then Minor: the 3rd falls a semitone");
  await expect(answers(page).first()).toBeDisabled();
  await expect(find.keyboard(page)).toHaveCount(0);
  await expect(intro).toBeEmpty({ timeout: 15000 });
  await play.click();
  await expect(answers(page).first()).toBeEnabled();
  await expect(find.keyboard(page)).toHaveCount(0);
  await expect(intro).toBeEmpty();
});

test("asks sevenths in free practice, and compares a wrong answer", async ({
  page,
}) => {
  await page.goto("/#/chords");
  await openSettings(page);
  await page.getByRole("radio", { name: "Sevenths" }).check();
  await expect(page.getByRole("radio", { name: "Free" })).toBeChecked();
  await expect(answers(page)).toHaveText([
    "Major 7th",
    "Minor 7th",
    "Dominant 7th",
    "Half-diminished 7th",
    "Diminished 7th",
  ]);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(answers(page).first()).toBeEnabled();
  // Answer with the key for the first button; if that was right, the next
  // question with the second, until one is wrong, to compare it.
  for (const key of ["1", "2", "3", "4"]) {
    await page.keyboard.press(key);
    const result = find.result(page);
    await expect(result).toBeVisible();
    if ((await result.getAttribute("class")) === "wrong") break;
    await page.getByRole("button", { name: "Next" }).click();
    await expect(answers(page).first()).toBeEnabled({ timeout: 10000 });
  }
  await page.getByRole("button", { name: "Compare" }).click();
  await expect(page.getByText(/^Playing: .*, your choice$/)).toBeVisible();
  // Saved with the group.
  await page.reload();
  await expect(answers(page)).toHaveCount(5);
});

test("fits a 360 px screen with five answers", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/#/chords");
  await openSettings(page);
  await page.getByRole("radio", { name: "Sevenths" }).check();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await answers(page).first().click();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("the Inversions hint names the possible bass notes for each group (#71)", async ({
  page,
}) => {
  await page.goto("/chords");
  await openSettings(page);
  const more = page.getByRole("combobox", { name: "More chords" });
  const hint = page
    .getByRole("group", { name: "Inversions" })
    .getByRole("paragraph");
  await more.selectOption("sixths");
  await expect(hint).toContainText("3rd, 5th or 6th");
  await more.selectOption("more7");
  await expect(hint).toContainText("3rd, 5th or 7th");
  await page.getByRole("radio", { name: "Triads" }).check();
  await expect(hint).toContainText("3rd or 5th");
  await page.getByRole("radio", { name: "Sevenths" }).check();
  await expect(hint).toContainText("3rd, 5th or 7th");
});

test("asks the groups behind More, and the inversions chosen", async ({
  page,
}) => {
  await page.goto("/#/chords");
  await openSettings(page);
  await page.getByRole("combobox", { name: "More chords" }).selectOption("sus");
  await expect(answers(page)).toHaveText(["Suspended 2nd", "Suspended 4th"]);
  await expect(page.getByText("always played in root position")).toBeVisible();
  const inversions = page
    .getByRole("group", { name: "Inversions" })
    .getByRole("checkbox");
  // Suspended chords: root position, fixed.
  await expect(inversions.first()).toBeChecked();
  await expect(inversions.first()).toBeDisabled();
  await page
    .getByRole("combobox", { name: "More chords" })
    .selectOption("sixths");
  await expect(answers(page)).toHaveText(["Major 6th", "Minor 6th"]);
  // Four-note chords have a 3rd inversion to choose.
  await expect(inversions).toHaveCount(4);
  await inversions.nth(2).check();
  await inversions.first().uncheck();
  await expect(inversions.nth(2)).toBeDisabled();
  await expect(find.settingsSummary(page)).toContainText("inversions");
  await page.getByRole("radio", { name: "Triads" }).check();
  await expect(inversions).toHaveCount(3);
  await page.reload();
  await expect(find.settingsSummary(page)).toContainText("inversions");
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
  await page.goto("/#/chords");
  // Free practice, which has no introduction to play first.
  await openSettings(page);
  await page.getByRole("radio", { name: "Sevenths" }).check();
  await find.settingsSummary(page).click();
  const bar = find.actionBar(page);
  const slot = find.resultSlot(page);

  // Before an answer: what to do, and only Play in the bar.
  await expect(
    slot.getByText("Listen to the chord and name its quality."),
  ).toBeVisible();
  await expect(bar.getByRole("button")).toHaveText(["Play"]);
  await bar.getByRole("button", { name: "Play" }).click();
  await expect(answers(page).first()).toBeEnabled();
  const before = await tidyLayout(page);
  // The bar is at the bottom of the screen, though the page goes on under it.
  expect(before.pageHeight).toBeGreaterThan(520);
  expect(before.barBottom).toBe(520);

  // An answer: the result takes the instruction's place, Next joins the
  // bar, and the answers stay where they were.
  await answers(page).first().click();
  await expect(find.result(slot)).toBeVisible();
  await expect(
    slot.getByText("Listen to the chord and name its quality."),
  ).toHaveCount(0);
  await expect(bar.getByRole("button", { name: "Next" })).toBeVisible();
  const after = await tidyLayout(page);
  expect(after.answersBelowHeading).toBe(before.answersBelowHeading);
  expect(after.barBottom).toBe(520);
});

test("keeps Play on screen on a computer with the settings open (#174)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/#/chords");
  await openSettings(page);
  await expect(find.settingsPanel(page)).toHaveAttribute("open", "");
  // The page is far taller than the screen, and the bar stays at its
  // bottom.
  expect(
    await page.evaluate(() => document.documentElement.scrollHeight),
  ).toBeGreaterThan(720);
  await expect(
    find.actionBar(page).getByRole("button", { name: /^Play/ }),
  ).toBeInViewport({ ratio: 1 });
});

test("keeps room for a three-line result on a narrow phone (#174)", async ({
  page,
}) => {
  // The longest result, a wrong answer between two sevenths with long
  // names, takes three lines at this width. Whichever result this question
  // gives, the place it shares with the instruction has room for three, so
  // the answers under it never move.
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/#/chords");
  await openSettings(page);
  await page.getByRole("radio", { name: "Sevenths" }).check();
  await find.settingsSummary(page).click();
  const slotHeight = () =>
    find
      .resultSlot(page)
      .evaluate((slot) => slot.getBoundingClientRect().height);
  const before = await slotHeight();

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(answers(page).first()).toBeEnabled();
  await answers(page).first().click();
  const result = find.result(find.resultSlot(page));
  await expect(result).toBeVisible();
  const threeLines = await result.evaluate((p) => {
    const style = getComputedStyle(p);
    return (
      3 * Number.parseFloat(style.lineHeight) +
      Number.parseFloat(style.paddingTop) +
      Number.parseFloat(style.paddingBottom)
    );
  });
  expect(before).toBeGreaterThanOrEqual(threeLines);
  expect(await slotHeight()).toBe(before);
});

test("shows that the chords can be played after an answer", async ({
  page,
}) => {
  await page.goto("/#/chords");
  await openSettings(page);
  await page.getByRole("radio", { name: "Free" }).check();
  // The icons are only drawn, hidden from screen readers, so they're found
  // by their class.
  const icons = page
    .getByRole("group", { name: "Answers" })
    .locator(".play-icon");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(answers(page).first()).toBeEnabled();
  await expect(icons).toHaveCount(0);
  await answers(page).first().click();
  await expect(find.result(page)).toBeVisible();
  await expect(icons).toHaveCount(await answers(page).count());
  for (const icon of await icons.all()) await expect(icon).toBeVisible();
});

test.describe("the keyboard (#23)", () => {
  /** Free practice with these settings, the settings folded. */
  async function openWith(
    page: Page,
    settings: Record<string, unknown>,
  ): Promise<void> {
    await page.addInitScript((settings) => {
      if (localStorage.getItem("great-ear:chords") === null) {
        localStorage.setItem(
          "great-ear:chords",
          JSON.stringify({ version: 1, settings, progressive: false }),
        );
      }
    }, settings);
    await page.goto("/#/chords");
  }

  /** The notes in the result, "(E G C)", lowest first. */
  async function resultNotes(page: Page): Promise<string[]> {
    const text = await find.result(page).innerText();
    const notes = /\(([^)]+)\)\./.exec(text)?.[1];
    if (!notes) throw new Error(`no notes in the result: ${text}`);
    return notes.split(" ");
  }

  async function litNames(page: Page): Promise<string[]> {
    return (await find.litKeyNames(page).allTextContents()).sort();
  }

  /** The lit keys, as MIDI numbers, lowest first. */
  function litKeys(page: Page): Promise<number[]> {
    return find
      .keyboard(page)
      .locator(".lit")
      .evaluateAll((keys) =>
        keys
          .map((key) => Number((key as SVGGElement).dataset.midi))
          .sort((a, b) => a - b),
      );
  }

  interface Snapshot {
    /** The lit keys, as MIDI numbers, lowest first. */
    keys: number[];
    /** What the "Playing" line says. */
    line: string;
    /** Where the keyboard's top is on the screen, if it's there. */
    top: number | null;
  }

  /**
   * Records which keys are lit, and what the "Playing" line says, each time
   * the page changes; `litLog` and `snapshots` read the record. It watches
   * the page, not the keyboard, as the keyboard comes and goes with the
   * answer.
   */
  async function watchLit(page: Page): Promise<void> {
    await page.evaluate(() => {
      const log: { keys: number[]; line: string; top: number | null }[] = [];
      (window as unknown as { litLog: typeof log }).litLog = log;
      new MutationObserver(() => {
        log.push({
          keys: [...document.querySelectorAll<SVGGElement>(".keyboard .lit")]
            .map((key) => Number(key.dataset.midi))
            .sort((a, b) => a - b),
          line:
            document.querySelector(".bar-keyboard [role=status]")
              ?.textContent ?? "",
          top:
            document.querySelector(".keyboard")?.getBoundingClientRect().top ??
            null,
        });
      }).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
      });
    });
  }

  function snapshots(page: Page): Promise<Snapshot[]> {
    return page.evaluate(
      () => (window as unknown as { litLog: Snapshot[] }).litLog,
    );
  }

  async function litLog(page: Page): Promise<number[][]> {
    return (await snapshots(page)).map((snapshot) => snapshot.keys);
  }

  /** Answers with the first chord, then the next, until one is wrong. */
  async function answerWrongly(page: Page): Promise<void> {
    await page.getByRole("button", { name: "Play", exact: true }).click();
    for (let tries = 0; ; tries++) {
      expect(tries).toBeLessThan(30);
      await expect(answers(page).first()).toBeEnabled({ timeout: 10000 });
      await answers(page)
        .nth(tries % 2)
        .click();
      await expect(find.result(page)).toBeVisible();
      if (await find.wrongResult(page).isVisible()) return;
      await page.getByRole("button", { name: "Next" }).click();
      await expect(find.result(page)).toBeHidden();
    }
  }

  const playing = (page: Page) => page.getByText(/^Playing: /);

  /**
   * The line under the keyboard at rest: shown only once a playback is
   * over, or before one starts. A right answer's reply hides it in the same
   * render as the answer, so waiting for it never ends before that reply.
   */
  const atRest = (page: Page) => page.locator(".bar-keyboard .at-rest");

  /** A note as the page names it, "B𝄫3", as a MIDI number. */
  function midiOf(name: string): number | null {
    return Note.midi(
      name
        .replaceAll("𝄪", "##")
        .replaceAll("𝄫", "bb")
        .replaceAll("♯", "#")
        .replaceAll("♭", "b"),
    );
  }

  test("stays away until an answer, then names the chord asked, as played", async ({
    page,
  }) => {
    // The 3rd inversion of sevenths: the 7th lowest, the root above it.
    await openWith(page, {
      group: "sevenths",
      sound: "together",
      inversions: [3],
    });
    await openSettings(page);
    const keyboard = find.keyboard(page);
    await expect(keyboard).toHaveCount(0);

    // Play and Replay light nothing before an answer.
    await watchLit(page);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(answers(page).first()).toBeEnabled();
    await page.getByRole("button", { name: "Replay" }).click();
    // The settings come back once the sound is over.
    await expect(page.getByRole("radio", { name: "Sevenths" })).toBeEnabled({
      timeout: 5000,
    });
    expect((await litLog(page)).flat()).toEqual([]);
    await expect(keyboard).toHaveCount(0);

    // After an answer: every note of the chord asked by name, in the octave
    // and inversion played, which screen readers get in words, and a dot
    // on its root.
    await answers(page).first().click();
    const notes = await resultNotes(page);
    expect(notes).toHaveLength(4);
    await expect.poll(() => litNames(page)).toEqual([...notes].sort());
    const result = find.result(page);
    const words = result.getByText(/^On the piano: /);
    await expect(words).toHaveText(/, 3rd inversion\.$/);
    expect(await result.ariaSnapshot()).toContain(await words.innerText());
    const played = /^On the piano: (.+), /
      .exec(await words.innerText())?.[1]
      ?.split(" ")
      .map(midiOf);
    expect(await litKeys(page)).toEqual(played);
    // And by sight, under the keyboard.
    await expect(page.getByText(/ · 3rd inversion$/)).toHaveText(
      `${/^On the piano: (.+), /.exec(await words.innerText())?.[1]} · 3rd inversion`,
    );
    const marks = keyboard.locator("g:has(> .mark)");
    await expect(marks).toHaveCount(1);
    // The root is the second note up, above the 7th.
    expect(Number(await marks.getAttribute("data-midi"))).toBe(played?.[1]);
    await expect(marks.locator("text")).toHaveText(notes[1] ?? "");
  });

  test("lights a broken chord's keys in the order heard, and one together at once", async ({
    page,
  }) => {
    await openWith(page, { group: "triads", sound: "broken" });
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await answers(page).first().click();
    await expect(atRest(page)).toBeVisible({ timeout: 10000 });
    const chord = await litKeys(page);
    expect(chord).toHaveLength(3);

    // Replay, broken: the lowest key first, then two, then all three.
    await watchLit(page);
    await page.getByRole("button", { name: "Replay" }).click();
    await expect(playing(page)).toHaveText(/, the one asked$/);
    await expect(playing(page)).toBeHidden({ timeout: 10000 });
    const log = await litLog(page);
    expect(log.find((keys) => keys.length === 1)).toEqual([chord[0]]);
    expect(log.find((keys) => keys.length === 2)).toEqual(chord.slice(0, 2));
    expect(await litKeys(page)).toEqual(chord);

    // Together, from the next question: an answer that wasn't the one
    // asked, tapped, lights all of its own keys at once, never fewer, and
    // never the chord asked.
    await openSettings(page);
    await page.getByRole("radio", { name: /^Together/ }).check();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(answers(page).first()).toBeEnabled();
    await answers(page).first().click();
    const result = await find.result(page).innerText();
    await expect(atRest(page)).toBeVisible({ timeout: 10000 });
    const asked = await litKeys(page);
    expect(asked).toHaveLength(3);
    const other = (await answers(page).allInnerTexts())
      .map((text) => text.replace(/[^A-Za-z ]/g, "").trim())
      .find((name) => !new RegExp(`(Correct: |it was )${name},`).test(result));
    await watchLit(page);
    await answers(page)
      .filter({ hasText: other ?? "" })
      .click();
    await expect(playing(page)).toHaveText(
      new RegExp(`^Playing: ${other} \\(`),
    );
    const heard = /\(([^)]+)\)/
      .exec(await playing(page).innerText())?.[1]
      ?.split(" ")
      .map(midiOf);
    await expect(atRest(page)).toBeVisible({ timeout: 10000 });
    // Then this question's chord asked again, at rest.
    expect(await litKeys(page)).toEqual(asked);
    const together = (await litLog(page)).filter((keys) => keys.length > 0);
    const rest = together.findIndex(
      (keys) => JSON.stringify(keys) === JSON.stringify(asked),
    );
    expect(rest).toBeGreaterThan(0);
    for (const keys of together.slice(0, rest)) expect(keys).toEqual(heard);
    for (const keys of together.slice(rest)) expect(keys).toEqual(asked);
  });

  test("goes back to the chord asked if the last cue never runs", async ({
    page,
  }) => {
    await openWith(page, { group: "triads", sound: "broken" });
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await answers(page).first().click();
    await expect(atRest(page)).toBeVisible({ timeout: 10000 });
    const asked = await litKeys(page);
    expect(asked).toHaveLength(3);

    // Stop drawing after Replay lights the first key, as in a background tab.
    await page.getByRole("button", { name: "Replay" }).click();
    await expect(find.litKeyNames(page)).toHaveCount(1);
    await page.evaluate(() => {
      window.requestAnimationFrame = () => 0;
    });
    await expect(playing(page)).toBeVisible();
    await expect(playing(page)).toBeHidden({ timeout: 5000 });
    await expect(atRest(page)).toBeVisible();
    expect(await litKeys(page)).toEqual(asked);
  });

  test("Compare shows your choice, then the one asked", async ({ page }) => {
    await openWith(page, { group: "triads", sound: "broken" });
    await answerWrongly(page);
    const asked = [...(await resultNotes(page))].sort();
    await expect.poll(() => litNames(page)).toEqual(asked);

    const askedKeys = await litKeys(page);
    await watchLit(page);
    await page.getByRole("button", { name: "Compare" }).click();
    await expect(playing(page)).toHaveText(/, your choice$/);
    const chosen = /\(([^)]+)\)/.exec(await playing(page).innerText())?.[1];
    const chosenKeys = (chosen ?? "").split(" ").map(midiOf);
    // Named in their octaves on the line, without them on the keys.
    await expect
      .poll(() => litNames(page))
      .toEqual(
        (chosen ?? "")
          .split(" ")
          .map((note) => note.replace(/\d+$/, ""))
          .sort(),
      );
    await expect(playing(page)).toHaveText(/, the one asked$/, {
      timeout: 10000,
    });
    await expect.poll(() => litNames(page)).toEqual(asked);
    await expect(playing(page)).toBeHidden({ timeout: 10000 });
    expect(await litNames(page)).toEqual(asked);
    await expect(find.keyboard(page).locator(".mark")).toHaveCount(1);

    // The line and the keys always show the same chord: while one is
    // named, only its keys are lit, if any.
    for (const { keys, line } of await snapshots(page)) {
      const own = line.endsWith(", your choice")
        ? chosenKeys
        : line.endsWith(", the one asked")
          ? askedKeys
          : null;
      if (own) {
        for (const key of keys) expect(own, line).toContain(key);
      }
    }
  });

  test("Next clears the keys, and none of Compare's come back", async ({
    page,
  }) => {
    await openWith(page, { group: "triads", sound: "broken" });
    await answerWrongly(page);
    const playButton = find.actionBar(page).getByRole("button").first();
    await page.getByRole("button", { name: "Compare" }).click();
    await expect(playing(page)).toHaveText(/, your choice$/);
    // Where they are: Play grows to the bar's width when Compare and Next
    // go, but stays at the same height.
    const where = async () => [
      await answers(page).first().boundingBox(),
      (await playButton.boundingBox())?.y,
    ];
    const before = await where();
    await page.getByRole("button", { name: "Next" }).click();
    await watchLit(page);
    await expect(find.keyboard(page)).toHaveCount(0);
    // The answers and Play stay where they were.
    expect(await where()).toEqual(before);

    // Answered at once, while the comparison would still be playing: only
    // the new question's notes ever show.
    await answers(page).first().click();
    const notes = [...(await resultNotes(page))].sort();
    await expect.poll(() => litNames(page)).toEqual(notes);
    const shown = await litKeys(page);
    // Longer than the rest of the comparison would have taken. Every key
    // lit meanwhile, a broken chord's first key or two included, is the
    // new question's.
    await page.waitForTimeout(6000);
    for (const keys of await litLog(page)) {
      if (keys.length > 0) expect(keys).toEqual(shown);
    }
  });

  test("Compare shows your whole choice, even once it's switched off", async ({
    page,
  }) => {
    // The 3rd inversion of sevenths, where qualities' lowest notes differ
    // most: Diminished 7th's 7th, lowest, is a step under the others'.
    await openWith(page, {
      group: "sevenths",
      sound: "together",
      inversions: [3],
    });
    const dim7 = answers(page).filter({ hasText: /^Diminished 7th/ });
    const others = (key: number) => key - 2;
    const white = (midi: number) => ![1, 3, 6, 8, 10].includes(midi % 12);
    // Chosen wrongly, in a question whose other qualities' lowest note is a
    // white key: the keyboard, if it started there, would leave out the
    // chosen chord's lowest note, a semitone under it.
    await page.getByRole("button", { name: "Play", exact: true }).click();
    for (let tries = 0; ; tries++) {
      expect(tries).toBeLessThan(30);
      await expect(dim7).toBeEnabled({ timeout: 10000 });
      await dim7.click();
      await expect(find.result(page)).toBeVisible();
      if (await find.wrongResult(page).isVisible()) {
        // The chord asked, 7th lowest, then its root.
        await expect.poll(() => litKeys(page)).toHaveLength(4);
        const root = (await litKeys(page))[1] ?? NaN;
        if (white(others(root))) break;
      }
      await page.getByRole("button", { name: "Next" }).click();
      await expect(find.result(page)).toBeHidden();
    }
    const root = (await litKeys(page))[1] ?? NaN;

    await openSettings(page);
    await page
      .getByRole("group", { name: "Practise" })
      .getByRole("checkbox", { name: "Diminished 7th", exact: true })
      .uncheck();
    await expect(dim7).toHaveCount(0);
    await watchLit(page);
    await page.getByRole("button", { name: "Compare" }).click();
    await expect(playing(page)).toHaveText(
      /^Playing: Diminished 7th .*, your choice$/,
    );
    const heard = /\(([^)]+)\)/
      .exec(await playing(page).innerText())?.[1]
      ?.split(" ")
      .map(midiOf);
    expect(heard).toHaveLength(4);
    expect(heard?.[0]).toBe(root - 3);
    await expect.poll(() => litKeys(page)).toEqual(heard);
  });

  test("keeps the keys still through Compare on a narrow phone with larger text", async ({
    page,
  }) => {
    // 360 px with text at 150 %, where "Playing: Half-diminished 7th (…),
    // your choice" takes three lines (#23's review).
    await page.setViewportSize({ width: 360, height: 760 });
    await page.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        document.documentElement.style.fontSize = "24px";
      });
    });
    await openWith(page, {
      group: "sevenths",
      sound: "together",
      inversions: [3],
    });
    // Half-diminished 7th chosen, the longest name, when it's wrong.
    const halfDiminished = answers(page).filter({
      hasText: /^Half-diminished 7th/,
    });
    await page.getByRole("button", { name: "Play", exact: true }).click();
    for (let tries = 0; ; tries++) {
      expect(tries).toBeLessThan(30);
      await expect(halfDiminished).toBeEnabled({ timeout: 10000 });
      await halfDiminished.click();
      await expect(find.result(page)).toBeVisible();
      if (await find.wrongResult(page).isVisible()) break;
      await page.getByRole("button", { name: "Next" }).click();
      await expect(find.result(page)).toBeHidden();
    }
    await expect(atRest(page)).toBeVisible({ timeout: 10000 });
    const top = (await find.keyboard(page).boundingBox())?.y;
    await watchLit(page);
    await page.getByRole("button", { name: "Compare" }).click();
    await expect(playing(page)).toHaveText(
      /^Playing: Half-diminished 7th .*, your choice$/,
    );
    await expect(find.keyboard(page)).toBeInViewport({ ratio: 1 });
    // Room for three lines is kept for it, and it fits in the room, in
    // whatever font: with the tests' DejaVu Sans on Linux it takes all three.
    const { lines, fits } = await playing(page).evaluate((text) => {
      const line = text.closest<HTMLElement>(".now-playing");
      const style = line ? getComputedStyle(line) : null;
      const room = parseFloat(style?.minHeight ?? "0");
      return {
        lines: room / parseFloat(style?.lineHeight ?? "1"),
        fits: text.getBoundingClientRect().height <= room + 0.5,
      };
    });
    expect(lines).toBeGreaterThan(2.9);
    expect(fits).toBe(true);
    await expect(playing(page)).toHaveText(/, the one asked$/, {
      timeout: 10000,
    });
    await expect(atRest(page)).toBeVisible({ timeout: 10000 });
    const log = await snapshots(page);
    expect(log.some(({ line }) => line.endsWith(", your choice"))).toBe(true);
    for (const snapshot of log) expect(snapshot.top, snapshot.line).toBe(top);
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
    await openWith(page, { group: "sevenths", inversions: [0, 1, 2, 3] });
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await answers(page).first().click();
    await expect(find.litKeyNames(page)).toHaveCount(4);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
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
    // No two names overlap.
    for (const [i, { name: a }] of keys.entries()) {
      for (const { name: b } of keys.slice(i + 1)) {
        const apart =
          (a?.right ?? NaN) <= (b?.left ?? NaN) ||
          (b?.right ?? NaN) <= (a?.left ?? NaN) ||
          (a?.bottom ?? NaN) <= (b?.top ?? NaN) ||
          (b?.bottom ?? NaN) <= (a?.top ?? NaN);
        expect(apart).toBe(true);
      }
    }
  });
});
