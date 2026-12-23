import { expect, test, type Page } from "@playwright/test";
import * as find from "./find";

/**
 * The chord-progressions exercise (#164). Each test gives the page the
 * same "random" numbers on every load, from a fixed seed.
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    let seed = 164;
    Math.random = () => {
      seed = (seed * 1664525 + 1013904223) % 2 ** 32;
      return seed / 2 ** 32;
    };
  });
});

const answers = (page: Page) =>
  page.getByRole("group", { name: "Answers" }).getByRole("button");

/**
 * The slots of your answer, one list item each. Which chord is sounding is
 * shown only by its outline, and right and wrong by their marks, so those
 * are found by their classes.
 */
const slots = (page: Page) =>
  page.getByRole("list", { name: "Your answer" }).getByRole("listitem");

async function openSettings(page: Page) {
  const settings = find.settingsPanel(page);
  if ((await settings.getAttribute("open")) === null) {
    await find.settingsSummary(page).click();
  }
}

/** Plays the question and waits until the answers are in. */
async function playQuestion(page: Page) {
  await page.getByRole("button", { name: /^(Play|Replay)$/ }).click();
  await expect(answers(page).first()).toBeEnabled();
}

test("the start page links to Chord progressions", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Chord progressions/ }).click();
  await expect(
    page.getByRole("heading", { name: "Chord progressions" }),
  ).toBeVisible();
  await expect(page).toHaveTitle("Chord progressions · Great Ear");
});

test("a first visit opens the course, introducing I, IV and V", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/#/progressions");
  await expect(find.settingsPanel(page)).not.toHaveAttribute("open");
  await expect(find.levelLine(page)).toHaveText("Level 1 of 3 · Major");
  const step = find.stepLine(page);
  await expect(step).toHaveText("Step 1 of 5 · 3 chords · 0/24 points");
  await expect(answers(page)).toHaveText(["I", "IV", "V"]);
  await expect(slots(page)).toHaveText(["I", "", ""]);
  await expect(answers(page).first()).toBeDisabled();
  await expect(page.getByText(/^New: I, IV and V/)).toBeVisible();
  // The first Play introduces the chords, naming each; the answers wait.
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(find.nowPlaying(page)).toHaveText("I");
  await expect(answers(page).first()).toBeDisabled();
  await expect(find.nowPlaying(page)).toHaveText("IV");
  await expect(find.nowPlaying(page)).toHaveText("", {
    timeout: 15000,
  });
  // Then the question.
  await playQuestion(page);
  expect(errors).toEqual([]);
});

test("retries the introduction after a failed first piano load (#70)", async ({
  page,
}) => {
  await page.route("**/*.mp3", (route) => route.abort());
  await page.goto("/progressions");
  const play = page.getByRole("button", { name: "Play", exact: true });
  await play.click();
  await expect(page.getByRole("alert")).toContainText("Couldn't load");
  await expect(answers(page).first()).toBeDisabled();

  await page.unroute("**/*.mp3");
  await play.click();
  await expect(find.nowPlaying(page)).toHaveText("I");
  await expect(answers(page).first()).toBeDisabled();
  await expect(find.nowPlaying(page)).toHaveText("", { timeout: 15000 });
  await expect(answers(page).first()).toBeDisabled();
  await playQuestion(page);
});

test("retries a new step's introduction if playback fails on Next (#70)", async ({
  page,
}) => {
  // One right answer away from step 2, on the last drill of step 1.
  await page.addInitScript(() => {
    localStorage.setItem(
      "great-ear:progressions",
      JSON.stringify({
        version: 2,
        progressive: true,
        settings: { chords: { major: ["I", "IV", "V"] }, length: 4 },
        progress: {
          major: {
            step: 1,
            drill: 2,
            points: 21,
            newest: { I: 5, IV: 5, V: 5 },
          },
        },
      }),
    );
  });
  await page.goto("/progressions");
  await playQuestion(page);
  // The seeded question is I – V – V – I.
  for (const key of ["3", "3", "1"]) await page.keyboard.press(key);
  await expect(find.result(page)).toContainText("Correct:");

  // The samples are already loaded. Fail once when the first note starts.
  await page.evaluate(() => {
    const source = AudioBufferSourceNode.prototype;
    const start = source.start;
    source.start = () => {
      source.start = start;
      throw new Error("Playback failed");
    };
  });
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("alert")).toContainText("Couldn't load");
  await expect(answers(page).first()).toBeDisabled();

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(find.nowPlaying(page)).toHaveText("ii", { timeout: 10000 });
  await expect(answers(page).first()).toBeDisabled();
  await playQuestion(page);
});

test("fills the slots in turn, takes one back, and marks each chord", async ({
  page,
}) => {
  await page.goto("/#/progressions");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  // The line is also empty while the piano loads.
  await expect(find.nowPlaying(page)).toHaveText("I");
  await expect(find.nowPlaying(page)).toHaveText("", {
    timeout: 15000,
  });
  await playQuestion(page);

  // Keys enter chords in the buttons' order; Backspace takes one back.
  await page.keyboard.press("2");
  await expect(slots(page)).toHaveText(["I", "IV⌫", ""]);
  await page.keyboard.press("Backspace");
  await expect(slots(page)).toHaveText(["I", "", ""]);

  await answers(page).nth(2).click();
  await expect(slots(page)).toHaveText(["I", "V⌫", ""]);
  // #168: the chord named last has a ⌫, which removes it.
  await expect(page.getByRole("button", { name: /^Remove chord/ })).toHaveCount(
    1,
  );
  await page.getByRole("button", { name: /^Remove chord 2, V/ }).click();
  await expect(slots(page)).toHaveText(["I", "", ""]);
  await answers(page).first().click();
  await expect(slots(page)).toHaveText(["I", "I⌫", ""]);
  await expect(find.result(page)).toHaveCount(0);
  // Naming the last chord answers.
  await answers(page).nth(1).click();

  // Each chord is marked, and the result names the progression.
  const result = find.result(page);
  await expect(result).toHaveText(
    /^(Correct: |Not quite: you named I – [^;]+; it was )I – [^(]+ in [A-G](♯|♭)? major \([A-G]/u,
  );
  await expect(slots(page).locator(".mark")).toHaveCount(2);
  await expect(page.getByTestId("totals")).toContainText("2 chords named");

  // A chord can be heard again on its own (#168).
  await page.getByRole("button", { name: /^Chord 2: / }).click();
  await expect(slots(page).nth(1).locator(".sounding")).toHaveCount(1);
  await expect(slots(page).nth(2).locator(".sounding")).toHaveCount(0);
});

test("plays your answer and the progression apart (#168)", async ({ page }) => {
  await page.goto("/#/progressions");
  await openSettings(page);
  // Free practice starts from the course's chords: I, IV and V.
  await page.getByRole("radio", { name: "Free" }).check();
  await expect(answers(page)).toHaveText(["I", "IV", "V"]);
  await playQuestion(page);
  // Naming every chord I can't all be right: I is never struck three times.
  for (let i = 0; i < 2; i++) await page.keyboard.press("1");
  await expect(find.wrongResult(page)).toBeVisible();
  await expect(slots(page).locator(".mark").first()).toBeVisible();
  // "Your answer" plays only what you named, and says so throughout.
  await page.getByRole("button", { name: "Your answer", exact: true }).click();
  await expect(find.nowPlaying(page)).toHaveText("Your answer");
  await expect(find.nowPlaying(page)).toHaveText("", {
    timeout: 10000,
  });
  // Replay plays the progression, named as such.
  await page.getByRole("button", { name: "Replay", exact: true }).click();
  await expect(find.nowPlaying(page)).toHaveText("The progression");
  // C is the key for Your answer.
  await page.keyboard.press("c");
  await expect(find.nowPlaying(page)).toHaveText("Your answer");
  // Under your answer, the progression, each chord playable on its own.
  const progression = page
    .getByRole("list", { name: "The progression" })
    .getByRole("button");
  await expect(progression).toHaveCount(3);
  await expect(progression.first()).toHaveText("I");
  // Right and wrong, and the chord sounding, show only by their look, so
  // they're found by their classes.
  await expect(progression.locator(":scope.right")).not.toHaveCount(0);
  await progression.nth(2).click();
  await expect(progression.nth(2)).toHaveClass(/sounding/);
  await expect(slots(page).nth(2).locator(".sounding")).toHaveCount(0);
});

test("greys out what can't make a progression, and saves settings", async ({
  page,
}) => {
  await page.goto("/#/progressions");
  await openSettings(page);
  await page.getByRole("radio", { name: "Free" }).check();
  const chip = (name: string) =>
    page
      .getByRole("group", { name: "Practise" })
      .getByRole("checkbox", { name: new RegExp(`^${name},`) });
  await expect(chip("I")).toBeDisabled();
  // Down to I, V and vi: 5 chords can't be chosen, and neither V nor vi
  // can go, as two chords alone can't make a question (#167's review).
  await chip("vi").check();
  await chip("IV").uncheck();
  await expect(answers(page)).toHaveText(["I", "V", "vi"]);
  await expect(page.getByRole("radio", { name: "4 chords" })).toBeEnabled();
  await expect(page.getByRole("radio", { name: "5 chords" })).toBeDisabled();
  await expect(chip("V")).toBeDisabled();
  await expect(chip("vi")).toBeDisabled();
  await expect(page.getByText(/^Greyed out/)).toBeVisible();
  await page.reload();
  await expect(answers(page)).toHaveText(["I", "V", "vi"]);
  await expect(find.settingsSummary(page)).toContainText("3 chords");
});

test("fits a 360 px screen with six chords and seven answers", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/#/progressions");
  await openSettings(page);
  await page.getByRole("radio", { name: "Free" }).check();
  for (const name of ["ii", "iii", "vi", "vii°"]) {
    await page
      .getByRole("group", { name: "Practise" })
      .getByRole("checkbox", { name: new RegExp(`^${name},`) })
      .check();
  }
  await page.getByRole("radio", { name: "6 chords" }).check();
  await expect(answers(page)).toHaveCount(7);
  await expect(slots(page)).toHaveCount(6);
  await playQuestion(page);
  for (let i = 0; i < 4; i++) await page.keyboard.press("2");
  // Only the chord named last has the ⌫ (#168).
  await expect(page.getByRole("button", { name: /^Remove chord/ })).toHaveCount(
    1,
  );
  await expect(
    slots(page)
      .nth(4)
      .getByRole("button", { name: /^Remove chord/ }),
  ).toHaveCount(1);
  await page.keyboard.press("2");
  await expect(find.result(page)).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

// Measure just the numeral. The button also contains a play icon and,
// in the first row, a mark. All three have to fit in the same slot.
function slotProblems(buttons: Element[]) {
  const overlaps = (a: DOMRect, b: DOMRect) =>
    a.left < b.right &&
    a.right > b.left &&
    a.top < b.bottom &&
    a.bottom > b.top;

  const problems: string[] = [];
  for (const button of buttons) {
    const text = [...button.childNodes].find(
      (node) => node.nodeType === Node.TEXT_NODE,
    )!;
    const range = document.createRange();
    range.selectNodeContents(text);
    const word = range.getBoundingClientRect();
    const box = button.getBoundingClientRect();
    const icon = button.querySelector(".play-icon")!.getBoundingClientRect();
    const mark = button.querySelector(".mark")?.getBoundingClientRect();

    // The slot has the same border on all sides.
    const border = button.clientLeft;
    if (
      word.left < box.left + border ||
      word.right > box.right - border ||
      word.top < box.top + border ||
      word.bottom > box.bottom - border
    ) {
      problems.push(`${text.textContent} crosses the border`);
    }
    if (overlaps(word, icon) || (mark && overlaps(word, mark))) {
      problems.push(`${text.textContent} overlaps an icon`);
    }
    if (mark && overlaps(icon, mark)) {
      problems.push(`${text.textContent} mark overlaps play icon`);
    }
  }
  return problems;
}

test.describe("six-chord minor progressions on a phone (#78)", () => {
  test.use({ isMobile: true, hasTouch: true });

  for (const [width, standard] of [
    [320, 32],
    [360, 32],
    [390, 32],
    [320, 24],
    [360, 24],
    [320, 20],
  ] as const) {
    test(`both rows fit at ${width}px with ${standard}px text`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 760 });
      await page.goto("/progressions");
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Page.setFontSizes", { fontSizes: { standard } });
      await expect(page.locator("html")).toHaveCSS(
        "font-size",
        standard + "px",
      );

      await openSettings(page);
      for (const name of ["Free", "Minor", "6 chords"]) {
        await page.getByRole("radio", { name, exact: true }).check();
      }
      await find.settingsSummary(page).click();
      await playQuestion(page);

      // Five flat sevenths can't all be right. The seeded question also
      // puts the widest numeral in the second row.
      const mine = page.getByRole("list", { name: "Your answer" });
      const asked = page.getByRole("list", { name: "The progression" });
      const positions = () =>
        slots(page).evaluateAll((items) =>
          items.map((item) => {
            const { x, y, width, height } = item.getBoundingClientRect();
            return [x, y + scrollY, width, height];
          }),
        );
      const before = await positions();
      expect(before).toHaveLength(6);
      for (let i = 0; i < 5; i++) await page.keyboard.press("7");
      await expect(find.wrongResult(page)).toBeVisible();
      await expect(mine.locator(".mark")).toHaveCount(5);
      for (const row of [mine, asked]) {
        await expect(row).toContainText("♭VII");
        await expect(row.locator(".play-icon")).toHaveCount(6);
        const buttons = row.getByRole("button");
        expect.soft(await buttons.evaluateAll(slotProblems)).toEqual([]);
      }
      expect(await positions()).toEqual(before);
    });
  }
});

test("practises minor keys, with their own chords and stats", async ({
  page,
}) => {
  await page.goto("/#/progressions");
  await openSettings(page);
  await page.getByRole("radio", { name: "Free" }).check();
  await page.getByRole("radio", { name: "Minor" }).check();
  await expect(answers(page)).toHaveText([
    "i",
    "♭III",
    "iv",
    "v",
    "V",
    "♭VI",
    "♭VII",
  ]);
  // v and V sound alike to a screen reader by their letters alone.
  await expect(answers(page).nth(3)).toHaveAccessibleName("v, minor five");
  await expect(answers(page).nth(4)).toHaveAccessibleName("V, major five");
  await expect(slots(page).first()).toHaveText("i");
  await playQuestion(page);
  for (let i = 0; i < 2; i++) await page.keyboard.press("4");
  await expect(find.result(page)).toHaveText(
    /^(Correct|Not quite).* in [A-G](♯|♭)? minor \([A-G](♯|♭)?m, /u,
  );
  await expect(page.getByTestId("totals")).toContainText(
    "2 chords named in minor keys",
  );
  // Major keeps its own chords and stats.
  await page.getByRole("radio", { name: "Major" }).check();
  await expect(answers(page)).toHaveText(["I", "IV", "V"]);
  await expect(page.getByTestId("totals")).toContainText(
    "0 chords named in major keys",
  );
});

test("says a wrong chord takes 2 points off, not 3 (#170)", async ({
  page,
}) => {
  await page.goto("/#/progressions");
  await openSettings(page);
  await expect(
    page.getByText(/1 for each chord named right, minus 2 for each wrong one/),
  ).toBeVisible();
});

test("the given home chord can be heard before answering", async ({ page }) => {
  await page.goto("/#/progressions");
  await page.getByRole("button", { name: /^Chord 1: I, major one/ }).click();
  await expect(slots(page).first().locator(".sounding")).toHaveCount(1);
  // That isn't the question: the answers still wait for Play.
  await expect(answers(page).first()).toBeDisabled();
});

test("steps past Major's end into the Minor level", async ({ page }) => {
  await page.goto("/#/progressions");
  const up = page.getByRole("button", { name: "Step up" });
  for (let i = 0; i < 17; i++) await up.click();
  await expect(find.levelLine(page)).toHaveText("Level 2 of 3 · Minor");
  await expect(page.getByText("Level 2 of 3: Minor")).toBeVisible();
  await expect(answers(page)).toHaveText(["i", "♭VI", "♭VII"]);
  await page.reload();
  await expect(find.levelLine(page)).toHaveText("Level 2 of 3 · Minor");
});

test("keeps progress and stats from a save made before minor keys", async ({
  page,
}) => {
  // A version-1 save exactly as #165 wrote it: major only.
  const tally = Object.fromEntries(
    ["I", "ii", "iii", "IV", "V", "vi", "vii"].map((n) => [
      n,
      n === "IV"
        ? { answered: 7, correct: 5 }
        : n === "vi"
          ? { answered: 3, correct: 1 }
          : { answered: 0, correct: 0 },
    ]),
  );
  const save = JSON.stringify({
    version: 1,
    settings: { chosen: ["I", "IV", "V", "vi"], length: 4, keyRotation: 5 },
    tally,
    progressive: true,
    progress: { step: 3, drill: 1, points: 9, newest: { vi: 2 } },
    history: { major: { vi: ["vi", "ii"] } },
  });
  await page.goto("/#/progressions");
  await page.evaluate((data) => {
    localStorage.clear();
    localStorage.setItem("great-ear:progressions", data);
  }, save);
  await page.reload();
  // The course carries on at Major step 3, its second drill.
  await expect(find.levelLine(page)).toHaveText("Level 1 of 3 · Major");
  await expect(find.stepLine(page)).toHaveText(
    "Step 3 of 5 · new key · 9/24 points · vi: 2 of 5",
  );
  await expect(page.getByTestId("totals")).toContainText(
    "10 chords named in major keys, 6 right",
  );
  // Saved again as version 3.
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("great-ear:progressions") ?? "{}"),
  );
  expect(saved.version).toBe(3);
  expect(saved.progress.major.points).toBe(9);
});

test("shows the numerals as tiles, with the buttons in a bar at the bottom, on a phone (#174)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto("/#/progressions");
  const bar = find.actionBar(page);
  const slot = find.resultSlot(page);
  /** Where the bar's bottom edge is on the screen, the page at its top. */
  const barBottom = () =>
    page.evaluate(() => {
      window.scrollTo(0, 0);
      return Math.round(
        document.querySelector(".action-bar")?.getBoundingClientRect().bottom ??
          NaN,
      );
    });

  // Before an answer: what to do, and only Play in the bar, which is at
  // the bottom of the screen though the page goes on under it.
  await expect(slot.getByText(/^Listen to the progression/)).toHaveText(
    "Listen to the progression and name each chord after the first, I.",
  );
  await expect(bar.getByRole("button")).toHaveText(["Play"]);
  expect(
    await page.evaluate(() => document.documentElement.scrollHeight),
  ).toBeGreaterThan(700);
  expect(await barBottom()).toBe(700);

  // The three numerals of a first visit are tiles in one row.
  await expect(answers(page)).toHaveText(["I", "IV", "V"]);
  const tops = await answers(page).evaluateAll((tiles) =>
    tiles.map((tile) => Math.round(tile.getBoundingClientRect().top)),
  );
  expect(new Set(tops).size).toBe(1);

  // Free practice, which has no introduction to play first.
  await openSettings(page);
  await page.getByRole("radio", { name: "Free" }).check();
  await find.settingsSummary(page).click();
  await playQuestion(page);

  // An answer: the result takes the instruction's place, and Next joins
  // the bar.
  await answers(page).first().click();
  await answers(page).first().click();
  await expect(find.result(slot)).toBeVisible();
  await expect(slot.getByText(/^Listen to the progression/)).toHaveCount(0);
  await expect(bar.getByRole("button", { name: "Next" })).toBeVisible();
  expect(await barBottom()).toBe(700);
});

test("keeps Play on screen on a computer with the settings open (#174)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/#/progressions");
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

test("shows which chords can be played", async ({ page }) => {
  await page.goto("/#/progressions");
  await openSettings(page);
  await page.getByRole("radio", { name: "Free" }).check();
  await playQuestion(page);
  // The icons are only drawn, hidden from screen readers, so they're found
  // by their class. Before an answer, only the first chord can be heard.
  const icon = page.locator(".play-icon");
  await expect(slots(page).locator(icon)).toHaveCount(1);
  await expect(answers(page).locator(icon)).toHaveCount(0);

  // Naming every chord I can't all be right.
  for (let i = 0; i < 2; i++) await page.keyboard.press("1");
  await expect(find.wrongResult(page)).toBeVisible();
  await expect(slots(page).locator(icon)).toHaveCount(3);
  await expect(
    page.getByRole("list", { name: "The progression" }).locator(icon),
  ).toHaveCount(3);
  await expect(answers(page).locator(icon)).toHaveCount(3);

  // One tapped is outlined while it sounds, and only a screen reader is
  // told its name: the line for it shows nothing.
  await answers(page).nth(1).click();
  await expect(answers(page).nth(1)).toHaveClass(/sounding/);
  await expect(answers(page).nth(0)).not.toHaveClass(/sounding/);
  await expect(find.nowPlaying(page)).toHaveText("IV");
  await expect(find.nowPlaying(page).locator("span")).toHaveClass(
    "visually-hidden",
  );
  await expect(answers(page).nth(1)).not.toHaveClass(/sounding/);
});

// Take the last legal option at each slot for a repeatable question.
async function openCourse(page: Page, save: object) {
  await page.goto("/");
  await page.evaluate((data) => {
    localStorage.setItem("great-ear:progressions", JSON.stringify(data));
    Math.random = () => 0.99;
  }, save);
  await page.getByRole("link", { name: /Chord progressions/ }).click();
}

test("finishes Minor and introduces Borrowed chords against I on Next", async ({
  page,
}) => {
  await openCourse(page, {
    version: 2,
    progressive: true,
    settings: { mode: "minor", length: 5 },
    progress: {
      minor: { step: 5, drill: 3, points: 20, newest: { v: 5, V: 5 } },
    },
  });
  await playQuestion(page);
  for (const key of ["7", "7", "6", "7"]) await page.keyboard.press(key);
  await expect(find.result(page)).toContainText("Minor complete");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(find.levelLine(page)).toHaveText(
    "Level 3 of 3 · Borrowed chords in major",
  );
  await expect(slots(page)).toHaveText(["I", "", ""]);
  await expect(answers(page)).toHaveText(["I", "IV", "V", "♭VII"]);
  await expect(find.nowPlaying(page)).toHaveText("V, major five");
  await expect(find.nowPlaying(page)).toHaveText("♭VII, major flat seven", {
    timeout: 8000,
  });
  await expect(answers(page).first()).toBeDisabled();
  await playQuestion(page);
  await page.keyboard.press("4");
  await page.keyboard.press("Numpad4");
  await expect(find.result(page)).toContainText("Correct: I – ♭VII – ♭VII");
  await expect(find.result(page)).toContainText("major (");
  await page.reload();
  await expect(find.stepLine(page)).toContainText("2/24 points · ♭VII: 2 of 5");
});

test("announces returning vi and new ♭VI, resumes from Free after reload", async ({
  page,
}) => {
  await openCourse(page, {
    version: 3,
    level: "borrowed",
    progressive: true,
    settings: {
      mode: "minor",
      chords: { minor: ["i", "VI", "VII"] },
      length: 4,
    },
    progress: {
      borrowed: { step: 2, drill: 2, points: 21, newest: { IV: 5, iv: 5 } },
    },
  });
  await playQuestion(page);
  for (const key of ["5", "5", "4"]) await page.keyboard.press(key);
  await expect(find.result(page)).toContainText("vi returns");
  await expect(find.result(page)).toContainText("New: ♭VI");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText(/vi returns\. New: ♭VI/)).toBeVisible();
  await page.reload();
  await openSettings(page);
  await page.getByRole("radio", { name: "Free" }).check();
  await expect(answers(page)).toHaveText(["i", "♭VI", "♭VII"]);
  await page.reload();
  await page.getByRole("button", { name: "Resume course" }).click();
  await expect(find.stepLine(page)).toContainText("Step 3 of 3 · 3 chords");
  await expect(answers(page)).toHaveText([
    "I",
    "IV",
    "iv",
    "V",
    "vi",
    "♭VI",
    "♭VII",
  ]);
});

test("resumes a completed Minor save after reloading in Free", async ({
  page,
}) => {
  await openCourse(page, {
    version: 2,
    progressive: true,
    settings: { mode: "minor", length: 5 },
    progress: { minor: { step: 6, drill: 0 } },
  });
  await expect(find.stepLine(page)).toHaveText("Minor complete");
  await openSettings(page);
  await page.getByRole("radio", { name: "Free" }).check();
  await page.reload();
  await page.getByRole("radio", { name: "Progressive" }).check();
  await find.settingsSummary(page).click();
  await playQuestion(page);
  for (let i = 0; i < 4; i++) await page.keyboard.press("Digit1");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(find.levelLine(page)).toHaveText(
    "Level 3 of 3 · Borrowed chords in major",
  );
  await expect(answers(page)).toHaveText(["I", "IV", "V", "♭VII"]);
});

test.describe("Borrowed chords on a narrow phone", () => {
  test.use({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 320, height: 760 },
  });
  for (const width of [320, 360, 375]) {
    test(`Borrowed feedback actions fit at ${width}px with 32px text`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 680 });
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32 } });
      await openCourse(page, {
        version: 3,
        level: "borrowed",
        progressive: true,
        progress: { borrowed: { step: 3, drill: 3 } },
      });
      await expect(page.locator("html")).toHaveCSS("font-size", "32px");
      await playQuestion(page);
      for (let i = 0; i < 4; i++) await page.keyboard.press("Digit7");
      await expect(find.wrongResult(page)).toBeVisible();
      const actions = page.getByRole("button", {
        name: /^(Replay|Compare|Next)$/,
      });
      await expect(actions).toHaveText(["Replay", "Compare", "Next"]);
      const bounds = await actions.evaluateAll((buttons) => ({
        client: document.documentElement.clientWidth,
        scroll: document.documentElement.scrollWidth,
        buttons: buttons.map((b) => {
          const { left, right } = b.getBoundingClientRect();
          return { label: b.textContent, left, right };
        }),
      }));
      expect(bounds.client).toBe(width);
      expect(bounds.scroll, JSON.stringify(bounds)).toBeLessThanOrEqual(
        bounds.client,
      );
      for (const button of bounds.buttons) {
        expect(button.left, button.label ?? "").toBeGreaterThanOrEqual(0);
        expect(button.right, button.label ?? "").toBeLessThanOrEqual(
          bounds.client,
        );
      }
    });
  }
  test("touch, shortcuts and Compare keep both flat chords distinct", async ({
    page,
  }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32 } });
    await openCourse(page, {
      version: 3,
      level: "borrowed",
      progressive: true,
      progress: {
        borrowed: { step: 3, drill: 3, points: 12, newest: { vi: 2, VI: 1 } },
      },
    });
    await expect(page.locator("html")).toHaveCSS("font-size", "32px");
    const tiles = answers(page);
    const labels = ["I", "IV", "iv", "V", "vi", "♭VI", "♭VII"];
    await expect(tiles).toHaveText(labels);
    await expect(tiles.nth(1)).toHaveAccessibleName("IV, major four");
    await expect(tiles.nth(2)).toHaveAccessibleName("iv, minor four");
    await expect(tiles.nth(4)).toHaveAccessibleName("vi, minor six");
    await expect(tiles.nth(5)).toHaveAccessibleName("♭VI, major flat six");
    await playQuestion(page);
    for (const [index, label] of labels.entries()) {
      for (const prefix of ["Digit", "Numpad"]) {
        await page.keyboard.press(prefix + (index + 1));
        await expect(slots(page).nth(1)).toHaveText(label + "⌫");
        await page.keyboard.press("Backspace");
      }
    }
    for (const i of [5, 6, 5, 6]) await tiles.nth(i).tap();
    await expect(find.wrongResult(page)).toContainText(
      "I – ♭VII – ♭VII – ♭VI – ♭VII",
    );
    const mine = page.getByRole("list", { name: "Your answer" });
    const asked = page.getByRole("list", { name: "The progression" });
    for (const row of [mine, asked]) {
      await expect(row.getByRole("button")).toHaveCount(5);
      expect(await row.getByRole("button").evaluateAll(slotProblems)).toEqual(
        [],
      );
    }
    expect(
      await tiles.evaluateAll((buttons) =>
        buttons
          .filter((button) => {
            const label = button.querySelector(".answer-label")!;
            const range = document.createRange();
            range.selectNodeContents(label.lastChild!);
            const word = range.getBoundingClientRect();
            const box = button.getBoundingClientRect();
            return (
              range.getClientRects().length !== 1 ||
              word.left < box.left ||
              word.right > box.right
            );
          })
          .map((b) => b.textContent),
      ),
    ).toEqual([]);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
    const saved = () =>
      page.evaluate(() => localStorage.getItem("great-ear:progressions"));
    await expect(page.getByTestId("totals")).toContainText("4 chords named");
    const before = await saved();
    const compare = page.getByRole("button", { name: "Compare" });
    await expect(compare).toHaveAttribute("aria-keyshortcuts", "C");
    for (const start of [() => compare.tap(), () => page.keyboard.press("c")]) {
      await start();
      await expect(find.nowPlaying(page)).toHaveText("Your answer");
      await expect(mine.locator(".sounding")).toHaveCount(1);
      await expect(find.nowPlaying(page)).toHaveText("The progression", {
        timeout: 8000,
      });
      await expect(asked.locator(".sounding")).toHaveCount(1);
    }
    await page.getByRole("button", { name: "Replay" }).tap();
    await expect(find.nowPlaying(page)).toHaveText("The progression");
    await expect(find.nowPlaying(page)).toHaveText("", { timeout: 8000 });
    expect(await saved()).toEqual(before);
  });
});
