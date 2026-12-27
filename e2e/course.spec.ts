import { expect, test, type Page } from "@playwright/test";
import * as find from "./find";
import {
  applySettings,
  chooseFree,
  closePanel,
  coursePanel,
  openCourse,
  openSettings,
  settingsPanel,
} from "./interval-panels";

/**
 * What the course brings next, and the way back to it from free practice
 * (#14), the same in all four exercises.
 */

async function setTextSize(page: Page, size: number) {
  await page.addInitScript((size) => {
    document.addEventListener("DOMContentLoaded", () => {
      document.documentElement.style.fontSize = `${size}px`;
    });
  }, size);
}

/** Opens an exercise with the course at a place, as if saved there. */
async function openAt(
  page: Page,
  exercise: string,
  settings: object,
  progress: object,
) {
  await page.goto("/");
  await page.evaluate(([key, save]) => localStorage.setItem(key, save), [
    `great-ear:${exercise}`,
    JSON.stringify({
      version:
        "borrowed" in progress
          ? 3
          : exercise === "progressions" || exercise === "intervals"
            ? 2
            : 1,
      level: "borrowed" in progress ? "borrowed" : undefined,
      settings: { ...settings, progressive: true },
      progressive: true,
      progress,
    }),
  ] as const);
  await page.goto(`/#/${exercise}`);
}

const at = (step: number, drill = 0) => ({ step, drill, points: 0, newest: 0 });
const atChord = (step: number, drill = 0) => ({
  ...at(step, drill),
  newest: {},
});

const places: [
  exercise: string,
  where: string,
  settings: object,
  progress: object,
  lines: string[],
][] = [
  [
    "intervals",
    "a step's first round",
    {},
    { major: { melodic: at(1) } },
    ["Next round: descending", "Step 2 adds Major 3rd"],
  ],
  [
    "intervals",
    "a step's last round",
    {},
    { major: { melodic: at(1, 3) } },
    ["Next: step 2 adds Major 3rd"],
  ],
  [
    "intervals",
    "a level's last step",
    {},
    { major: { melodic: at(6, 3) } },
    ["Next round: high octave", "Level 2: Minor"],
  ],
  [
    "intervals",
    "a level's last round",
    {},
    { major: { melodic: at(6, 5) } },
    ["Next: level 2, Minor"],
  ],
  [
    "intervals",
    "a completed level",
    {},
    { major: { melodic: at(7) } },
    ["Next: level 2, Minor"],
  ],
  [
    "intervals",
    "the last level's last step",
    { scale: "chromatic", mode: "both" },
    { chromatic: { melodic: at(11, 4) } },
    ["Next round: every octave"],
  ],
  [
    "intervals",
    "the last level's last round",
    { scale: "chromatic", mode: "both" },
    { chromatic: { melodic: at(11, 5) } },
    [],
  ],
  [
    "intervals",
    "the end of the course",
    { scale: "chromatic", mode: "both" },
    { chromatic: { melodic: at(12) } },
    [],
  ],
  [
    "intervals",
    "a harmonic level, which has no number",
    { sound: "harmonic" },
    { major: { harmonic: at(6, 3) } },
    ["Next: Minor"],
  ],
  [
    "intervals",
    "a group outside the course",
    { scale: "dorian" },
    { dorian: { melodic: at(6, 5) } },
    [],
  ],
  [
    "degrees",
    "a step's first round",
    { scale: "major" },
    { major: at(1) },
    ["Next round: low octave", "Step 2 adds 6 la"],
  ],
  [
    "degrees",
    "a level's last round",
    { scale: "major" },
    { major: at(5, 3) },
    ["Next: level 2, Minor"],
  ],
  [
    "degrees",
    "the end of the course",
    { scale: "chromatic" },
    { chromatic: at(6) },
    [],
  ],
  [
    "chords",
    "a step's first round",
    { group: "triads" },
    { triads: atChord(1) },
    ["Next round: notes together", "Step 2 adds Diminished"],
  ],
  [
    "chords",
    "a level's last round",
    { group: "triads" },
    { triads: atChord(3, 3) },
    ["Next: level 2, Sevenths"],
  ],
  [
    "chords",
    "the end of the course",
    { group: "sevenths" },
    { sevenths: atChord(5) },
    [],
  ],
  [
    "progressions",
    "a step's first round",
    { mode: "major" },
    { major: atChord(1) },
    ["Next round: changing keys", "Step 2 adds ii"],
  ],
  [
    "progressions",
    "a step's last round",
    { mode: "major" },
    { major: atChord(1, 2) },
    ["Next: step 2 adds ii"],
  ],
  [
    "progressions",
    "the last step's extra round",
    { mode: "major" },
    { major: atChord(5, 2) },
    ["Next round: 5 chords at a time", "Level 2: Minor"],
  ],
  [
    "progressions",
    "the end of Minor",
    { mode: "minor" },
    { minor: atChord(6) },
    ["Next: level 3, Borrowed"],
  ],
  [
    "progressions",
    "the end of the course",
    { mode: "major" },
    { borrowed: atChord(4) },
    [],
  ],
];

for (const [exercise, where, settings, progress, lines] of places) {
  test(`${exercise} says what's next at ${where}`, async ({ page }) => {
    await openAt(page, exercise, settings, progress);
    if (exercise !== "degrees" && exercise !== "chords")
      await expect(find.stepLine(page)).toBeVisible();
    if (
      exercise === "intervals" ||
      exercise === "degrees" ||
      exercise === "chords"
    )
      await openCourse(page);
    if (exercise === "degrees" || exercise === "chords")
      await expect(find.stepLine(page)).toBeVisible();
    await expect(find.courseNext(page)).toHaveText(lines);
  });
}

for (const [exercise, preference] of [
  ["intervals", "settings"],
  ["degrees", "degrees-settings"],
  ["chords", "chords-settings"],
  ["progressions", "progressions-settings"],
] as const) {
  test(`${exercise} keeps the settings folded until they're opened`, async ({
    page,
  }) => {
    const stored = (name: string) =>
      page.evaluate((key) => localStorage.getItem(key), `great-ear:${name}`);
    await page.goto(`/#/${exercise}`);
    if (
      exercise === "intervals" ||
      exercise === "degrees" ||
      exercise === "chords"
    ) {
      const dialog = settingsPanel(page);
      await expect(
        page.getByRole("button", { name: "Settings", exact: true }),
      ).toBeVisible();
      await expect(dialog).toBeHidden();
      await expect.poll(() => stored(exercise)).not.toBeNull();
      // Neither legacy flag should reopen a modal on the next visit.
      await page.evaluate((name) => {
        localStorage.setItem("great-ear:" + name + "-open", "true");
        localStorage.setItem("great-ear:" + name + "-left-open", "true");
      }, preference);
      await page.reload();
      await expect(
        page.getByRole("button", { name: "Settings", exact: true }),
      ).toBeVisible();
      await expect(dialog).toBeHidden();
      await openSettings(page);
      await dialog.getByRole("radio", { name: "Free", exact: true }).check();
      await page.reload();
      await expect(
        page.getByRole("button", { name: /^Your course,/ }),
      ).toBeVisible();
      await expect(dialog).toBeHidden();
      return;
    }
    const settings = find.settingsPanel(page);
    await expect(settings).not.toHaveAttribute("open");

    // Nor do they open on the next visit, with a save and the "open" that
    // earlier versions stored by themselves on a computer.
    await expect.poll(() => stored(exercise)).not.toBeNull();
    await page.evaluate(
      (key) => localStorage.setItem(key, "true"),
      `great-ear:${preference}-open`,
    );
    await page.reload();
    await expect(find.settingsSummary(page)).toBeVisible();
    await expect(settings).not.toHaveAttribute("open");

    // Opened by the learner, they stay open.
    await find.settingsSummary(page).click();
    await expect.poll(() => stored(`${preference}-left-open`)).toBe("true");
    await page.reload();
    await expect(settings).toHaveAttribute("open", "");
  });
}

for (const exercise of ["intervals", "degrees", "chords", "progressions"]) {
  test(`${exercise} has a way back to the course from free practice`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    await page.goto(`/#/${exercise}`);
    const step = find.stepLine(page);
    if (exercise === "chords") {
      const course = await openCourse(page);
      await course.getByRole("button", { name: "Step up" }).click();
      const place = await step.innerText();
      await closePanel(page);
      await chooseFree(page);
      await openCourse(page);
      await expect(step).toHaveCount(0);
      await course
        .getByRole("button", { name: "Resume course" })
        .press("Enter");
      await expect(step).toHaveText(place);
      await expect(page.getByRole("group", { name: "Course" })).toBeFocused();
      await closePanel(page);
      await expect(
        page.getByRole("button", { name: /^Your course, Step/ }),
      ).toBeFocused();
      return;
    }
    if (exercise === "degrees") {
      const panel = await openCourse(page);
      await panel.getByRole("button", { name: "Step up" }).click();
      const place = await step.innerText();
      await panel.getByRole("button", { name: "Practise this round" }).click();
      await chooseFree(page);
      await expect(
        page.getByRole("button", { name: /^Your course, Free/ }),
      ).toBeVisible();
      await openCourse(page);
      await expect(step).toHaveText(place);
      await panel.getByRole("button", { name: "Resume course" }).press("Enter");
      await expect(
        page.getByRole("button", { name: /^Your course, Step/ }),
      ).toBeFocused();
      return;
    }
    if (exercise === "intervals") {
      const course = await openCourse(page);
      await course.getByRole("button", { name: "Step up" }).click();
      await course.getByRole("button", { name: "Practise step 1" }).click();
      await expect(find.levelLine(page)).toContainText("Major descending");
      const place = await step.innerText();
      await chooseFree(page);
      await expect(step).toHaveCount(0);
      await expect(find.courseNext(page)).toHaveCount(0);
      const resume = page.getByRole("button", { name: "Resume course" });
      await expect(
        page.getByRole("button", { name: "Settings", exact: true }),
      ).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(
        page.getByRole("button", { name: "Your stats", exact: true }),
      ).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(resume).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(course).toBeVisible();
      const saved = course.getByRole("button", { name: "Resume step 1" });
      await saved.focus();
      await page.keyboard.press("Enter");
      await expect(step).toHaveText(place);
      await expect(find.levelLine(page)).toContainText("Major descending");
      await expect(resume).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: /^Your course,/ }),
      ).toBeFocused();
      return;
    }
    await page.getByRole("button", { name: "Step up" }).click();
    const place = await step.innerText();
    await find.settingsSummary(page).click();
    await page.getByText("Free", { exact: true }).click();
    await expect(step).toHaveCount(0);
    await expect(find.courseNext(page)).toHaveCount(0);

    // The keyboard goes on from the course when the button is gone.
    const resume = page.getByRole("button", { name: "Resume course" });
    await find.settingsSummary(page).click();
    await page.keyboard.press("Tab");
    await expect(resume).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(step).toHaveText(place);
    await expect(resume).toHaveCount(0);
    await expect(page.getByRole("group", { name: "Course" })).toBeFocused();
  });

  test(`${exercise} fits what's next on a 360 px screen with larger text`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    await setTextSize(page, 24);
    await page.goto(`/#/${exercise}`);
    if (
      exercise === "intervals" ||
      exercise === "degrees" ||
      exercise === "chords"
    )
      await openCourse(page);
    await expect(find.courseNext(page)).toHaveCount(2);
    const overflow = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
    expect(await overflow()).toBeLessThanOrEqual(0);
    if (
      exercise === "intervals" ||
      exercise === "degrees" ||
      exercise === "chords"
    ) {
      const overflow = await coursePanel(page).evaluate(
        (panel) => panel.scrollWidth - panel.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      await closePanel(page);
    }
    await expect(
      page.getByRole("button", {
        name: exercise === "chords" ? "Start quiz" : /^Play/,
      }),
    ).toBeInViewport({
      ratio: 1,
    });
  });
}

/** Where the answers start on the page, however far it's scrolled. */
async function answersTop(page: Page): Promise<number> {
  if (await page.locator(".degree-board").isVisible())
    return (await find.keyboard(page).boundingBox())!.y;
  return page
    .getByRole("group", { name: "Answers" })
    .evaluate(
      (element) => element.getBoundingClientRect().top + window.scrollY,
    );
}

const news: [
  exercise: string,
  settings: object,
  progress: (points: number) => object,
  text: string,
][] = [
  [
    "intervals",
    {},
    (points) => ({ major: { melodic: { ...at(1), points, newest: 5 } } }),
    "New: descending",
  ],
  [
    "degrees",
    { scale: "major" },
    (points) => ({ major: { ...at(1), points, newest: 5 } }),
    "New: low octave, a new key every question",
  ],
  [
    "chords",
    { group: "triads" },
    (points) => ({ triads: { ...at(1), points, newest: { M: 5, m: 5 } } }),
    "New: together, a new root every question",
  ],
];

for (const [exercise, settings, progress, text] of news) {
  test(`${exercise} tells news without moving the answers`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    // One right answer from the next round. The question is drawn, so it
    // starts again from there until the guess is right.
    if (exercise === "degrees")
      await page.addInitScript(() => {
        Math.random = () => 0.001;
      });
    let before = 0;
    await expect(async () => {
      await openAt(page, exercise, settings, progress(11));
      if (
        exercise === "intervals" ||
        exercise === "degrees" ||
        exercise === "chords"
      )
        await openCourse(page);
      await expect(find.courseNext(page)).toHaveCount(2);
      if (
        exercise === "intervals" ||
        exercise === "degrees" ||
        exercise === "chords"
      )
        await closePanel(page);
      before = await answersTop(page);
      await page
        .getByRole("button", {
          name: exercise === "chords" ? "Start quiz" : /^Play/,
        })
        .click();
      if (exercise === "degrees") {
        await find.awaitDegrees(page);
        await page.keyboard.press("1");
      } else
        await page
          .getByRole("group", { name: "Answers" })
          .getByRole("button")
          .first()
          .click();
      await expect(find.rightResult(page)).toBeVisible({ timeout: 300 });
    }).toPass({ intervals: [0] });
    // It's told in the result itself, which a screen reader reads out.
    await expect(find.announcements(find.rightResult(page))).toHaveText([text]);
    expect(await answersTop(page)).toBeCloseTo(before, 0);
  });
}

async function expectAnswersClear(page: Page) {
  // Opening Settings may have scrolled the page.
  await page.evaluate(() => window.scrollTo(0, 0));
  const answers = (await page.locator(".degree-board").isVisible())
    ? find.keyboard(page)
    : page.getByRole("group", { name: "Answers" });
  const bottom = await answers.evaluate(
    (el) => el.getBoundingClientRect().bottom,
  );
  const top = await find
    .actionBar(page)
    .evaluate((el) => el.getBoundingClientRect().top);
  expect(bottom).toBeLessThanOrEqual(top);
}

// These screens just fit the first answers above the bar, even in a wide
// font. An extra row in the course would hide part of the answers (#43).
for (const [exercise, width, height, size] of [
  ["degrees", 360, 660, 16],
  ["progressions", 375, 680, 16],
  ["degrees", 360, 760, 18],
  ["chords", 390, 680, 18],
  ["progressions", 390, 820, 18],
  ["chords", 360, 760, 20],
  ["degrees", 390, 844, 20],
  ["progressions", 412, 915, 20],
] as const) {
  test(`${exercise} opens with the answers clear of the bar at ${width}×${height}, ${size} px text`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await setTextSize(page, size);
    await page.goto(`/#/${exercise}`);
    await expectAnswersClear(page);
  });
}

// Change levels through Settings so only the level name changes length,
// without having to finish six levels to reach Chromatic.
for (const [width, height, size] of [
  [360, 640, 16],
  [375, 667, 16],
  [360, 760, 18],
  [360, 760, 20],
  [390, 760, 20],
  [412, 915, 20],
  [360, 915, 24],
] as const) {
  test(`changing interval levels keeps answers still and clear of the bar at ${width}×${height}, ${size} px text`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await setTextSize(page, size);
    await page.goto("/#/intervals");
    const level = find.levelLine(page);
    await expect(level).toHaveText("Level 1 of 3 · Major ascending");
    const before = await answersTop(page);
    await expectAnswersClear(page);

    const settings = await openSettings(page);
    await settings
      .getByRole("radio", { name: "Chromatic", exact: true })
      .check();
    await applySettings(page);
    await expect(level).toHaveText("Level 3 of 3 · Chromatic ascending");
    expect(await answersTop(page)).toBeCloseTo(before, 0);
    await expectAnswersClear(page);

    const course = await openCourse(page);
    await course.getByRole("button", { name: "Step up" }).click();
    await course.getByRole("button", { name: "Practise step 1" }).click();
    await expect(level).toHaveText("Level 3 of 3 · Chromatic descending");
    expect(await answersTop(page)).toBeCloseTo(before, 0);
    await expectAnswersClear(page);
  });
}

for (const [width, size] of [
  [360, 16],
  [360, 18],
  [408, 18],
  [360, 20],
  [360, 24],
] as const) {
  test(`counting both new sevenths keeps the answers still at ${width} px, ${size} px text`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 760 });
    await setTextSize(page, size);
    const open = (points: number) =>
      openAt(
        page,
        "chords",
        { group: "sevenths" },
        {
          sevenths: { ...atChord(1, 3), points },
        },
      );
    await open(0);
    const before = await answersTop(page);
    await open(11);
    await openCourse(page);
    await expect(find.stepLine(page)).toContainText(
      "Dominant 7th: 0 of 5 · Minor 7th: 0 of 5",
    );
    await closePanel(page);
    expect(await answersTop(page)).toBeCloseTo(before, 0);
  });
}

test("progressions introduces chords without moving the answers", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/#/progressions");
  await expect(find.announcements(page)).toHaveText([/^New: I, IV and V: /]);
  const introducing = await answersTop(page);
  await openAt(
    page,
    "progressions",
    { mode: "major" },
    { major: { ...atChord(1), points: 3 } },
  );
  await page.reload();
  await expect(find.announcements(page)).toHaveCount(0);
  expect(await answersTop(page)).toBeCloseTo(introducing, 0);
});

for (const [exercise, text] of [
  ["chords", /Hear an example/],
  ["progressions", /^Listen to the progression and name/],
] as const) {
  test(`${exercise} shows what to do until a question is heard`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    await page.goto(`/#/${exercise}`);
    if (exercise === "chords") await chooseFree(page);
    else {
      await find.settingsSummary(page).click();
      await page.getByText("Free", { exact: true }).click();
      await find.settingsSummary(page).click();
    }
    const todo =
      exercise === "chords"
        ? page.getByRole("button", { name: text })
        : page.getByText(text);
    const answers = page
      .getByRole("group", { name: "Answers" })
      .getByRole("button");
    await expect(todo).toBeVisible();
    const before = await answersTop(page);
    await page
      .getByRole("button", {
        name: exercise === "chords" ? "Start quiz" : "Play",
        exact: true,
      })
      .click();
    await expect(answers.first()).toBeEnabled();
    await expect(todo).toHaveCount(0);
    expect(await answersTop(page)).toBeCloseTo(before, 0);

    // How to listen stays through the first question.
    const tip = page.getByText(/^Use the first chord as home/);
    await expect(tip).toHaveCount(exercise === "progressions" ? 1 : 0);

    // Neither returns with the next question.
    await answers.first().click();
    if (exercise === "progressions") await answers.first().click();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(find.result(page)).toHaveCount(0);
    await expect(todo).toHaveCount(0);
    await expect(tip).toHaveCount(0);
    expect(await answersTop(page)).toBeCloseTo(before, 0);
  });
}

for (const exercise of ["intervals", "degrees", "chords", "progressions"]) {
  test(`${exercise} keeps what's next the same height in every round, with larger text`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    await setTextSize(page, 24);
    await page.goto(`/#/${exercise}`);
    if (
      exercise === "intervals" ||
      exercise === "degrees" ||
      exercise === "chords"
    )
      await openCourse(page);
    const up = page.getByRole("button", { name: "Step up" });
    await expect(find.courseNext(page)).toHaveCount(2);
    const height = () =>
      find
        .courseNext(page)
        .first()
        .locator("..")
        .evaluate((element) => element.getBoundingClientRect().height);
    const first = await height();
    let rounds = 1;
    // Up to the course's last round, where nothing comes next.
    for (;;) {
      await up.click();
      if ((await find.courseNext(page).count()) === 0) break;
      const lines = await find.courseNext(page).allInnerTexts();
      expect(await height(), lines.join(" / ")).toBeCloseTo(first, 0);
      rounds += 1;
    }
    expect(rounds).toBeGreaterThan(20);
  });
}
