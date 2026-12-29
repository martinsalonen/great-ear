import type { Locator, Page } from "@playwright/test";
import { expect, playFor, test } from "./clock";
import * as find from "./find";
import {
  applySettings,
  chooseFree,
  closePanel,
  expectTotals,
  openCourse,
  openSettings,
  settingsPanel,
} from "./interval-panels";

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

const action = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

// Cards also show the chord name and may carry a mark or a remove button.
async function expectNumerals(cards: Locator, expected: string[]) {
  await expect
    .poll(() =>
      cards.evaluateAll((items) =>
        items.map((item) => item.getAttribute("data-numeral")),
      ),
    )
    .toEqual(expected);
}

async function playQuestion(page: Page) {
  await action(page, "Play progression").click();
  // The hand is already enabled for audition. Replay signals question playback.
  await expect(action(page, "Replay")).toBeVisible();
  await expect(answers(page).first()).toBeEnabled();
}

test("holding Enter on a card places only one chord", async ({ page }) => {
  await page.goto("/progressions");
  await chooseFree(page);
  await playQuestion(page);
  await answers(page).first().focus();
  await page.keyboard.press("Tab");
  await expect(answers(page).nth(1)).toBeFocused();
  await page.keyboard.down("Enter");
  await expectNumerals(slots(page), ["I", "IV", ""]);
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expectNumerals(slots(page), ["I", "IV", ""]);
  await page.keyboard.press("Enter");
  await expect(action(page, "Original")).toBeFocused();
});

test("after dismissing Settings the focused button keeps Enter and Space", async ({
  page,
}) => {
  await page.goto("/progressions");
  await chooseFree(page);
  await playQuestion(page);
  await page.keyboard.press("1");
  await page.keyboard.press("1");
  await expect(find.wrongResult(page)).toBeVisible();
  for (const key of ["Enter", "Space"]) {
    const panel = await openSettings(page);
    if (key === "Enter") await page.keyboard.press("Escape");
    else await applySettings(page);
    await expect(action(page, "Settings")).toBeFocused();
    await page.keyboard.press(key);
    await expect(panel).toBeVisible();
    await closePanel(page);
    await expect(find.wrongResult(page)).toBeVisible();
  }
});

test("reverting key changes keeps the unfinished progression", async ({
  page,
}) => {
  await page.goto("/progressions");
  await chooseFree(page);
  await playQuestion(page);
  await answers(page).nth(1).click();
  await expectNumerals(slots(page), ["I", "IV", ""]);
  const panel = await openSettings(page);
  const rotation = panel.getByRole("combobox", { name: "Key changes" });
  const initial = await rotation.inputValue();
  await rotation.selectOption(initial === "manual" ? "5" : "manual");
  await rotation.selectOption(initial);
  await applySettings(page);
  await expectNumerals(slots(page), ["I", "IV", ""]);
  await answers(page).first().click();
  await expect(find.result(page)).toBeVisible();
});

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
  await expect(settingsPanel(page)).toBeHidden();
  await openCourse(page);
  await expect(find.levelLine(page)).toHaveText("Level 1 of 3 · Major");
  const step = find.stepLine(page);
  await expect(step).toHaveText("Step 1 of 5 · 3 chords · 0/24 points");
  await closePanel(page);
  await expectNumerals(answers(page), ["I", "IV", "V"]);
  await expectNumerals(slots(page), ["I", "", ""]);
  await expect(page.getByText(/^New: I, IV and V/)).toBeVisible();
  // Auditioning by click or shortcut doesn't fill slots or skip the example.
  await answers(page).nth(1).click();
  await expect(answers(page).nth(1)).toHaveClass(/sounding/);
  await expect(find.nowPlaying(page)).toHaveText("IV");
  await page.keyboard.press("3");
  await expect(find.nowPlaying(page)).toHaveText("V");
  await expectNumerals(slots(page), ["I", "", ""]);
  await expect(find.result(page)).toHaveCount(0);
  await expectTotals(page, "0 chords named");

  await action(page, "Play example").click();
  await expect(find.nowPlaying(page)).toHaveText("I");
  await expect(find.nowPlaying(page)).toHaveText("IV");
  await expect(find.nowPlaying(page)).toHaveText("", { timeout: 15000 });
  await expectNumerals(slots(page), ["I", "", ""]);
  // Even after the example the hand still only plays a chord.
  await answers(page).nth(2).click();
  await expect(find.nowPlaying(page)).toHaveText("V");
  await expectNumerals(slots(page), ["I", "", ""]);
  await playQuestion(page);
  expect(errors).toEqual([]);
});

test("retries the introduction after a failed first piano load (#70)", async ({
  page,
}) => {
  await page.route("**/*.mp3", (route) => route.abort());
  await page.goto("/progressions");
  const play = action(page, "Play example");
  await play.click();
  await expect(page.getByRole("alert")).toContainText("Couldn't load");
  await expect(play).toBeEnabled();
  await expectNumerals(slots(page), ["I", "", ""]);

  await page.unroute("**/*.mp3");
  await play.click();
  await expect(find.nowPlaying(page)).toHaveText("I");
  await expect(find.nowPlaying(page)).toHaveText("", { timeout: 15000 });
  await expectNumerals(slots(page), ["I", "", ""]);
  await expect(action(page, "Replay")).toHaveCount(0);
  await playQuestion(page);
});

test("retries a new step's introduction if playback fails on Next (#70)", async ({
  page,
}) => {
  // One perfect question away from step 2, on the last drill of step 1.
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
  // The new drill has three slots. Review still has the four just graded.
  await expectNumerals(slots(page), ["I", "V", "V", "I"]);
  await action(page, "Hear cards").click();
  await expectNumerals(answers(page), ["I", "IV", "V"]);
  await page.keyboard.press("3");
  await expect(answers(page).last()).toHaveClass(/sounding/);

  // The samples are already loaded. Fail once when the first note starts.
  await page.evaluate(() => {
    const source = AudioBufferSourceNode.prototype;
    const start = source.start;
    source.start = () => {
      source.start = start;
      throw new Error("Playback failed");
    };
  });
  await action(page, "Next progression").click();
  await expect(page.getByRole("alert")).toContainText("Couldn't load");
  await expectNumerals(slots(page), ["I", "", ""]);
  await action(page, "Play example").click();
  await expect(find.nowPlaying(page)).toHaveText("ii", { timeout: 10000 });
  await answers(page).last().click();
  await expect(find.nowPlaying(page)).toHaveText("V");
  await action(page, "Hear example").click();
  await expect(find.nowPlaying(page)).toHaveText("I");
  await expect(find.nowPlaying(page)).toHaveText("", { timeout: 10000 });
  await expectNumerals(slots(page), ["I", "", ""]);
  await playQuestion(page);
});

test("fills the slots in turn, takes one back, and marks each chord", async ({
  page,
}) => {
  await page.goto("/#/progressions");
  await action(page, "Play example").click();
  // The line is also empty while the piano loads.
  await expect(find.nowPlaying(page)).toHaveText("I");
  await expect(find.nowPlaying(page)).toHaveText("", {
    timeout: 15000,
  });
  await playQuestion(page);

  // Keys enter chords in the buttons' order; Backspace takes one back.
  await page.keyboard.press("2");
  await expectNumerals(slots(page), ["I", "IV", ""]);
  await page.keyboard.press("Backspace");
  await expectNumerals(slots(page), ["I", "", ""]);

  await answers(page).nth(2).click();
  await expectNumerals(slots(page), ["I", "V", ""]);
  // A filled pick can also be removed directly.
  await expect(page.getByRole("button", { name: /^Remove chord/ })).toHaveCount(
    1,
  );
  await page.getByRole("button", { name: /^Remove chord 2, V/ }).click();
  await expectNumerals(slots(page), ["I", "", ""]);
  await answers(page).first().click();
  await expectNumerals(slots(page), ["I", "I", ""]);
  await expect(find.result(page)).toHaveCount(0);
  // Naming the last chord answers.
  await answers(page).nth(1).click();

  // Each chord is marked, and the result names the progression.
  const result = find.result(page);
  await expect(result).toHaveText(
    /^(Correct: |Not quite: you named I – [^;]+; it was )I – [^(]+ in [A-G](♯|♭)? major \([A-G]/u,
  );
  await expect(slots(page).locator(".mark")).toHaveCount(2);
  await expectNumerals(slots(page), ["I", "I", "IV"]);
  await expect(answers(page)).toHaveCount(0);
  await page.keyboard.press("Backspace");
  await expectNumerals(slots(page), ["I", "I", "IV"]);
  await expectTotals(page, "2 chords named");

  // A chord can be heard again on its own (#168).
  await page.getByRole("button", { name: /^Chord 2: / }).click();
  await expect(slots(page).nth(1).locator(".sounding")).toHaveCount(1);
  await expect(slots(page).nth(2).locator(".sounding")).toHaveCount(0);
});

test("plays your answer and the progression apart (#168)", async ({ page }) => {
  await page.goto("/#/progressions");
  // Free practice starts from the course's chords: I, IV and V.
  await chooseFree(page);
  await expectNumerals(answers(page), ["I", "IV", "V"]);
  await playQuestion(page);
  // Naming every chord I can't all be right: I is never struck three times.
  for (let i = 0; i < 2; i++) await page.keyboard.press("1");
  await expect(find.wrongResult(page)).toBeVisible();
  await expect(slots(page).locator(".mark").first()).toBeVisible();
  // "Your answer" plays only what you named, and says so throughout.
  await action(page, "Your answer").click();
  await expect(find.nowPlaying(page)).toHaveText("Your answer");
  await expect(find.nowPlaying(page)).toHaveText("", {
    timeout: 10000,
  });
  // Original plays the progression, named as such.
  await action(page, "Original").click();
  await expect(find.nowPlaying(page)).toHaveText("The progression");
  const asked = page.getByRole("list", { name: "The progression" });
  await expect(asked.locator(".sounding")).toHaveCount(1);
  // C is the key for Your answer.
  await page.keyboard.press("c");
  await expect(find.nowPlaying(page)).toHaveText("Your answer");
  await expect(slots(page).locator(".sounding")).toHaveCount(1);
  await expect(asked.locator(".sounding")).toHaveCount(0);
  // The progression also plays one chord at a time.
  const progression = asked.getByRole("button");
  await expect(progression).toHaveCount(3);
  await expect(asked.getByRole("listitem").first()).toHaveAttribute(
    "data-numeral",
    "I",
  );
  await expect(asked.locator(".right").first()).toBeVisible();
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
  await expect(page.getByRole("radio", { name: "4 chords" })).toBeEnabled();
  await expect(page.getByRole("radio", { name: "5 chords" })).toBeDisabled();
  await expect(chip("V")).toBeDisabled();
  await expect(chip("vi")).toBeDisabled();
  await expect(page.getByText(/^Greyed out/)).toBeVisible();
  await applySettings(page);
  await expectNumerals(answers(page), ["I", "V", "vi"]);
  await page.reload();
  await expectNumerals(answers(page), ["I", "V", "vi"]);
  const settings = await openSettings(page);
  const three = settings.getByRole("radio", { name: "3 chords" });
  await expect(three).toBeChecked();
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
  await applySettings(page);
  await expect(answers(page)).toHaveCount(7);
  await expect(slots(page)).toHaveCount(6);
  await playQuestion(page);
  for (let i = 0; i < 4; i++) await page.keyboard.press("2");
  await expect(page.getByRole("button", { name: /^Remove chord/ })).toHaveCount(
    4,
  );
  // Removing an earlier pick leaves a hole. Undo follows entry order.
  await page.getByRole("button", { name: /^Remove chord 3, ii/ }).click();
  await expectNumerals(slots(page), ["I", "ii", "", "ii", "ii", ""]);
  await page.keyboard.press("3");
  await expectNumerals(slots(page), ["I", "ii", "iii", "ii", "ii", ""]);
  await page.keyboard.press("Backspace");
  await expectNumerals(slots(page), ["I", "ii", "", "ii", "ii", ""]);
  await action(page, "Undo").click();
  await expectNumerals(slots(page), ["I", "ii", "", "ii", "", ""]);
  await page.keyboard.press("2");
  await page.keyboard.press("2");
  await expect(find.result(page)).toHaveCount(0);
  await page.keyboard.press("2");
  await expect(find.result(page)).toBeVisible();
  await expect(slots(page).locator(".mark")).toHaveCount(5);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

// Measure the artwork's text, even when it is nested inside the button.
// A card's tilt can extend its bounding box beyond the unrotated list item.
function cardProblems(cards: Element[]) {
  const overlaps = (a: DOMRect, b: DOMRect) =>
    a.left < b.right &&
    a.right > b.left &&
    a.top < b.bottom &&
    a.bottom > b.top;

  const problems: string[] = [];
  for (const card of cards) {
    const numeral = card
      .closest("[data-numeral]")
      ?.getAttribute("data-numeral");
    const box = card.getBoundingClientRect();
    const label = numeral || "unlabelled card";
    if (box.left < 0 || box.right > document.documentElement.clientWidth) {
      problems.push(`${label} outside viewport`);
    }
    const icon = card.querySelector(".play-icon")?.getBoundingClientRect();
    const mark = card.querySelector(".mark")?.getBoundingClientRect();
    if (icon && mark && overlaps(icon, mark)) {
      problems.push(`${label} mark overlaps play icon`);
    }
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let degree: DOMRect | undefined;
    let pitch: DOMRect | undefined;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const text = node.textContent?.trim();
      if (!text || node.parentElement?.closest(".visually-hidden, title")) {
        continue;
      }
      const isPitch = /^[A-G][♯♭]*[m°]?$/u.test(text);
      if (!isPitch && !node.parentElement?.closest(".progression-card-numeral"))
        continue;
      if (
        !isPitch &&
        (text !== numeral?.replace("♭", "") ||
          Boolean(card.querySelector(".progression-card-flat")) !==
            numeral?.startsWith("♭"))
      )
        problems.push(label + " has wrong numeral or accidental");
      range.selectNodeContents(node);
      const word = range.getBoundingClientRect();
      if (isPitch) pitch = word;
      else degree = word;
      if (
        range.getClientRects().length !== 1 ||
        !word.width ||
        !word.height ||
        word.left < box.left ||
        word.right > box.right ||
        word.top < box.top ||
        word.bottom > box.bottom
      ) {
        problems.push(`${text} does not fit its card`);
      }
      if ((icon && overlaps(word, icon)) || (mark && overlaps(word, mark))) {
        problems.push(`${text} overlaps an icon or mark`);
      }
    }
    if (!degree || !pitch) {
      problems.push(`${label} missing numeral or chord name`);
    } else if (overlaps(degree, pitch)) {
      problems.push(`${label} overlaps chord name`);
    }
  }
  return problems;
}

async function expectCardsToFit(container: Locator, count: number) {
  const cards = container.locator(".pg-card");
  await expect(cards).toHaveCount(count);
  await expect.poll(() => cards.evaluateAll(cardProblems)).toEqual([]);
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
      await applySettings(page);
      await expectCardsToFit(page.getByRole("group", { name: "Answers" }), 7);
      await playQuestion(page);

      // Five flat sevenths can't all be right. The seeded question also
      // puts the widest numeral in the actual progression.
      const mine = page.getByRole("list", { name: "Your answer" });
      const asked = page.getByRole("list", { name: "The progression" });
      // The top fan should stay put when the comparison row appears.
      const fan = page
        .getByRole("list", { name: /^(Your answer|The progression)$/ })
        .first();
      const positions = () =>
        fan.getByRole("listitem").evaluateAll((items) =>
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
        const flatSeven = row.locator('[data-numeral="♭VII"]').first();
        await expect(flatSeven).toBeVisible();
        await expect(row.getByRole("button")).toHaveCount(6);
        await expectCardsToFit(row, 6);
      }
      await expect.poll(positions).toEqual(before);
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
  await applySettings(page);
  await expectNumerals(answers(page), [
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
  await expectNumerals(slots(page), ["i", "", ""]);
  await playQuestion(page);
  for (let i = 0; i < 2; i++) await page.keyboard.press("4");
  await expect(find.result(page)).toHaveText(
    /^(Correct|Not quite).* in [A-G](♯|♭)? minor \([A-G](♯|♭)?m, /u,
  );
  await expectTotals(page, "2 chords named in minor keys");
  // Major keeps its own chords and stats.
  await openSettings(page);
  await page.getByRole("radio", { name: "Major" }).check();
  await applySettings(page);
  await expectNumerals(answers(page), ["I", "IV", "V"]);
  await expectTotals(page, "0 chords named in major keys");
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
  // Playing home doesn't unlock entry or consume the example.
  await expect(action(page, "Play example")).toBeVisible();
  await answers(page).nth(1).click();
  await expect(find.nowPlaying(page)).toHaveText("IV");
  await expectNumerals(slots(page), ["I", "", ""]);
});

test("steps past Major's end into the Minor level", async ({ page }) => {
  await page.goto("/#/progressions");
  await openCourse(page);
  const up = page.getByRole("button", { name: "Step up" });
  for (let i = 0; i < 17; i++) await up.click();
  await expect(find.levelLine(page)).toHaveText("Level 2 of 3 · Minor");
  await closePanel(page);
  await expect(page.getByText("Level 2 of 3: Minor")).toBeVisible();
  await expectNumerals(answers(page), ["i", "♭VI", "♭VII"]);
  await page.reload();
  await openCourse(page);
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
  await openCourse(page);
  await expect(find.levelLine(page)).toHaveText("Level 1 of 3 · Major");
  await expect(find.stepLine(page)).toHaveText(
    "Step 3 of 5 · new key · 9/24 points · vi: 2 of 5",
  );
  await closePanel(page);
  await expectTotals(page, "10 chords named in major keys, 6 right");
  // Saved again as version 3.
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("great-ear:progressions") ?? "{}"),
  );
  expect(saved.version).toBe(3);
  expect(saved.progress.major.points).toBe(9);
});

test("keeps the first hand in one row and actions at the bottom on a phone (#174)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto("/#/progressions");
  const bar = find.actionBar(page);
  const barBottom = () =>
    bar.evaluate((el) => {
      window.scrollTo(0, 0);
      return Math.round(el.getBoundingClientRect().bottom);
    });

  await expect(bar).toHaveCSS("position", "sticky");
  const example = bar.getByRole("button", {
    name: "Play example",
    exact: true,
  });
  await expect(example).toBeVisible();
  expect(await barBottom()).toBe(700);
  await expectNumerals(answers(page), ["I", "IV", "V"]);
  const tops = await answers(page).evaluateAll((cards) =>
    cards.map((card) => Math.round(card.getBoundingClientRect().top)),
  );
  expect(new Set(tops).size).toBe(1);

  await chooseFree(page);
  const prompt = page.getByText(/^Listen (to the progression|for )/);
  await expect(prompt).toBeVisible();
  await playQuestion(page);
  await answers(page).first().click();
  await answers(page).first().click();
  await expect(find.result(page)).toBeVisible();
  await expect(prompt).toHaveCount(0);
  await expect(
    bar.getByRole("button", { name: "Next progression" }),
  ).toBeVisible();
  expect(await barBottom()).toBe(700);
});

test("keeps Play on screen across a desktop settings visit (#174)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/#/progressions");
  const play = action(page, "Play example");
  await expect(play).toBeInViewport({ ratio: 1 });
  const panel = await openSettings(page);
  await panel.getByRole("radio", { name: "Free" }).check();
  await page.keyboard.press("a");
  await page.keyboard.press("2");
  await expect(panel).toBeVisible();
  await closePanel(page);
  await expect(action(page, "Settings")).toBeFocused();
  await expect(play).toBeInViewport({ ratio: 1 });
  await expectNumerals(slots(page), ["I", "", ""]);
  await expect(find.nowPlaying(page)).toHaveText("");
});

test("plays either row or the hand after grading without scoring again", async ({
  page,
}) => {
  await page.goto("/#/progressions");
  await chooseFree(page);
  await expect(action(page, "Play progression")).toBeVisible();
  await answers(page).nth(1).click();
  await expect(find.nowPlaying(page)).toHaveText("IV");
  await expectNumerals(slots(page), ["I", "", ""]);
  await playQuestion(page);
  // Only the given chord is playable in the fan before grading.
  await expect(slots(page).getByRole("button")).toHaveCount(1);
  await expect(slots(page).first().getByRole("button")).toHaveAccessibleName(
    /given\. Play/,
  );

  // Naming every chord I can't all be right.
  for (let i = 0; i < 2; i++) await page.keyboard.press("1");
  const result = find.wrongResult(page);
  await expect(result).toBeVisible();
  const verdict = await result.textContent();
  const mine = page.getByRole("list", { name: "Your answer" });
  const asked = page.getByRole("list", { name: "The progression" });
  for (const row of [mine, asked]) {
    await expect(row.getByRole("button", { name: /Play/ })).toHaveCount(3);
  }
  await expect(answers(page)).toHaveCount(0);
  await action(page, "Hear cards").click();
  await expect(mine).toBeHidden();
  await expectNumerals(answers(page), ["I", "IV", "V"]);
  await answers(page).nth(1).click();
  await expect(answers(page).nth(1)).toHaveClass(/sounding/);
  await expect(answers(page).nth(0)).not.toHaveClass(/sounding/);
  await expect(find.nowPlaying(page)).toHaveText("IV");
  await expect(
    find.nowPlaying(page).and(page.locator(".visually-hidden")),
  ).toHaveText("IV");
  await expect(answers(page).nth(1)).not.toHaveClass(/sounding/);
  await page.keyboard.press("Numpad3");
  await expect(answers(page).nth(2)).toHaveClass(/sounding/);
  await expect(find.nowPlaying(page)).toHaveText("V");
  await action(page, "Back to picks").click();
  await expect(answers(page)).toHaveCount(0);
  await expectNumerals(slots(page), ["I", "I", "I"]);
  await expect(mine.locator(".mark")).toHaveCount(2);
  await expect(asked.getByRole("button")).toHaveCount(3);
  expect(await result.textContent()).toBe(verdict);
  await page.keyboard.press("Space");
  await expect(result).toHaveCount(0);
  await expectNumerals(slots(page), ["I", "", ""]);
  await expectNumerals(answers(page), ["I", "IV", "V"]);
  await expect(action(page, "Replay")).toBeVisible();
  await expectTotals(page, "2 chords named");
});

// Take the last legal option at each slot for a repeatable question.
async function loadCourseSave(page: Page, save: object) {
  await page.goto("/");
  await page.evaluate((data) => {
    localStorage.setItem("great-ear:progressions", JSON.stringify(data));
    Math.random = () => 0.99;
  }, save);
  await page.getByRole("link", { name: /Chord progressions/ }).click();
}

async function startBorrowed(page: Page) {
  await loadCourseSave(page, {
    version: 3,
    level: "borrowed",
    progressive: true,
    progress: { borrowed: { step: 3, drill: 2 } },
  });
  await playQuestion(page);
}

test("a fast answer leaves Play, Next and Replay following the original row", async ({
  page,
}) => {
  await startBorrowed(page);
  const asked = page.getByRole("list", { name: "The progression" });
  for (const start of ["Play", "Next", "Replay"]) {
    if (start !== "Play") {
      await action(page, "Next progression").click();
      await expect(action(page, "Replay")).toBeVisible();
    }
    if (start === "Replay") await action(page, "Replay").click();
    for (let i = 0; i < 3; i++) await page.keyboard.press("1");
    await expect(
      asked.getByRole("listitem").nth(1).locator(".sounding"),
      start,
    ).toHaveCount(1);
    await expect(slots(page).locator(".sounding")).toHaveCount(0);
  }
  await action(page, "Compare").click();
  await expect(find.nowPlaying(page)).toHaveText("Your answer");
  await action(page, "Hear cards").click();
  await expect(find.nowPlaying(page)).toHaveText("");
  await expect(page.locator(".pg-card.sounding")).toHaveCount(0);
  // Even the second phrase, scheduled about five seconds later, stays silent.
  const resumed = await page.evaluateHandle(() => {
    const seen: string[] = [];
    function look() {
      for (const el of document.querySelectorAll(
        ".pg-card.sounding, .now-playing:not(:empty)",
      ))
        seen.push(el.textContent ?? "");
    }
    new MutationObserver(look).observe(document.body, {
      subtree: true,
      attributes: true,
      childList: true,
      characterData: true,
    });
    look();
    return seen;
  });
  await playFor(6000);
  expect(await resumed.jsonValue()).toEqual([]);
});

test("keyboard focus returns to the hand on removal and to Original on grading", async ({
  page,
}) => {
  await startBorrowed(page);
  const first = answers(page).first();
  await first.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  for (const name of [/Remove chord 2/, /^Undo/]) {
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name }).press("Enter");
    await expect(first).toBeFocused();
    await expectNumerals(slots(page), ["I", "", "", ""]);
  }
  for (let i = 0; i < 3; i++) await page.keyboard.press("Enter");
  await expect(action(page, "Original")).toBeFocused();
  await page.keyboard.press("3");
  await expect(answers(page).nth(2)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(answers(page).nth(2)).toHaveClass(/sounding/);
  await page.keyboard.press("c");
  await expect(action(page, "Original")).toBeFocused();
  await expect(find.nowPlaying(page)).toHaveText("Your answer");
  await page.keyboard.press("Enter");
  await expect(find.nowPlaying(page)).toHaveText("The progression");
  await expect(action(page, "Next progression")).toBeVisible();
});

test("tabbing to feedback keeps it clear of the sticky action bar in landscape", async ({
  page,
}) => {
  await startBorrowed(page);
  for (let i = 0; i < 3; i++) await page.keyboard.press("1");
  for (const [width, height] of [
    [760, 360],
    [667, 375],
  ] as const) {
    await page.setViewportSize({ width, height });
    await action(page, "Hear cards").focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
    for (const label of ["Original", "Compare"]) {
      await page.keyboard.press("Tab");
      const button = action(page, label);
      await expect(button).toBeFocused();
      const bounds = await button.boundingBox();
      const bar = await find.actionBar(page).boundingBox();
      expect(bounds!.y).toBeGreaterThanOrEqual(0);
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(bar!.y);
    }
  }
});

test("finishes Minor and introduces Borrowed chords against I on Next", async ({
  page,
}) => {
  await loadCourseSave(page, {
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
  await action(page, "Next progression").click();
  await expectNumerals(slots(page), ["I", "", ""]);
  await expectNumerals(answers(page), ["I", "IV", "V", "♭VII"]);
  await expect(find.nowPlaying(page)).toHaveText("V, major five");
  await expect(find.nowPlaying(page)).toHaveText("♭VII, major flat seven", {
    timeout: 8000,
  });
  await expect(find.nowPlaying(page)).toHaveText("", { timeout: 8000 });
  await openCourse(page);
  await expect(find.levelLine(page)).toHaveText(
    "Level 3 of 3 · Borrowed chords in major",
  );
  await closePanel(page);
  await playQuestion(page);
  await page.keyboard.press("4");
  await page.keyboard.press("Numpad4");
  await expect(find.result(page)).toContainText("Correct: I – ♭VII – ♭VII");
  await expect(find.result(page)).toContainText("major (");
  await expectNumerals(
    page.getByRole("list", { name: "The progression" }).getByRole("listitem"),
    ["I", "♭VII", "♭VII"],
  );
  await expect(action(page, "Compare")).toHaveCount(0);
  await action(page, "Hear cards").click();
  await expectNumerals(answers(page), ["I", "IV", "V", "♭VII"]);
  await action(page, "Back to picks").click();
  await expectNumerals(slots(page), ["I", "♭VII", "♭VII"]);
  await page.reload();
  await openCourse(page);
  await expect(find.stepLine(page)).toContainText("2/24 points · ♭VII: 2 of 5");
});

test("announces returning vi and new ♭VI, resumes from Free after reload", async ({
  page,
}) => {
  await loadCourseSave(page, {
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
  await action(page, "Hear cards").click();
  await expectNumerals(answers(page), ["I", "IV", "iv", "V", "♭VII"]);
  await page.keyboard.press("5");
  await expect(answers(page).last()).toHaveClass(/sounding/);
  await action(page, "Next progression").click();
  await expect(page.getByText(/vi returns\. New: ♭VI/)).toBeVisible();
  await expect(answers(page)).toHaveCount(7);
  await expect(answers(page).first()).toHaveClass(/sounding/);
  await answers(page).last().click();
  await expect(answers(page).last()).toHaveClass(/sounding/);
  await action(page, "Hear example").click();
  await expect(answers(page).first()).toHaveClass(/sounding/);
  await expectNumerals(slots(page), ["I", "", ""]);
  await expect(find.result(page)).toHaveCount(0);
  await page.reload();
  await chooseFree(page);
  await expectNumerals(answers(page), ["i", "♭VI", "♭VII"]);
  await page.reload();
  const course = await openCourse(page);
  await course.getByRole("button", { name: "Resume course" }).click();
  await expect(find.stepLine(page)).toContainText("Step 3 of 3 · 3 chords");
  await closePanel(page);
  await expectNumerals(answers(page), [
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
  await loadCourseSave(page, {
    version: 2,
    progressive: true,
    settings: { mode: "minor", length: 5 },
    progress: { minor: { step: 6, drill: 0 } },
  });
  await openCourse(page);
  await expect(find.stepLine(page)).toHaveText("Minor complete");
  await closePanel(page);
  await chooseFree(page);
  await page.reload();
  await openSettings(page);
  await page.getByRole("radio", { name: "Progressive" }).check();
  await applySettings(page);
  await playQuestion(page);
  for (let i = 0; i < 4; i++) await page.keyboard.press("Digit1");
  await action(page, "Next progression").click();
  await expectNumerals(answers(page), ["I", "IV", "V", "♭VII"]);
  await openCourse(page);
  await expect(find.levelLine(page)).toHaveText(
    "Level 3 of 3 · Borrowed chords in major",
  );
});

test.describe("Borrowed chords on a narrow phone", () => {
  test.use({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 320, height: 760 },
  });
  test("the prompt, key and hint grow with the browser text setting", async ({
    page,
  }) => {
    await page.goto("/progressions");
    const text = page.locator(".pg-prompt, .pg-meta > span, .pg-hint");
    await expect(text).toHaveCount(3);
    const sizes = () =>
      text.evaluateAll((items) =>
        items.map((item) => parseFloat(getComputedStyle(item).fontSize)),
      );
    const normal = await sizes();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32 } });
    await expect(page.locator("html")).toHaveCSS("font-size", "32px");
    const large = await sizes();
    large.forEach((size, i) => expect(size).toBeCloseTo(normal[i]! * 2, 1));
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
  });
  for (const width of [320, 360, 375]) {
    test(`Borrowed feedback actions fit at ${width}px with 32px text`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 680 });
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32 } });
      await loadCourseSave(page, {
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
        name: /^(Original|Compare|Next progression)$/,
      });
      for (const name of ["Original", "Compare", "Next progression"]) {
        await expect(action(page, name)).toBeVisible();
      }
      await expect(actions).toHaveCount(3);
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
    await loadCourseSave(page, {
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
    await expectNumerals(tiles, labels);
    await expect(tiles.nth(1)).toHaveAccessibleName("IV, major four");
    await expect(tiles.nth(2)).toHaveAccessibleName("iv, minor four");
    await expect(tiles.nth(4)).toHaveAccessibleName("vi, minor six");
    await expect(tiles.nth(5)).toHaveAccessibleName("♭VI, major flat six");
    await playQuestion(page);
    for (const [index, label] of labels.entries()) {
      for (const prefix of ["Digit", "Numpad"]) {
        await page.keyboard.press(prefix + (index + 1));
        await expect(slots(page).nth(1)).toHaveAttribute("data-numeral", label);
        await expect(
          slots(page)
            .nth(1)
            .getByRole("button", { name: /^Remove chord 2,/ }),
        ).toBeVisible();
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
      await expectCardsToFit(row, 5);
    }
    await action(page, "Hear cards").tap();
    await expectNumerals(tiles, labels);
    await expectCardsToFit(page.getByRole("group", { name: "Answers" }), 7);
    await action(page, "Back to picks").tap();
    await expectNumerals(slots(page), ["I", "♭VI", "♭VII", "♭VI", "♭VII"]);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
    const saved = () =>
      page.evaluate(() => localStorage.getItem("great-ear:progressions"));
    await expectTotals(page, "4 chords named");
    const before = await saved();
    const compare = action(page, "Compare");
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
    await action(page, "Original").tap();
    await expect(find.nowPlaying(page)).toHaveText("The progression");
    await expect(find.nowPlaying(page)).toHaveText("", { timeout: 8000 });
    expect(await saved()).toEqual(before);
  });
});

test("reverting the key mode keeps feedback when changing rotation", async ({
  page,
}) => {
  await page.goto("/progressions");
  await chooseFree(page);
  await playQuestion(page);
  await page.keyboard.press("1");
  await page.keyboard.press("1");
  await expect(find.wrongResult(page)).toBeVisible();
  const panel = await openSettings(page);
  await panel.getByRole("radio", { name: "Minor" }).check();
  await panel.getByRole("radio", { name: "Major" }).check();
  const rotation = panel.getByRole("combobox", { name: "Key changes" });
  await rotation.selectOption("manual");
  await applySettings(page);
  await expect(find.wrongResult(page)).toBeVisible();
  await openSettings(page);
  await expect(rotation).toHaveValue("manual");
});

test("reverting to Progressive preserves a partial answer and saved Free choices", async ({
  page,
}) => {
  await loadCourseSave(page, {
    version: 3,
    level: "major",
    progressive: true,
    settings: { mode: "minor", length: 4 },
    progress: { major: { step: 1, drill: 0 } },
  });
  await playQuestion(page);
  await answers(page).nth(1).click();
  await expectNumerals(slots(page), ["I", "IV", ""]);
  const panel = await openSettings(page);
  const rotation = panel.getByRole("combobox", { name: "Key changes" });
  const initial = await rotation.inputValue();
  await rotation.selectOption("manual");
  await rotation.selectOption(initial);
  await panel.getByRole("radio", { name: "Progressive" }).check();
  await applySettings(page);
  await expectNumerals(slots(page), ["I", "IV", ""]);
  await openSettings(page);
  await panel.getByRole("radio", { name: "Free", exact: true }).check();
  await expect(panel.getByRole("radio", { name: "Minor" })).toBeChecked();
  await expect(panel.getByRole("radio", { name: "4 chords" })).toBeChecked();
});
