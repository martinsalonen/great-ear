import type { Locator, Page } from "@playwright/test";
import { expect, playFor, test } from "./clock";
import { Note } from "tonal";
import * as find from "./find";
import { watchSamples, expectSilence } from "./watchSamples";
import {
  applySettings,
  closePanel,
  expectTotals,
  openCourse,
  openSettings,
  openStats,
  settingsPanel,
} from "./interval-panels";

const answers = (page: Page) =>
  page.getByRole("group", { name: "Answers", exact: true }).getByRole("button");
const main = (page: Page) => page.locator(".ch-main");
const strip = (page: Page) => page.locator(".ch-score");
const compare = (page: Page) => page.getByRole("button", { name: /compare/i });
const feedback = (page: Page) => page.locator(".ch-feedback");
const symbol = (page: Page) => page.locator(".ch-symbol");
const pitches = (page: Page) => page.locator(".ch-pitch b");
const wave = (page: Page) => page.locator(".listening-wave");
const ringing = (page: Page) =>
  find.keyboard(page).locator("[data-midi].ringing");
const sevenths = [
  "Major 7th",
  "Minor 7th",
  "Dominant 7th",
  "Half-diminished 7th",
  "Diminished 7th",
];

/**
 * 0.18 draws D and the first quality in every group, even after a redraw
 * on changing settings. This gives known pitches independently of the UI.
 * Without a save we exercise the real first visit, including the course.
 */
async function openChords(
  page: Page,
  settings?: Record<string, unknown>,
  draw = 0.18,
  progress?: Record<string, unknown>,
) {
  await page.addInitScript(
    ({ settings, draw, progress }) => {
      Math.random = () => draw;
      if (settings && localStorage.getItem("great-ear:chords") === null) {
        localStorage.setItem(
          "great-ear:chords",
          JSON.stringify({
            version: 1,
            settings,
            progressive: !!progress,
            progress,
          }),
        );
      }
    },
    { settings, draw, progress },
  );
  await page.goto("/chords");
  await expect(main(page)).toHaveAccessibleName(/start quiz/i);
}

test("Enter reopens Settings after Escape returns focus to its button", async ({
  page,
}) => {
  await openChords(page);
  const panel = await openSettings(page);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Settings", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(panel).toBeVisible();
  await closePanel(page);
  await expect(main(page)).toHaveAccessibleName(/start quiz/i);
});

test("holding Enter on a focused answer advances once without answering again", async ({
  page,
}) => {
  await openChords(page);
  await start(page);
  await grade(page, 1, false);
  await expect(answers(page).nth(1)).toBeFocused();
  await page.keyboard.down("Enter");
  await expect(main(page)).toHaveAccessibleName("Replay");
  await expect(answers(page).first()).toBeEnabled();
  // Repeat after audio starts, when a native click would grade the new question.
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(main(page)).toHaveAccessibleName("Replay");
  await expect(find.result(page)).toHaveCount(0);
  await expectTotals(page, /^1 answered, 0 correct/);
});

test("reverting Sound keeps the unanswered chord in Free practice", async ({
  page,
}) => {
  await openChords(page, { sound: "broken" });
  await start(page);
  const panel = await openSettings(page);
  await panel.getByRole("radio", { name: /^Together/ }).check();
  await panel.getByRole("radio", { name: /^Broken/ }).check();
  await applySettings(page);
  await expect(main(page)).toHaveAccessibleName("Replay");
  await grade(page, 0, true);
});

test("Replay and A can restart a chord before it finishes", async ({
  page,
}) => {
  await openChords(page);
  await start(page);
  await expect(wave(page)).toHaveClass(/active/);
  const starts = await watchSamples(page);
  await page.keyboard.press("a");
  await expect.poll(starts).toBeGreaterThan(0);
  const afterShortcut = await starts();
  await expect(wave(page)).toHaveClass(/active/);
  await main(page).click();
  await expect.poll(starts).toBeGreaterThan(afterShortcut);
  await expect(find.keyboard(page)).toHaveCount(0);
  await expectTotals(page, /^0 answered/);
});

test("announces the next level and its new chords when Triads is complete", async ({
  page,
}) => {
  await openChords(page, { group: "triads" }, 0.001, {
    triads: { step: 3, drill: 3, points: 11, newest: { aug: 5 } },
  });
  await start(page);
  await grade(page, 0, true);
  await expect(find.announcements(page)).toHaveText([
    "Level up! Triads complete. Next: Sevenths.",
  ]);
  await expect(main(page)).toHaveAttribute("aria-keyshortcuts", "Space Enter");
  await main(page).click();
  await expect(find.announcements(page)).toHaveText([
    "Level 2 of 2: Sevenths",
    "New: Dominant 7th and Minor 7th",
  ]);
  await start(page);
  await expect(find.announcements(page)).toHaveCount(0);
});

async function done(panel: Locator) {
  await panel.getByRole("button", { name: "Done", exact: true }).click();
  await expect(panel).toBeHidden();
}

async function expectChoices(page: Page, names: string[]) {
  await expect(answers(page)).toHaveCount(names.length);
  for (const [i, name] of names.entries()) {
    const button = answers(page).nth(i);
    await expect(button.getByText(name, { exact: true })).toBeVisible();
    await expect(button).toHaveAttribute("aria-keyshortcuts", String(i + 1));
  }
}

async function start(page: Page) {
  await expect(main(page)).toHaveAccessibleName(/start quiz/i);
  await main(page).click();
  await expect(find.keyboard(page)).toHaveCount(0);
  await expect(answers(page).first()).toBeEnabled({ timeout: 12000 });
  await expect(find.result(page)).toHaveCount(0);
}

async function grade(page: Page, index: number, correct: boolean) {
  await answers(page).nth(index).click();
  await expect(
    correct ? find.rightResult(page) : find.wrongResult(page),
  ).toBeVisible();
  await expect(main(page)).toHaveAccessibleName(/next/i);
  await expect(strip(page)).toBeVisible();
  await expect(strip(page).getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /replay/i })).toHaveCount(0);
}

async function idle(page: Page) {
  await expect(wave(page)).not.toHaveClass(/\bactive\b/, { timeout: 15000 });
  await expect(ringing(page)).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
}

async function chooseSevenths(page: Page) {
  const panel = await openSettings(page);
  await panel.getByRole("radio", { name: "Sevenths", exact: true }).check();
  await expect(panel.getByRole("radio", { name: "Free" })).toBeChecked();
  await applySettings(page);
  await expectChoices(page, sevenths);
}

test("the start page links to Chords", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Chords/ }).click();
  await expect(page).toHaveURL(/\/chords$/);
  await expect(page.locator("#chords-heading")).toBeVisible();
  await expect(main(page)).toHaveAccessibleName(/start quiz/i);
});

test("Triads starts broken with optional, unscored Major and Minor examples", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openChords(page);
  await expect(settingsPanel(page)).toBeHidden();
  await expect(page.locator(".ch-meta")).toContainText(/broken/i);
  await expectChoices(page, ["Major", "Minor"]);
  const course = await openCourse(page);
  await expect(find.levelLine(page)).toHaveText(/1 of 2.*Triads/);
  const step = find.stepLine(page);
  await expect(step).toHaveText(/Step 1 of 3.*0\/12/);
  await expect(
    course.getByRole("button", { name: "Step down" }),
  ).toBeDisabled();
  await done(course);

  await expect(strip(page).getByRole("button")).toHaveCount(0);
  await expect(pitches(page)).toHaveText(["C4", "E4", "G4"]);
  await answers(page).first().click();
  await expect(ringing(page)).toHaveCount(3, { timeout: 12000 });
  await expect(symbol(page)).toContainText(/major/i);
  await page.keyboard.press("2");
  await expect(symbol(page)).toContainText(/minor/i);
  await expect(pitches(page)).toHaveText(["C4", "E♭4", "G4"]);
  await expect(page.locator(".ch-pitch small")).toHaveText([
    "Do 1",
    "Me ♭3",
    "So 5",
  ]);
  await expect(page.locator('.ch-pitch[data-highlight="change"] b')).toHaveText(
    "E♭4",
  );
  await expect(page.locator(".ch-grid")).toContainText(
    /half[ -]step|semitone/i,
  );
  await expect(ringing(page)).toHaveCount(3);
  await expect(find.result(page)).toHaveCount(0);
  await expectTotals(page, /^0 answered/);

  await start(page);
  await expect(wave(page)).toHaveClass(/\bactive\b/);
  await grade(page, 0, true);
  await expect(pitches(page)).toHaveText(["D3", "F♯3", "A3"]);
  await expect(feedback(page)).toContainText(/\+\s*1\b/);
  const stats = await openStats(page);
  await expect(stats.getByTestId("totals")).toContainText(
    /^1 answered, 1 correct/,
  );
  await expect(
    stats.getByRole("row", { name: /^Major\b/ }).getByRole("cell"),
  ).toHaveText(["–", /1 of 1/]);
  await done(stats);

  await openCourse(page);
  await expect(step).toHaveText(/1\/12.*Major.*1 of 5.*Minor.*0 of 5/);
  const up = course.getByRole("button", { name: "Step up" });
  await up.click();
  await expect(step).toHaveText(/Step 1 of 3.*together.*0\/12/);
  await up.click();
  await expect(step).toHaveText(/Step 1 of 3.*inversions.*0\/12/);
  await done(course);
  expect(errors).toEqual([]);
});

test("retries a failed example without grading it (#64)", async ({ page }) => {
  await page.route("**/*.mp3", (route) => route.abort());
  await openChords(page);
  const alert = page.getByRole("alert");
  await answers(page).last().click();
  await expect(alert).toContainText(/load/i);
  await expect(find.result(page)).toHaveCount(0);
  await page.unroute("**/*.mp3");
  await answers(page).last().click();
  await expect(ringing(page)).toHaveCount(3, { timeout: 12000 });
  await expect(symbol(page)).toContainText(/minor/i);
  await expect(alert).toBeHidden();
  await expectTotals(page, /^0 answered/);
});

test("a failed Start quiz keeps answers locked until Replay succeeds", async ({
  page,
}) => {
  await page.route("**/*.mp3", (route) => route.abort());
  await openChords(page);
  const alert = page.getByRole("alert");
  await main(page).click();
  await expect(alert).toContainText(/load/i);
  await expect(answers(page).first()).toBeDisabled();
  await page.keyboard.press("1");
  await expect(find.result(page)).toHaveCount(0);
  await expect(find.keyboard(page)).toHaveCount(0);
  await page.unroute("**/*.mp3");
  await expect(main(page)).toHaveAccessibleName(/replay/i);
  await main(page).click();
  await expect(answers(page).first()).toBeEnabled({ timeout: 12000 });
  await expect(alert).toBeHidden();
  await expect(find.keyboard(page)).toHaveCount(0);
  await grade(page, 0, true);
  await expectTotals(page, /^1 answered/);
});

test("Free Sevenths accepts numeric answers, compares a miss and survives reload", async ({
  page,
}) => {
  await openChords(page);
  await chooseSevenths(page);
  await start(page);
  await page.keyboard.press("2");
  await expect(find.wrongResult(page)).toBeVisible();
  await expect(answers(page).nth(1)).toHaveAttribute("data-grade", "miss");
  await expect(answers(page).first()).toHaveAttribute("data-grade", "right");
  await expect(compare(page)).toBeVisible();
  await page.keyboard.press("c");
  await expect(answers(page).nth(1)).toHaveAttribute("data-sound", "true");
  await expect(symbol(page)).toContainText(/minor 7th/i);
  await page.reload();
  await expectChoices(page, sevenths);
  await expect(find.result(page)).toHaveCount(0);
  await expectTotals(page, /^1 answered, 0 correct/);
});

test("the piano uses Scale Degrees printed labels for chord tones and graded answers", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openChords(page, undefined, 0.001);
  const piano = find.keyboard(page);
  const labelStyle = () =>
    piano
      .locator('.key-guide[data-degree="3"] .syllable')
      .first()
      .evaluate((el) => {
        const css = getComputedStyle(el);
        return [
          css.fontFamily,
          css.fontWeight,
          css.fontSize,
          css.fill,
          css.getPropertyValue("--paper"),
        ];
      });
  const third = await labelStyle();
  await expect(piano.locator(".degree-paper")).toHaveCount(3);
  await expect(piano.locator(".degree-wash")).toHaveCount(3);
  await expect(piano.locator(".key-guide.on-black")).toHaveText("Me♭3");
  await answers(page).nth(1).click();
  await expect(
    piano.locator('.on-black[data-degree="b3"] .degree-paper'),
  ).toBeVisible();
  await start(page);
  await grade(page, 1, false);
  await expect(piano.locator(".target .degree-paper")).toBeVisible();
  await expect(piano.locator(".mistake .degree-paper")).toBeVisible();
  await page.goto("/degrees");
  expect(await labelStyle()).toEqual(third);
});

test("Close discards changes and Apply changes commits note labels on both displays", async ({
  page,
}) => {
  await openChords(page);
  const panel = await openSettings(page);
  await panel.getByRole("radio", { name: "Numbers" }).check();
  await panel.getByRole("radio", { name: "Sevenths" }).check();
  await closePanel(page);
  await expectChoices(page, ["Major", "Minor"]);
  const labels = page.locator(".ch-pitch small");
  await expect(labels).toHaveText(["Do 1", "Mi 3", "So 5"]);
  const third = find
    .keyboard(page)
    .getByRole("button", { name: "E4", exact: true });
  await expect(third).toHaveAccessibleDescription("Mi 3");
  for (const [name, text] of [
    ["Numbers", ["1", "3", "5"]],
    ["Solfège", ["Do", "Mi", "So"]],
    ["Both", ["Do 1", "Mi 3", "So 5"]],
  ] as const) {
    await openSettings(page);
    await expect(
      panel.getByRole("radio", { name: "Progressive" }),
    ).toBeChecked();
    await panel.getByRole("radio", { name, exact: true }).check();
    await applySettings(page);
    await expect(labels).toHaveText([...text]);
    await expect(third).toHaveAccessibleDescription(text[1]);
    await expect(
      find.keyboard(page).locator('.key-guide[data-degree="3"] text'),
    ).toHaveText(text[1].split(" "));
    await expect(pitches(page)).toHaveText(["C4", "E4", "G4"]);
  }
  await expectTotals(page, /^0 answered/);
});

test("the Inversions hint names each group's possible bass notes (#71)", async ({
  page,
}) => {
  await openChords(page);
  const panel = await openSettings(page);
  const more = panel.getByRole("combobox", { name: "More chords" });
  const hint = panel
    .getByRole("group", { name: "Inversions" })
    .getByRole("paragraph");
  await more.selectOption("sixths");
  await expect(hint).toContainText(/3rd.*5th.*6th/);
  await more.selectOption("more7");
  await expect(hint).toContainText(/3rd.*5th.*7th/);
  await panel.getByRole("radio", { name: "Triads" }).check();
  await expect(hint).toContainText(/3rd.*5th/);
  await expect(hint).not.toContainText(/6th|7th/);
  await panel.getByRole("radio", { name: "Sevenths" }).check();
  await expect(hint).toContainText(/3rd.*5th.*7th/);
});

test("More groups enforce valid inversions and remember the selection", async ({
  page,
}) => {
  await openChords(page);
  const panel = await openSettings(page);
  const more = panel.getByRole("combobox", { name: "More chords" });
  const inversions = panel
    .getByRole("group", { name: "Inversions" })
    .getByRole("checkbox");
  await more.selectOption("sus");
  await expect(
    panel.getByRole("paragraph").filter({
      hasText: /suspended.*root position/i,
    }),
  ).toBeVisible();
  await expect(inversions.first()).toBeChecked();
  for (const option of await inversions.all())
    await expect(option).toBeDisabled();
  await applySettings(page);
  await expectChoices(page, ["Suspended 2nd", "Suspended 4th"]);

  await openSettings(page);
  await more.selectOption("sixths");
  await expect(inversions).toHaveCount(4);
  await inversions.nth(2).check();
  await inversions.first().uncheck();
  await expect(inversions.nth(2)).toBeDisabled();
  await applySettings(page);
  await expectChoices(page, ["Major 6th", "Minor 6th"]);
  await expect(symbol(page)).toContainText(/2nd inversion/i);
  await openSettings(page);
  await panel.getByRole("radio", { name: "Triads" }).check();
  await expect(inversions).toHaveCount(3);
  await expect(inversions.nth(2)).toBeChecked();
  await applySettings(page);
  await page.reload();
  await expect(symbol(page)).toContainText(/2nd inversion/i);
  await openSettings(page);
  await expect(inversions.nth(2)).toBeChecked();
  await expect(inversions.nth(2)).toBeDisabled();
  await closePanel(page);
  await start(page);
  await grade(page, 0, true);
  await expect(pitches(page)).toHaveText(["A3", "D4", "F♯4"]);
});

/** The guides stay visible at rest. Only the keys marked ringing sound. */
interface Frame {
  keys: number[];
  pitches: string[];
  highlighted: string[];
  symbol: string;
  option: number;
  top: number | null;
}

type RecordedPage = typeof window & {
  chordFrames: Frame[];
  chordObserver?: MutationObserver;
};

async function watch(page: Page) {
  await page.evaluate(() => {
    const target = window as RecordedPage;
    target.chordObserver?.disconnect();
    target.chordFrames = [];
    const read = (selector: string) =>
      [...document.querySelectorAll(selector)].map(
        (el) => el.textContent ?? "",
      );
    target.chordObserver = new MutationObserver(() => {
      const keyboard = document.querySelector(".ch-board .keyboard");
      target.chordFrames.push({
        keys: [...document.querySelectorAll(".keyboard [data-midi].ringing")]
          .map((key) => Number(key.getAttribute("data-midi")))
          .sort((a, b) => a - b),
        pitches: read(".ch-pitch b"),
        highlighted: read('.ch-pitch[data-ring="true"] b'),
        symbol: document.querySelector(".ch-symbol")?.textContent ?? "",
        option: [...document.querySelectorAll(".ch-option")].findIndex(
          (el) => el.getAttribute("data-sound") === "true",
        ),
        top: keyboard?.getBoundingClientRect().top ?? null,
      });
    });
    target.chordObserver.observe(document.body, {
      subtree: true,
      attributes: true,
      childList: true,
      characterData: true,
    });
  });
}

function frames(page: Page) {
  return page.evaluate(() => (window as RecordedPage).chordFrames);
}

function midi(name: string) {
  const number = Note.midi(
    name
      .replaceAll("𝄪", "##")
      .replaceAll("𝄫", "bb")
      .replaceAll("♯", "#")
      .replaceAll("♭", "b"),
  );
  if (number === null) throw new Error("Unrecognised pitch " + name);
  return number;
}

function broken(notes: string[]) {
  return notes.map((_, i) => notes.slice(0, i + 1));
}

/**
 * Check every transition, including silence between chords and at the end.
 * The observer catches short notes without polling for a 350 ms window.
 */
async function expectSequence(
  page: Page,
  parts: {
    option: number;
    quality: RegExp;
    notes: string[];
    broken?: boolean;
  }[],
) {
  await idle(page);
  const log = await frames(page);
  const changes: number[][] = [];
  for (const frame of log) {
    const { keys, option, highlighted } = frame;
    expect(highlighted.map(midi)).toEqual(keys);
    if (keys.length) {
      const part = parts.find((p) => p.option === option);
      if (!part) throw new Error("Unexpected sounding option " + option);
      expect(frame.symbol).toMatch(part.quality);
      expect(frame.pitches).toEqual(part.notes);
      expect(highlighted).toEqual(part.notes.slice(0, keys.length));
    } else {
      expect(option).toBe(-1);
    }
    const previous = changes.at(-1) ?? [];
    if (previous.join() !== keys.join()) changes.push(keys);
  }
  expect(changes).toEqual(
    parts.flatMap((part) => [
      ...(part.broken ? broken(part.notes) : [part.notes]).map((notes) =>
        notes.map(midi),
      ),
      [],
    ]),
  );
}

const major = { option: 0, quality: /major/i, notes: ["D3", "F♯3", "A3"] };
const minor = { option: 1, quality: /minor/i, notes: ["D3", "F3", "A3"] };
const inverted = {
  group: "sevenths",
  sound: "together",
  inversions: [3],
};
const majorSeventh = {
  option: 0,
  quality: /major 7th/i,
  notes: ["C♯4", "D4", "F♯4", "A4"],
};

test("no piano clues during the question or Replay, then the actual inversion (#23)", async ({
  page,
}) => {
  await openChords(page, inverted);
  await watch(page);
  await start(page);
  await idle(page);
  await expect(main(page)).toHaveAccessibleName(/replay/i);
  await main(page).click();
  await expect(wave(page)).toHaveClass(/\bactive\b/);
  await idle(page);
  const log = await frames(page);
  // Ignore pointer/focus mutations while the example is still on screen.
  const hidden = log.findIndex((frame) => frame.top === null);
  expect(hidden).toBeGreaterThanOrEqual(0);
  for (const frame of log.slice(hidden)) {
    expect(frame.top).toBeNull();
    expect(frame.pitches).toEqual([]);
    expect(frame.keys).toEqual([]);
    expect(frame.option).toBe(-1);
  }
  await expect(find.keyboard(page)).toHaveCount(0);
  await expect(symbol(page)).toHaveCount(0);
  await expect(find.result(page)).toHaveCount(0);
  const panel = await openSettings(page);
  await expect(panel.getByRole("radio", { name: "Sevenths" })).toBeEnabled();
  await closePanel(page);
  await grade(page, 0, true);
  await expect(pitches(page)).toHaveText(majorSeventh.notes);
  await expect(symbol(page)).toContainText(/3rd inversion/i);
  const spoken = await find.result(page).ariaSnapshot();
  expect(spoken).toMatch(/major 7th/i);
  expect(spoken).toMatch(/3rd inversion/i);
  for (const note of majorSeventh.notes) {
    expect(spoken).toContain(note);
    const key = find
      .keyboard(page)
      .getByRole("button", { name: note, exact: true });
    await expect(key).toHaveAttribute("data-midi", String(midi(note)));
  }
  // The root is second, one semitone above the bass.
  await expect(page.locator(".ch-pitch small")).toHaveText([
    "Ti 7",
    "Do 1",
    "Mi 3",
    "So 5",
  ]);
  const root = find.keyboard(page).locator('[data-midi="62"]');
  await expect(root).toHaveAccessibleDescription("Do 1");
  await expect(find.keyboard(page).locator(".key-guide .syllable")).toHaveText([
    "Ti",
    "Do",
    "Mi",
    "So",
  ]);
});

test("a correct answer sounds together once, then its answer button replays the broken question", async ({
  page,
}) => {
  await openChords(page);
  await start(page);
  await expect(answers(page).locator(".ch-play")).toHaveCount(0);
  await watch(page);
  await expect(wave(page)).toHaveClass(/\bactive\b/);
  await grade(page, 0, true);
  await expect(compare(page)).toHaveCount(0);
  await expectSequence(page, [major]);
  await expect(answers(page).locator(".ch-play")).toHaveCount(2);
  for (const icon of await answers(page).locator(".ch-play").all()) {
    await expect(icon).toBeVisible();
  }
  await watch(page);
  await answers(page).first().click();
  await expectSequence(page, [{ ...major, broken: true }]);
  await expect(pitches(page)).toHaveText(major.notes);

  // The other tile is now an audition, even via its number key.
  await watch(page);
  await page.keyboard.press("2");
  await expect(symbol(page)).toContainText(/minor/i);
  await expect(feedback(page)).toContainText(/minor/i);
  await expectSequence(page, [{ ...minor, broken: true }]);
  await expect(symbol(page)).toContainText(/major/i);
  await expect(pitches(page)).toHaveText(major.notes);
  await expect(find.rightResult(page)).toBeVisible();
  await expectTotals(page, /^1 answered, 1 correct/);
});

test("A replays the graded question even during an audition", async ({
  page,
}) => {
  await openChords(page);
  await start(page);
  await grade(page, 0, true);
  await answers(page).nth(1).click();
  await expect(answers(page).nth(1)).toHaveAttribute("data-sound", "true");
  await expect(symbol(page)).toContainText(/minor/i);
  await page.keyboard.press("a");
  await expect(answers(page).first()).toHaveAttribute("data-sound", "true");
  await expect(pitches(page)).toHaveText(major.notes);
  await expect(ringing(page)).toHaveCount(3);
  await idle(page);
  await expectTotals(page, /^1 answered, 1 correct/);
});

test("a wrong answer is silent, Compare plays the choice then the question, A replays the question", async ({
  page,
}) => {
  await openChords(page, { group: "triads", sound: "broken" });
  await start(page);
  await idle(page);
  const starts = await watchSamples(page);
  await watch(page);
  await grade(page, 1, false);
  await expectSilence(page, starts);
  await expectSequence(page, []);
  await expect(pitches(page)).toHaveText(major.notes);
  await expect(find.wrongResult(page)).toContainText(/minor/i);
  const keyboard = find.keyboard(page);
  const mistake = keyboard.locator("[data-midi].mistake");
  const target = keyboard.locator("[data-midi].target");
  await expect(mistake).toHaveAttribute("data-midi", "53");
  await expect(mistake).toHaveAccessibleDescription(/Me ♭3/);
  await expect(target).toHaveAttribute("data-midi", "54");
  await expect(target).toHaveAccessibleDescription(/Mi 3/);
  await watch(page);
  await compare(page).click();
  await expect(symbol(page)).toContainText(/minor/i);
  expect(await starts()).toBeGreaterThan(0);
  await expect(feedback(page)).toContainText(
    /your (choice|answer)|you (chose|picked)/i,
  );
  await expect(page.locator('.ch-pitch[data-highlight="miss"] b')).toHaveText(
    "F3",
  );
  await expectSequence(page, [
    { ...minor, broken: true },
    { ...major, broken: true },
  ]);
  await expect(pitches(page)).toHaveText(major.notes);
  await expect(find.wrongResult(page)).toBeVisible();
  await watch(page);
  await page.keyboard.press("a");
  await expectSequence(page, [{ ...major, broken: true }]);
  await expectTotals(page, /^1 answered, 0 correct/);
});

test("settings after grading preserve the old sound, then Next uses Together for auditions", async ({
  page,
}) => {
  await openChords(page, {
    group: "triads",
    sound: "broken",
    rootRotation: "manual",
  });
  await start(page);
  await grade(page, 1, false);
  const panel = await openSettings(page);
  await panel.getByRole("radio", { name: /^Together/ }).check();
  await applySettings(page);
  await expect(find.wrongResult(page)).toBeVisible();
  await watch(page);
  await answers(page).first().click();
  await expectSequence(page, [{ ...major, broken: true }]);
  await main(page).click();
  await expect(find.result(page)).toHaveCount(0);
  await expect(page.locator(".ch-meta")).toContainText(/together/i);
  await expect(answers(page).first()).toBeEnabled();
  // Whatever the new question, a different tile must sound as one chord.
  await answers(page).last().click();
  await expect(find.result(page)).toBeVisible();
  await idle(page);
  const asked = await pitches(page).allTextContents();
  expect(asked).toHaveLength(3);
  const other = asked.join() === major.notes.join() ? minor : major;
  await watch(page);
  await answers(page).nth(other.option).click();
  await expectSequence(page, [other]);
  await expect(pitches(page)).toHaveText(asked);
  await expectTotals(page, /^2 answered/);
});

test("Compare retains a removed choice's low seventh and original voicing until Next", async ({
  page,
}) => {
  await openChords(page, inverted);
  await start(page);
  await grade(page, 4, false);
  await expect(pitches(page)).toHaveText(majorSeventh.notes);
  const panel = await openSettings(page);
  const dim7 = panel.getByRole("checkbox", {
    name: "Diminished 7th",
    exact: true,
  });
  await dim7.uncheck();
  await applySettings(page);
  await expect(find.wrongResult(page)).toBeVisible();
  await openSettings(page);
  await expect(dim7).not.toBeChecked();
  await closePanel(page);

  // C♭4 lies below C4, the lowest note of all the remaining choices.
  const diminished = ["C♭4", "D4", "F4", "A♭4"];
  const choice = {
    option: 4,
    quality: /diminished 7th/i,
    notes: diminished,
  };
  await watch(page);
  await compare(page).click();
  await expect(pitches(page)).toHaveText(diminished);
  await expect(find.keyboard(page).locator('[data-midi="59"]')).toHaveClass(
    /ringing/,
  );
  await expectSequence(page, [
    choice,
    majorSeventh,
    { ...choice, broken: true },
    { ...majorSeventh, broken: true },
  ]);
  await expect(pitches(page)).toHaveText(majorSeventh.notes);
  await main(page).click();
  await expect(find.result(page)).toHaveCount(0);
  await expectChoices(page, sevenths.slice(0, 4));
  await expect(answers(page).first()).toBeEnabled();
});

test("a missing final draw still clears the ringing keys and restores the answer", async ({
  page,
}) => {
  await openChords(page, { sound: "broken" });
  await start(page);
  await grade(page, 2, false);
  await answers(page).nth(1).click();
  // Drop future draws as soon as the first key lights, as in a background tab.
  await page.waitForFunction(() => {
    const lit = document.querySelectorAll(".keyboard [data-midi].ringing");
    if (lit.length !== 1) return false;
    window.requestAnimationFrame = () => 0;
    return true;
  });
  await expect.poll(() => symbol(page).textContent()).toMatch(/minor/i);
  await expect.poll(() => ringing(page).count(), { timeout: 5000 }).toBe(0);
  await expect(symbol(page)).toContainText(/major/i);
  await expect(pitches(page)).toHaveText(major.notes);
  await idle(page);
});

/** Document positions, so scrolling a button into view can't hide a jump. */
async function positions(page: Page) {
  return page.evaluate(() => {
    const rect = (element: Element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return [x, y + window.scrollY, width, height].map(Math.round);
    };
    // When Compare appears, both buttons together occupy Replay’s place.
    const main = document.querySelector(".ch-main")!.getBoundingClientRect();
    const compare = document
      .querySelector(".ch-controls .compare")
      ?.getBoundingClientRect();
    if (
      compare &&
      (compare.right >= main.left ||
        compare.top !== main.top ||
        compare.bottom !== main.bottom)
    )
      throw new Error(
        "Compare must sit to the left of Next and match its height",
      );
    const left = compare?.left ?? main.left;
    return {
      answers: [...document.querySelectorAll(".ch-option")].map(rect),
      controls: [
        left,
        main.top + window.scrollY,
        main.right - left,
        main.height,
      ].map(Math.round),
    };
  });
}

test("Next cancels Compare immediately and no old cue reaches the new answer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openChords(page, { group: "triads", sound: "broken" });
  await start(page);
  await grade(page, 1, false);
  await compare(page).click();
  await expect(answers(page).nth(1)).toHaveAttribute("data-sound", "true");
  const before = await positions(page);
  await watch(page);
  await main(page).click();
  await expect(find.keyboard(page)).toHaveCount(0);
  await expect(find.result(page)).toHaveCount(0);
  await expect(answers(page).first()).toBeEnabled();
  expect(await positions(page)).toEqual(before);
  await answers(page).first().click();
  await expect(find.result(page)).toBeVisible();
  const next = await pitches(page).allTextContents();
  expect(next).toHaveLength(3);
  expect(next[0]).not.toBe(major.notes[0]);

  // A full broken comparison lasts 5.4s. Watch beyond its original end,
  // including the period after the new answer's brief reply has finished.
  await playFor(6000);
  const log = await frames(page);
  const hidden = log.findIndex((f) => f.top === null);
  expect(hidden).toBeGreaterThanOrEqual(0);
  const after = log.slice(hidden);
  expect(after.some((f) => f.top !== null)).toBe(true);
  for (const frame of after) {
    expect(frame.pitches).toEqual(frame.top === null ? [] : next);
    if (frame.keys.length) expect(frame.keys).toEqual(next.map(midi));
  }
  await expect(pitches(page)).toHaveText(next);
  await idle(page);
});

test("a piano key can be heard without answering or advancing", async ({
  page,
}) => {
  await openChords(page);
  const key = find
    .keyboard(page)
    .getByRole("button", { name: "E4", exact: true });
  await key.press("Enter");
  await expect(key).toHaveClass(/\bpressed\b/, { timeout: 12000 });
  await expect(page.locator(".ch-rail")).toContainText("E4");
  await expect(main(page)).toHaveAccessibleName(/start quiz/i);
  await start(page);
  await grade(page, 1, false);
  const root = find
    .keyboard(page)
    .getByRole("button", { name: "D3", exact: true });
  await root.press("ArrowRight");
  await page.keyboard.press("Space");
  await expect(find.keyboard(page).locator(".pressed")).toHaveAttribute(
    "data-midi",
    "51",
  );
  await expect(find.wrongResult(page)).toBeVisible();
  await expectTotals(page, /^1 answered, 0 correct/);
});

test("resuming the course after grading does not award points for a Free answer", async ({
  page,
}) => {
  await openChords(page, { group: "triads", chosen: ["M", "m"] });
  await start(page);
  await grade(page, 0, true);
  const panel = await openSettings(page);
  await panel.getByRole("radio", { name: "Progressive" }).check();
  await applySettings(page);
  await expect(find.rightResult(page)).toBeVisible();
  await expect(feedback(page)).not.toContainText(/\+\s*1\b/);
  const course = await openCourse(page);
  await expect(find.stepLine(page)).toHaveText(/Step 1 of 3.*0\/12/);
  await done(course);
  await expectTotals(page, /^1 answered, 1 correct/);
});

test("advancing requires five of each new quality even at 12 points", async ({
  page,
}) => {
  await openChords(page, { group: "triads" }, 0.18, {
    triads: { step: 1, drill: 0, points: 12, newest: { M: 5, m: 4 } },
  });
  await start(page);
  await grade(page, 0, true);
  await expect(feedback(page)).not.toContainText(/\+\s*1\b/);
  await page.keyboard.press("a");
  await expect(ringing(page)).toHaveCount(3);
  const course = await openCourse(page);
  await expect(find.stepLine(page)).toHaveText(/12\/12.*Minor.*4 of 5/);
  await done(course);
  await expectTotals(page, /^1 answered, 1 correct/);
});

test("a drill change preserves the sound of the graded question through replay", async ({
  page,
}) => {
  await openChords(page, { group: "triads" }, 0.18, {
    triads: { step: 1, drill: 0, points: 11, newest: { M: 4, m: 5 } },
  });
  await start(page);
  await grade(page, 0, true);
  await expect(feedback(page)).toContainText(/together/i);
  await idle(page);
  await watch(page);
  await answers(page).first().click();
  await expectSequence(page, [{ ...major, broken: true }]);
  await page.keyboard.press("Enter");
  await expect(find.result(page)).toHaveCount(0);
  await expect(page.locator(".ch-meta")).toContainText(/together/i);
  await expect(answers(page).first()).toBeEnabled();
  const course = await openCourse(page);
  await expect(find.stepLine(page)).toHaveText(/together.*0\/12/i);
  await done(course);
});

async function expectFits(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Check the actual content, including wrapped names, without fixing a line count. */
async function expectReadable(page: Page) {
  await expectFits(page);
  for (const block of [feedback(page), symbol(page)]) {
    await expect(block).toBeVisible();
    const fits = await block.evaluate(
      (el) =>
        el.scrollWidth <= el.clientWidth + 1 &&
        el.scrollHeight <= el.clientHeight + 1,
    );
    expect(fits).toBe(true);
  }
  const clear = await page.evaluate(() => {
    const rect = (selector: string) =>
      document.querySelector(selector)!.getBoundingClientRect();
    return (
      rect(".ch-feedback").bottom <= rect(".ch-symbol").top &&
      rect(".ch-symbol").right <= rect(".ch-pitch").left + 1 &&
      rect(".ch-board").bottom <= rect(".ch-option").top
    );
  });
  expect(clear).toBe(true);
}

test("keeps all five answers and the full-width control row in place on a short phone (#174)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 520 });
  await openChords(page);
  await chooseSevenths(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  const before = await positions(page);
  await expect(main(page)).toBeInViewport({ ratio: 1 });
  await start(page);
  expect(await positions(page)).toEqual(before);
  await expect(main(page)).toBeInViewport({ ratio: 1 });
  await grade(page, 1, false);
  await expect(compare(page)).toBeVisible();
  await expect(main(page)).toBeInViewport({ ratio: 1 });
  expect(await positions(page)).toEqual(before);
  const width = await page
    .getByRole("group", { name: "Answers" })
    .evaluate((el) => el.getBoundingClientRect().width);
  expect(before.controls[2]).toBeCloseTo(Math.round(width), 0);
});

test("desktop settings keep Apply in view and return to Start quiz (#174)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openChords(page);
  await expect(main(page)).toBeInViewport({ ratio: 1 });
  const panel = await openSettings(page);
  await panel.getByRole("radio", { name: "Sevenths" }).check();
  await expect(
    panel.getByRole("button", { name: "Apply changes" }),
  ).toBeInViewport({ ratio: 1 });
  await applySettings(page);
  await expect(main(page)).toHaveAccessibleName(/start quiz/i);
  await expect(main(page)).toBeInViewport({ ratio: 1 });
});

test("five choices and a long wrong answer fit without moving the answers at 360px (#174)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  // A half-diminished seventh, mistaken for a diminished seventh.
  await openChords(page, inverted, 0.79);
  await expectChoices(page, sevenths);
  await expectFits(page);
  await start(page);
  await expectFits(page);
  const before = await positions(page);
  await grade(page, 4, false);
  await expect(symbol(page)).toContainText(/half-diminished 7th/i);
  await expect(find.wrongResult(page)).toContainText(/diminished 7th/i);
  await expectReadable(page);
  expect(await positions(page)).toEqual(before);
});

async function largeText(page: Page, pixels: number) {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.addInitScript((size) => {
    document.addEventListener("DOMContentLoaded", () => {
      document.documentElement.style.fontSize = size + "px";
    });
  }, pixels);
}

// Exercise the visible verdict and chord strip, not just the live region.
for (const [group, expected, wrong] of [
  ["sevenths", "half-diminished 7th", 4],
  ["more7", "diminished-major 7th", 1],
] as const) {
  test(`chords keeps room for ${expected} at 360px with 20px text (#62)`, async ({
    page,
  }) => {
    await largeText(page, 20);
    await openChords(page, { group, sound: "together" }, 0.79);
    await start(page);
    const before = await positions(page);
    await grade(page, wrong, false);
    await expect(feedback(page).getByRole("heading")).toContainText(expected);
    await expect(symbol(page)).toContainText(expected);
    await expectReadable(page);
    expect(await positions(page)).toEqual(before);
  });
}

test("Compare keeps the keyboard still through long names at 150% text (#23)", async ({
  page,
}) => {
  await largeText(page, 24);
  await openChords(page, inverted);
  await start(page);
  await grade(page, 3, false);
  const keyboard = find.keyboard(page);
  await expect(keyboard).toBeInViewport({ ratio: 1 });
  const top = await keyboard.evaluate((el) => el.getBoundingClientRect().top);
  await watch(page);
  await compare(page).click();
  await expect(symbol(page)).toContainText(/half-diminished 7th/i);
  await expect(keyboard).toBeInViewport({ ratio: 1 });
  await expectReadable(page);
  const half = {
    option: 3,
    quality: /half-diminished 7th/i,
    notes: ["C4", "D4", "F4", "A♭4"],
  };
  await expectSequence(page, [
    half,
    majorSeventh,
    { ...half, broken: true },
    { ...majorSeventh, broken: true },
  ]);
  await expectReadable(page);
  for (const frame of await frames(page)) expect(frame.top).toBe(top);
});

test("at 360px with larger text, each guide label fits its own key without overlap", async ({
  page,
}) => {
  await largeText(page, 20);
  await openChords(page, { group: "sevenths", inversions: [0, 1, 2, 3] }, 0.79);
  await start(page);
  await grade(page, 0, false);
  await expect(pitches(page)).toHaveCount(4);
  await expectFits(page);
  const keys = await find.keyboard(page).evaluate((keyboard) => {
    // The label layer is in pitch order. Keys are drawn whites first.
    const buttons = [
      ...keyboard.querySelectorAll("[data-midi][aria-description]"),
    ].sort(
      (a, b) =>
        Number(a.getAttribute("data-midi")) -
        Number(b.getAttribute("data-midi")),
    );
    return [...keyboard.querySelectorAll(".key-guide")].map((guide, i) => ({
      key: buttons[i]?.querySelector("rect")?.getBoundingClientRect(),
      labels: [...guide.querySelectorAll("text:not(.outcome)")].map((text) =>
        text.getBoundingClientRect(),
      ),
    }));
  });
  expect(keys.length).toBeGreaterThanOrEqual(4);
  for (const { key, labels } of keys) {
    expect(labels).toHaveLength(2);
    for (const name of labels) {
      expect(name.left).toBeGreaterThanOrEqual(key?.left ?? NaN);
      expect(name.right).toBeLessThanOrEqual(key?.right ?? NaN);
    }
  }
  const labels = keys.flatMap((key) => key.labels);
  for (const [i, a] of labels.entries()) {
    for (const b of labels.slice(i + 1)) {
      const apart =
        a.right <= b.left ||
        b.right <= a.left ||
        a.bottom <= b.top ||
        b.bottom <= a.top;
      expect(apart).toBe(true);
    }
  }
});

test("reverting the chord group keeps feedback when changing Sound", async ({
  page,
}) => {
  await openChords(page, { sound: "broken" });
  await start(page);
  await grade(page, 1, false);
  const panel = await openSettings(page);
  await panel.getByRole("radio", { name: "Sevenths" }).check();
  await panel.getByRole("radio", { name: "Triads" }).check();
  await panel.getByRole("radio", { name: /^Together/ }).check();
  await applySettings(page);
  await expect(find.wrongResult(page)).toBeVisible();
  await main(page).click();
  await expect(page.locator(".ch-meta")).toContainText(/together/i);
});
