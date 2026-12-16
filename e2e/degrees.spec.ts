import { expect, test, type Locator, type Page } from "@playwright/test";
import { Note } from "tonal";
import * as find from "./find";

/**
 * The scale-degree exercise (#153). Each test gives the page the same
 * "random" numbers on every load, from a fixed seed, so a reload asks the
 * same question in the same key.
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    let seed = 153;
    Math.random = () => {
      seed = (seed * 1664525 + 1013904223) % 2 ** 32;
      return seed / 2 ** 32;
    };
  });
});

const answers = (page: Page) =>
  page.getByRole("group", { name: "Answers" }).getByRole("button");

/**
 * The degree asked, learnt by answering once and reading the feedback,
 * then loading afresh: with the fixed seed and nothing saved, the same
 * question comes back, unanswered. Returns its label, such as "5 so".
 */
async function learnAsked(page: Page): Promise<string> {
  await page.goto("/#/degrees");
  await page.getByRole("button", { name: "Play question" }).click();
  await answers(page).first().click();
  const text = await find.result(page).textContent();
  const asked = /^(?:Correct: |Not quite: it was )(\d \w+) \(/.exec(
    text ?? "",
  )?.[1];
  expect(asked).toBeTruthy();
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  return asked ?? "";
}

test("asks a degree after the chords, then shows its path to do", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const asked = await learnAsked(page);

  // A first session asks do, mi and so, once the question has been heard.
  await expect(answers(page)).toHaveText(["1 do", "3 mi", "5 so"]);
  for (const answer of await answers(page).all()) {
    await expect(answer).toBeDisabled();
  }
  await page.getByRole("button", { name: "Play question" }).click();
  await expect(answers(page).first()).toBeEnabled();

  // The note alone can be heard again, without the chords, and lights
  // nothing.
  await page.getByRole("button", { name: "Hear the note" }).click();

  // Nothing on the keyboard before an answer: there's no keyboard (#29).
  const keyboard = find.keyboard(page);
  await expect(keyboard).toHaveCount(0);

  await answers(page).getByText(asked, { exact: true }).click();
  // The result says the path to do in words, announced once with it.
  const path = {
    do: "Already home.",
    mi: "Path to do: mi → re → do.",
    so: "Path to do: so → la → ti → do.",
  }[asked.split(" ")[1] ?? "do"];
  await expect(find.rightResult(page)).toHaveText(
    new RegExp(`^Correct: ${asked} \\(.+ in .+ major\\)\\. `),
  );
  await expect(find.rightResult(page)).toContainText(path ?? "");

  // The keys light up step by step with their names, ending on do, and
  // every do gets a dot, and nothing else. The keyboard shows only the
  // notes this question can play (#29): two dos, the one the path ends on
  // among them.
  await expect(keyboard.locator(".lit text")).toHaveText("do");
  await expect(keyboard.locator(".lit .mark")).toHaveCount(1);
  // The key's tonic, as printed ("E♭"), in Tonal's spelling ("Eb").
  const key = /\(.+ in (\S+) major\)/.exec(
    (await find.rightResult(page).textContent()) ?? "",
  )?.[1];
  const tonic = Note.chroma((key ?? "").replace("♭", "b").replace("♯", "#"));
  expect(tonic).toBeDefined();
  const keys = await keyboard.locator("[data-midi]").evaluateAll((all) =>
    all.map((g) => ({
      midi: Number((g as SVGGElement).dataset.midi),
      marked: g.querySelector(".mark") !== null,
    })),
  );
  const dos = keys.filter(({ midi }) => midi % 12 === tonic).map((k) => k.midi);
  expect(dos).toHaveLength(2);
  expect(keys.filter((k) => k.marked).map((k) => k.midi)).toEqual(dos);

  // The right answer plays the path again.
  await answers(page).getByText(asked, { exact: true }).click();
  await expect(keyboard.locator(".lit text")).toHaveText(
    asked.split(" ")[1] ?? "",
  );
  await expect(keyboard.locator(".lit text")).toHaveText("do");

  await expect(page.getByTestId("totals")).toHaveText(
    "1 answered, 1 correct (100%)",
  );
  expect(errors).toEqual([]);
});

test("compares a wrong answer with the right one", async ({ page }) => {
  const asked = await learnAsked(page);
  await page.getByRole("button", { name: "Play question" }).click();
  const wrong = asked === "1 do" ? "3 mi" : "1 do";
  await answers(page).getByText(wrong, { exact: true }).click();
  await expect(find.wrongResult(page)).toContainText(
    `Not quite: it was ${asked}`,
  );
  // A wrong answer plays nothing by itself: the keyboard stays dark.
  await page.waitForTimeout(800);
  await expect(find.keyboard(page).locator(".lit")).toHaveCount(0);

  await page.getByRole("button", { name: "Compare" }).click();
  // Your choice's path, then the path of the note heard, each lit by name.
  const playing = find.nowPlaying(page);
  await expect(playing).toHaveText(`You chose: ${wrong}`, {
    timeout: 8000,
  });
  await expect(find.litKeyNames(page)).toHaveText(wrong.split(" ")[1] ?? "");
  // The answer whose path is playing is outlined. Only the outline shows it, so
  // the answer is found by its class.
  await expect(page.locator(".answer.sounding")).toHaveText(
    new RegExp(`^${wrong}`),
  );
  await expect(playing).toHaveText(`You heard: ${asked}`, {
    timeout: 8000,
  });
  await expect(find.litKeyNames(page)).toHaveText(asked.split(" ")[1] ?? "");
  await expect(page.locator(".answer.sounding")).toHaveText(
    new RegExp(`^${asked}`),
  );
  // And none once it's over.
  await expect(page.locator(".answer.sounding")).toHaveCount(0, {
    timeout: 8000,
  });
});

test("keeps settings and stats in their own save", async ({ page }) => {
  await page.goto("/#/degrees");
  // Open on a wide screen already; folded on a phone.
  const settings = find.settingsPanel(page);
  if ((await settings.getAttribute("open")) === null) {
    await find.settingsSummary(page).click();
  }
  await page.getByRole("checkbox", { name: "7 ti" }).check();
  await expect(answers(page)).toHaveText(["1 do", "3 mi", "5 so", "7 ti"]);

  // At least two stay on.
  await page.getByRole("checkbox", { name: "7 ti" }).uncheck();
  await page.getByRole("checkbox", { name: "5 so" }).uncheck();
  await expect(page.getByRole("checkbox", { name: "1 do" })).toBeDisabled();
  await expect(page.getByRole("checkbox", { name: "3 mi" })).toBeDisabled();

  await page.getByRole("button", { name: "Play question" }).click();
  await answers(page).first().click();
  await expect(page.getByTestId("totals")).toContainText("1 answered");

  await page.reload();
  await expect(answers(page)).toHaveText(["1 do", "3 mi"]);
  await expect(page.getByTestId("totals")).toContainText("1 answered");
  // The interval exercise's save is untouched.
  expect(
    await page.evaluate(() => localStorage.getItem("ear-trainer:intervals")),
  ).toBeNull();
});

for (const width of [360, 320]) {
  test(`fits a ${width} px screen, and the keyboard never moves the page`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/#/degrees");
    const keyboard = find.keyboard(page);

    await page.getByRole("button", { name: "Play question" }).click();
    await answers(page).first().click();
    // Shown once answered (#29), and the same size as its keys light.
    const before = await keyboard.boundingBox();
    // Its path to do.
    await answers(page).first().click();
    await expect(find.keyboard(page).locator(".lit")).toHaveCount(1);
    const after = await keyboard.boundingBox();
    expect(after).toEqual(before);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

/** Opens the settings, if a narrow screen folded them. */
async function openSettings(page: Page) {
  const settings = find.settingsPanel(page);
  if ((await settings.getAttribute("open")) === null) {
    await find.settingsSummary(page).click();
  }
}

test("asks a minor key's degrees, answered with the letter keys (#155)", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/#/degrees");
  await openSettings(page);
  await page.getByRole("radio", { name: "Minor" }).check();
  await expect(answers(page)).toHaveText(["1 do", "♭3 me", "5 so"]);
  await expect(page.getByText("The chords set home;")).toBeVisible();

  await page.getByRole("button", { name: "Play question" }).click();
  await expect(answers(page).first()).toBeEnabled();
  // E, under 3, answers ♭3, as it does a minor 3rd on the interval page.
  await page.locator("body").press("e");
  const result = find.result(page);
  await expect(result).toContainText("♭3 me");
  await expect(result).toContainText(" minor).");
  await expect(page.getByTestId("totals")).toContainText("1 answered");

  // Saved with the group.
  await page.reload();
  await expect(answers(page)).toHaveText(["1 do", "♭3 me", "5 so"]);
  expect(errors).toEqual([]);
});

test("asks Chromatic's degrees from the More menu, on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/#/degrees");
  await openSettings(page);
  await page
    .getByRole("combobox", { name: "More scales" })
    .selectOption("chromatic");
  const chips = page
    .getByRole("group", { name: "Practise" })
    .getByRole("checkbox");
  await expect(chips).toHaveCount(12);
  for (const chip of await chips.all()) await chip.check();
  await expect(answers(page)).toHaveCount(12);
  await expect(answers(page).nth(6)).toHaveText("♭5 se");

  await page.getByRole("button", { name: "Play question" }).click();
  await answers(page).first().click();
  await expect(find.result(page)).toContainText(" chromatic).");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("a first visit opens the course at Major's first step (#156)", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/#/degrees");
  await expect(find.levelLine(page)).toHaveText("Level 1 of 3 · Major");
  const step = find.stepLine(page);
  await expect(step).toHaveText("Step 1 of 5 · 0/12 points");
  await expect(answers(page)).toHaveText(["1 do", "3 mi", "5 so"]);
  await openSettings(page);
  await expect(page.getByRole("radio", { name: "Progressive" })).toBeChecked();

  // › goes a drill at a time; the second is the low octave.
  await page.getByRole("button", { name: "Step up" }).click();
  await expect(step).toHaveText("Step 1 of 5 · low octave · 0/12 points");
  await page.getByRole("button", { name: "Step down" }).click();
  await expect(step).toHaveText("Step 1 of 5 · 0/12 points");
  await expect(page.getByRole("button", { name: "Step down" })).toBeDisabled();

  // Four drills on, step 2 brings in la.
  for (let i = 0; i < 4; i++) {
    await page.getByRole("button", { name: "Step up" }).click();
  }
  await expect(step).toHaveText("Step 2 of 5 · 0/12 points");
  await expect(answers(page)).toHaveText(["1 do", "3 mi", "5 so", "6 la"]);
  expect(errors).toEqual([]);
});

test("choosing degrees by hand leaves the course, keeping its place", async ({
  page,
}) => {
  await page.goto("/#/degrees");
  await page.getByRole("button", { name: "Step up" }).click();
  await openSettings(page);
  await page.getByRole("checkbox", { name: "7 ti" }).check();
  await expect(page.getByRole("radio", { name: "Free" })).toBeChecked();
  await expect(find.levelLine(page)).toHaveCount(0);
  await page.getByRole("radio", { name: "Progressive" }).check();
  await expect(find.stepLine(page)).toHaveText(
    "Step 1 of 5 · low octave · 0/12 points",
  );
});

test("free practice keeps the octave chosen", async ({ page }) => {
  await page.goto("/#/degrees");
  await openSettings(page);
  await page.getByRole("radio", { name: "Free" }).check();
  await page
    .getByRole("combobox", { name: "Note in the" })
    .selectOption("high");
  await expect(find.settingsSummary(page)).toContainText("high octave");
  // Saved with the other settings.
  await page.reload();
  await expect(find.settingsSummary(page)).toContainText("high octave");
});

test("fits the course on a 360 px screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/#/degrees");
  for (let i = 0; i < 6; i++) {
    await page.getByRole("button", { name: "Step up" }).click();
  }
  await expect(find.stepLine(page)).toHaveText(
    "Step 2 of 5 · high octave · 0/12 points",
  );
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

/**
 * Records, in the page, which keys light up after the next click: the lit
 * keys' names each time they change, with nothing lit left out. Returns a
 * function that reads the list so far. A key lit too briefly for the test to
 * see from outside is still recorded (#169). The list starts at the click,
 * before the page handles it, so a key lit by what was playing before
 * doesn't count, but one lit after the click does.
 */
async function recordLitAfterClick(
  page: Page,
): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { litKeys: string[] }).litKeys = seen;
    document.addEventListener("click", () => (seen.length = 0), {
      capture: true,
      once: true,
    });
    new MutationObserver(() => {
      const names = [...document.querySelectorAll(".keyboard .lit text")]
        .map((name) => name.textContent)
        .join(" ");
      if (names && names !== seen.at(-1)) seen.push(names);
    }).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
  });
  return () =>
    page.evaluate(() => (window as unknown as { litKeys: string[] }).litKeys);
}

test("introduces a new degree at Next, with its path home (#156)", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // A course one right answer from step 2: Major step 1's last drill.
  const save = JSON.stringify({
    version: 1,
    settings: {
      scale: "major",
      degrees: [1, 3, 5],
      keyRotation: 1,
      cadence: "every",
      resolution: true,
      octave: "middle",
      octaveRotation: 1,
    },
    tally: {},
    progressive: true,
    progress: { major: { step: 1, drill: 3, points: 11, newest: 0 } },
    history: {},
  });
  const fresh = async () => {
    await page.evaluate((data) => {
      localStorage.clear();
      localStorage.setItem("ear-trainer:degrees", data);
    }, save);
    await page.reload();
  };
  await page.goto("/#/degrees");
  await fresh();

  // Learn the degree asked, then load afresh: the seed asks it again.
  await page.getByRole("button", { name: "Play question" }).click();
  await answers(page).first().click();
  const text = await find.result(page).textContent();
  const asked = /^(?:Correct: |Not quite: it was )(\d \w+) \(/.exec(
    text ?? "",
  )?.[1];
  expect(asked).toBeTruthy();
  await fresh();
  await page.getByRole("button", { name: "Play question" }).click();
  await answers(page)
    .getByText(asked ?? "", { exact: true })
    .click();
  await expect(find.stepLine(page)).toHaveText("Step 2 of 5 · 0/12 points");
  await expect(page.getByText("New: 6 la")).toBeVisible();

  // Next introduces la: the chords, then la and its path home, lit. Ti is
  // lit for only an eighth note, so the page records the keys as they
  // light rather than the test trying to catch each one (#169).
  // The answer's path is still playing. On a slow device one of its keys
  // could light after Next had cleared the keyboard, and stay lit through
  // the chords (#169). With the CPU slowed down 16 times, this caught that
  // in about 4 runs of 10; latestCues' unit tests check it every time.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 16 });
  const litKeys = await recordLitAfterClick(page);
  await page.getByRole("button", { name: "Next question" }).click();
  await expect.poll(litKeys, { timeout: 10000 }).toEqual(["la", "ti", "do"]);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await expect(find.litKeyNames(page)).toHaveText("do");
  // Its keyboard is a picture: there's nothing to play before an answer
  // (#31).
  await expect(find.keyboard(page)).toBeVisible();
  await expect(page.getByRole("group", { name: "Piano" })).toHaveCount(0);
  await expect(find.keyboard(page).locator('[role="button"]')).toHaveCount(0);
  // It isn't the question: the answers wait for Play question.
  await expect(answers(page)).toHaveText(["1 do", "3 mi", "5 so", "6 la"]);
  await expect(answers(page).first()).toBeDisabled();
  await page.getByRole("button", { name: "Play question" }).click();
  await expect(answers(page).first()).toBeEnabled({ timeout: 10000 });
  // The question has no keyboard until it's answered (#29).
  await expect(find.keyboard(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

/** How many answers each row has, top to bottom: [4, 3] for seven. */
async function answerRows(page: Page): Promise<number[]> {
  const rows = new Map<number, number>();
  for (const answer of await answers(page).all()) {
    const y = Math.round((await answer.boundingBox())?.y ?? 0);
    rows.set(y, (rows.get(y) ?? 0) + 1);
  }
  return [...rows.entries()].sort(([a], [b]) => a - b).map(([, n]) => n);
}

test("lays the answers out as tiles, at most four in a row (#172)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/degrees");
  // The rows are measured once the build files have loaded, which the
  // build label at the bottom shows, so the layout is final. (That nothing
  // moves when they load is home.spec.ts's test, #8.)
  await expect(
    page.getByRole("contentinfo").getByText("Development build"),
  ).toBeVisible();
  expect(await answerRows(page)).toEqual([3]);

  // Five are three and two, not four and one stretched across the page.
  await openSettings(page);
  await page.getByRole("checkbox", { name: "2 re" }).check();
  await page.getByRole("checkbox", { name: "6 la" }).check();
  await expect(answers(page)).toHaveCount(5);
  expect(await answerRows(page)).toEqual([3, 2]);

  await page.getByRole("checkbox", { name: "4 fa" }).check();
  await page.getByRole("checkbox", { name: "7 ti" }).check();
  await expect(answers(page)).toHaveCount(7);
  expect(await answerRows(page)).toEqual([4, 3]);

  // The number sits over the syllable; the tile still reads "7 ti". Only
  // their layout is checked, so the two lines are found by their classes.
  const number = await page
    .locator(".tiles .degree-number")
    .last()
    .boundingBox();
  const syllable = await page
    .locator(".tiles .degree-syllable")
    .last()
    .boundingBox();
  expect(syllable?.y).toBeGreaterThan(number?.y ?? 0);
  await expect(answers(page).last()).toHaveText("7 ti");
});

test("keeps the buttons and the answers in place through a question, on a phone (#172)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 700 });
  const asked = await learnAsked(page);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  // The page at rest, at its top, once the build files have loaded (the
  // build label at the bottom shows it), so the layout is final. learnAsked's clicks and reload can
  // leave the page scrolled: the bar is then where it rests above the
  // stats, not at the bottom of the screen.
  await expect(
    page.getByRole("contentinfo").getByText("Development build"),
  ).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  /** Where something is on the page, however far the page is scrolled. */
  const onPage = async (locator: Locator) => {
    const box = await locator.boundingBox();
    const scrolled = await page.evaluate(() => window.scrollY);
    return box && { ...box, y: Math.round(box.y + scrolled) };
  };
  /**
   * Where something is on the screen with the page at its top: for the
   * bar and its buttons, which stay at the bottom of the screen.
   */
  const onScreen = async (locator: Locator) => {
    await page.evaluate(() => window.scrollTo(0, 0));
    return locator.boundingBox();
  };

  // Every button is there from the start; the one for after an answer waits.
  await expect(button("Hear the note")).toBeEnabled();
  await expect(button("Compare")).toBeDisabled();
  await expect(button("Next question")).toHaveCount(0);

  // The bar is at the bottom of the screen, though the page goes on under it.
  await expect(button("Play question")).toBeInViewport({ ratio: 1 });
  const bar = await find.actionBar(page).boundingBox();
  expect(Math.round((bar?.y ?? 0) + (bar?.height ?? 0))).toBe(700);
  expect(
    await page.evaluate(() => document.documentElement.scrollHeight),
  ).toBeGreaterThan(700);

  await expect(
    find.resultSlot(page).getByText(/^The chords set up a home note/),
  ).toBeVisible();

  await button("Play question").click();
  await expect(answers(page).first()).toBeEnabled();
  // Once the question is heard, what to do is gone, but its room is kept.
  await expect(
    find.resultSlot(page).getByText(/^The chords set up a home note/),
  ).toHaveCount(0);
  const group = page.getByRole("group", { name: "Answers" });
  const keyboard = find.keyboard(page);
  const before = {
    answers: await onPage(group),
    bar: await onScreen(find.actionBar(page)),
    compare: await onScreen(button("Compare")),
  };
  expect(before.answers).not.toBeNull();
  expect(before.bar).not.toBeNull();
  expect(before.compare).not.toBeNull();
  // No keyboard before an answer (#29).
  await expect(keyboard).toHaveCount(0);

  // A wrong answer: the result takes the place kept for it, and neither
  // the answers nor the buttons move. The keyboard joins the bar, above
  // its buttons, in view (#29).
  const wrong = asked === "1 do" ? "3 mi" : "1 do";
  await answers(page).getByText(wrong, { exact: true }).click();
  await expect(find.wrongResult(find.resultSlot(page))).toBeVisible();
  expect(await onPage(group)).toEqual(before.answers);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(keyboard).toBeInViewport({ ratio: 1 });
  // The bar, taller now, is still at the bottom of the screen, its
  // buttons where they were.
  const barAfter = await onScreen(find.actionBar(page));
  expect(Math.round((barAfter?.y ?? 0) + (barAfter?.height ?? 0))).toBe(700);
  expect(await onScreen(button("Compare"))).toEqual(before.compare);
  await expect(button("Compare")).toBeEnabled();

  // The question can still be replayed, beside Next question.
  const replay = await button("Replay question").boundingBox();
  const next = await button("Next question").boundingBox();
  expect(replay?.y).toBe(next?.y);
  expect(next?.x).toBeGreaterThan(replay?.x ?? 0);

  // At Next the instruction stays away, and the later button waits again.
  await button("Next question").click();
  await expect(find.result(page)).toHaveCount(0);
  await expect(
    find.resultSlot(page).getByText(/^The chords set up a home note/),
  ).toHaveCount(0);
  expect(await onPage(group)).toEqual(before.answers);
  await expect(button("Compare")).toBeDisabled();
  await expect(button("Next question")).toHaveCount(0);
});

test("offers Compare only after a wrong answer (#172)", async ({ page }) => {
  const asked = await learnAsked(page);
  await page.getByRole("button", { name: "Play question" }).click();
  await answers(page).getByText(asked, { exact: true }).click();
  await expect(find.rightResult(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Compare" })).toBeDisabled();
});

test("keeps Play on screen on a computer with the settings open (#174)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/#/degrees");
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
