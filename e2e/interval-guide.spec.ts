import type { Page } from "@playwright/test";
import { expect, test } from "./clock";
import * as find from "./find";
import {
  applySettings,
  closePanel,
  coursePanel,
  openSettings,
  openCourse,
  expectTotals,
  settingsPanel,
} from "./interval-panels";

const saved = (page: Page) =>
  page.evaluate(() => localStorage.getItem("great-ear:intervals"));
const settingsButton = (page: Page) =>
  page.getByRole("button", { name: "Settings", exact: true });
const labels = (page: Page) =>
  settingsPanel(page).getByRole("group", { name: "Exercise note labels" });
const readout = (page: Page) => page.locator(".interval-readout");
const examples = (page: Page) => page.getByRole("group", { name: "Examples" });
const learn = (page: Page) =>
  page.getByRole("button", { name: "Hear an example" });
const answers = (page: Page) => page.getByRole("group", { name: "Answers" });

test("an optional example uses its own piano and never scores or reveals the question", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Math.random = () => 0.001;
  });
  await page.goto("/intervals");
  // The opening choices demonstrate intervals before the scored question.
  const before = await saved(page);
  await expect(page.getByRole("group", { name: "Piano" })).toBeVisible();
  await expect(page.getByText("Not scored")).toBeVisible();
  await expect(readout(page).locator(".pitch").first()).toHaveText(/C4\s*Do 1/);
  await expect(readout(page)).toContainText("7 semitones up");
  await answers(page).getByRole("button", { name: "Octave" }).click();
  await expect(readout(page)).toContainText("12 semitones up");
  await expect(readout(page).locator(".pitch").first()).toHaveText(/C4\s*Do 1/);
  await expect(find.result(page)).toHaveCount(0);
  expect(await saved(page)).toBe(before);
  await learn(page).click();
  const piano = page.getByRole("group", { name: "Piano" });
  await expect(piano).toBeVisible();
  await expect(piano.locator(".reference[data-midi]")).toHaveAccessibleName(
    "C4",
  );
  await examples(page).getByRole("button", { name: "Octave" }).click();
  await expect(page.locator(".interval-readout")).toContainText("12 semitones");
  await piano.getByRole("button", { name: "G4", exact: true }).click();
  await expect(find.nowPlaying(page)).toHaveText("Playing: G4");
  await page.keyboard.press("Digit5");
  await expect(page.locator(".interval-readout")).toContainText("7 semitones");
  await page.getByRole("button", { name: "Start quiz" }).click();
  await expect(answers(page).getByRole("button").first()).toBeEnabled();
  await expect(find.keyboard(page)).toHaveCount(0);
  await expect(page.locator(".interval-readout")).toHaveCount(0);
  await expectTotals(page, "0 answered");
  expect(await saved(page)).toBe(before);
  await page.keyboard.press("Digit5");
  await expect(find.rightResult(page)).toContainText("C3 ↑ G3");
  await expect(page.getByText("Not scored")).toHaveCount(0);
  await expect(readout(page).getByRole("button")).toHaveCount(0);
});

test("starting the question during sample loading discards all example cues", async ({
  page,
}) => {
  let resume!: () => void;
  const wait = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route("**/*.mp3", async (route) => {
    await wait;
    await route.continue();
  });
  await page.goto("/intervals");
  await learn(page).click();
  await expect(page.getByText("Loading piano…")).toBeVisible();
  await page.getByRole("button", { name: "Start quiz" }).click();
  await expect(answers(page).getByRole("button").first()).toBeDisabled();
  resume();
  await expect(answers(page).getByRole("button").first()).toBeEnabled();
  await expect(find.keyboard(page)).toHaveCount(0);
  await expectTotals(page, "0 answered");
});

test("a mistake stays marked while comparing and changing labels, then the preference survives a reload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Math.random = () => 0.001;
  });
  await page.goto("/intervals");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  const panel = await openSettings(page);
  await expect(labels(page)).toBeVisible();
  await expect(labels(page).getByRole("radio", { name: "Both" })).toBeChecked();
  await labels(page).getByRole("radio", { name: "Numbers" }).check();
  await page.keyboard.press("Digit8");
  await expect(find.keyboard(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(settingsButton(page)).toBeFocused();
  await answers(page).getByRole("button", { name: "Octave" }).click();
  const before = await saved(page);
  const piano = find.keyboard(page);
  const position = await piano.boundingBox();
  await expect(
    piano.locator("[data-midi].reference"),
  ).toHaveAccessibleDescription("Lower note Do 1");
  const correct = piano.locator("[data-midi].target");
  const mistake = piano.locator("[data-midi].mistake");
  await expect(correct).toHaveAccessibleDescription("Correct answer So 5");
  await expect(mistake).toHaveAccessibleDescription("Your answer Do 8");
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(find.nowPlaying(page)).toContainText("your choice");
  await expect(correct).toBeVisible();
  await expect(mistake).toBeVisible();
  for (const [mode, description] of [
    ["Solfège", "Your answer Do"],
    ["Numbers", "Your answer 8"],
  ] as const) {
    await openSettings(page);
    await labels(page).getByRole("radio", { name: mode }).check();
    await expect(panel).toBeVisible();
    await applySettings(page);
    await expect(settingsButton(page)).toBeFocused();
    await expect(mistake).toHaveAccessibleDescription(description);
    const label = piano.locator(".key-guide.mistake");
    await expect(label.locator(".degree-paper")).toBeVisible();
    await expect(label.locator("text:not(.outcome)")).toHaveText(
      mode === "Numbers" ? "8" : "Do",
    );
    expect(await piano.boundingBox()).toEqual(position);
    expect(await saved(page)).toBe(before);
  }
  await page.reload();
  await openSettings(page);
  await expect(
    labels(page).getByRole("radio", { name: "Numbers" }),
  ).toBeChecked();
  await page.keyboard.press("Escape");
  await expectTotals(page, "1 answered");
});

test("a descending example counts from the lower note and changing settings ends it", async ({
  page,
}) => {
  await page.goto("/intervals");
  const settings = await openSettings(page);
  await settings.getByRole("radio", { name: /Descending/ }).check();
  await applySettings(page);
  await learn(page).click();
  await expect(find.nowPlaying(page)).toContainText("↓");
  await expect(readout(page).locator(".pitch").last()).toHaveText(/C4\s*Do 1/);
  await expect(readout(page)).toContainText("semitones down");
  const root = find.keyboard(page).locator("[data-midi].reference");
  await expect(root).toHaveAccessibleDescription("Lower note Do 1");
  await openSettings(page);
  await settings.getByRole("radio", { name: /Ascending/ }).check();
  await applySettings(page);
  await expect(examples(page)).toHaveCount(0);
  await expect(answers(page).getByRole("button").first()).toBeDisabled();
});

test("keyboard users can replay an example without starting the quiz", async ({
  page,
}) => {
  await page.goto("/intervals");
  await learn(page).focus();
  await page.keyboard.press("Enter");
  const fifth = examples(page).getByRole("button", { name: "Perfect 5th" });
  await expect(fifth).toBeFocused();
  await page.keyboard.press("Space");
  await expect(fifth).toBeFocused();
  await expect(page.getByRole("button", { name: "Start quiz" })).toBeVisible();
  await expectTotals(page, "0 answered");
});

for (const [width, height] of [
  [900, 536],
  [1280, 720],
  [1440, 960],
] as const) {
  test(`desktop keeps a stationary waveform at ${width}×${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/intervals");
    const wave = page.locator(".listening-wave");
    await expect(wave).toBeVisible();
    const example = await wave.boundingBox();
    const bar = find.actionBar(page);
    await bar.getByRole("button", { name: "Play", exact: true }).click();
    const choice = answers(page).getByRole("button").first();
    await expect(choice).toBeEnabled();
    await expect(find.keyboard(page)).toHaveCount(0);
    expect(await wave.boundingBox()).toEqual(example);
    await choice.click();
    await expect(find.keyboard(page)).toBeVisible();
    expect(await wave.boundingBox()).toEqual(example);
    await expect(page.locator(".interval-piano")).toBeInViewport({ ratio: 1 });
    await expect(
      bar.getByRole("button", { name: "Replay", exact: true }),
    ).toHaveCount(0);
    await choice.click();
    await expect(find.nowPlaying(page)).toContainText("Playing: Perfect 5th");
    expect(await wave.boundingBox()).toEqual(example);
  });
}

test("desktop shortcut badges clear the edges of the interval buttons", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 720 });
  await page.addInitScript(() => {
    Math.random = () => 0.001;
  });
  await page.goto("/intervals");
  const bar = find.actionBar(page);
  await bar.getByRole("button", { name: "Play", exact: true }).click();
  const label = answers(page).locator(".answer-label").first();
  const badge = () =>
    label.evaluate((node) => {
      const style = getComputedStyle(node, "::after");
      return {
        visible: style.display !== "none" && style.content !== "none",
        inset: parseFloat(style.right),
      };
    });
  for (const width of [900, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const key = await badge();
    expect(key.visible).toBe(true);
    expect(key.inset).toBeGreaterThanOrEqual(10);
  }
  await answers(page).getByRole("button", { name: "Octave" }).click();
  await expect(find.wrongResult(page)).toBeVisible();

  for (const width of [900, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    // The play icon takes the shortcut’s spot when answers become playable.
    expect((await badge()).visible).toBe(false);
    const icon = answers(page).locator(".play-icon").first();
    await expect(icon).toBeVisible();
    const inset = await icon.evaluate(
      (node) =>
        node.closest("button")!.getBoundingClientRect().right -
        node.getBoundingClientRect().right,
    );
    expect(inset).toBeGreaterThanOrEqual(10);
    for (const button of await bar.getByRole("button").all()) {
      // The key shares the row with the text, including the longer Space key.
      const key = await button.evaluate((element) => {
        const style = getComputedStyle(element, "::after");
        return {
          shown: style.content !== "none",
          position: style.position,
          gap: parseFloat(style.marginLeft),
          overflow: element.scrollWidth - element.clientWidth,
        };
      });
      expect(key.shown).toBe(true);
      expect(key.position).toBe("static");
      expect(key.gap).toBeGreaterThanOrEqual(6);
      expect(key.overflow).toBe(0);
    }
  }
});

for (const width of [390, 1280]) {
  test(`the harmonic preview keeps Start questions at the same height as Play and Replay at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 920 });
    await page.goto("/intervals");
    const settings = await openSettings(page);
    await settings.getByRole("radio", { name: /Harmonic/ }).check();
    await applySettings(page);
    const control = (name: string) =>
      find.actionBar(page).getByRole("button", { name, exact: true });
    const position = (name: string) =>
      control(name).evaluate((el) => el.getBoundingClientRect().y);
    const start = await position("Play");
    await control("Play").click();
    expect(await position("Start questions")).toBeCloseTo(start, 0);
    await control("Start questions").click({ position: { x: 32, y: 20 } });
    await expect(control("Replay")).toBeVisible();
    expect(await position("Replay")).toBeCloseTo(start, 0);
    const status = find.nowPlaying(page);
    await expect(status).toHaveCSS("clip-path", "none");
    const cards = answers(page);
    const before = await cards.boundingBox();
    await cards.getByRole("button").first().click();
    await expect(status).toHaveCSS("clip-path", "inset(50%)");
    expect(await cards.boundingBox()).toEqual(before);
    const piano = await find.keyboard(page).boundingBox();
    await control("Split").click();
    await expect(page.getByRole("status").and(status)).toContainText(
      "· Together",
    );
    expect(await find.keyboard(page).boundingBox()).toEqual(piano);
    expect(await cards.boundingBox()).toEqual(before);
    await control("Next").click();
    await expect(status).toHaveCSS("clip-path", "none");
  });
}

for (const sound of ["melodic", "harmonic"] as const) {
  test(`Minor keeps its entry focus through ${sound} round and map navigation`, async ({
    page,
  }) => {
    await page.addInitScript((sound) => {
      if (!localStorage.getItem("great-ear:intervals")) {
        localStorage.setItem(
          "great-ear:intervals",
          JSON.stringify({
            version: 2,
            settings: { progressive: true, sound },
            progress: {
              major: { [sound]: { step: 7, drill: 0, points: 0, newest: 0 } },
            },
          }),
        );
      }
    }, sound);
    await page.goto("/intervals");
    const panel = await openCourse(page);
    const up = panel.getByRole("button", { name: "Step up" });
    const selected = panel.getByRole("region", { name: "Selected step" });
    const check = async () => {
      await expect(selected).toContainText("Identify the minor 3rd 5 times");
      await expect(selected.getByRole("heading")).toHaveText("Adds Minor 3rd");
      await expect(
        panel.getByRole("button", { name: "Minor step 4, Minor 3rd" }),
      ).toHaveAttribute("aria-pressed", "true");
    };
    await up.click();
    await check();
    await up.click();
    await check();
    const rounds = panel
      .getByRole("group", { name: "Rounds" })
      .getByRole("button");
    await rounds.nth(1).click();
    await check();
    await panel.getByRole("button", { name: /^Minor step 3,/ }).click();
    await expect(selected).toContainText("Step 4 adds Minor 3rd");
    await panel.getByRole("button", { name: /^Minor step 4,/ }).click();
    await check();
    await rounds.nth(2).click();
    await check();
    await panel.getByRole("button", { name: "Practise step 4" }).click();
    await expect
      .poll(
        async () => JSON.parse((await saved(page))!).progress.minor?.[sound],
      )
      .toMatchObject({ step: 4, drill: 2, focus: "3m" });
    await page.reload();
    await openCourse(page);
    await check();
    await expect(rounds.nth(2)).toHaveAttribute("aria-pressed", "true");
  });
}

test("the course previews a review step even when it adds no new interval", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "great-ear:intervals",
      JSON.stringify({
        version: 2,
        settings: { progressive: true },
        progress: {
          chromatic: { melodic: { step: 12, drill: 0, points: 0, newest: 0 } },
          major: { melodic: { step: 5, drill: 5, points: 0, newest: 0 } },
        },
      }),
    );
  });
  await page.goto("/intervals");
  const panel = await openCourse(page);
  await expect(
    panel.getByRole("button", { name: "Major step 6, Review" }),
  ).toBeVisible();
  await expect(
    panel.getByText("Next: step 6 is a review", { exact: true }),
  ).toBeVisible();
  await panel.getByRole("button", { name: "Step up" }).click();
  await expect(
    panel.getByRole("heading", { name: "Review", exact: true }),
  ).toBeVisible();
  await expect(panel).toContainText("Level 2: Minor");
});

for (const digit of ["5", "8"]) {
  test(`keyboard focus follows Replay to Next and back after answering with ${digit}`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Math.random = () => 0.001;
    });
    await page.goto("/intervals");
    const bar = find.actionBar(page);
    const play = bar.getByRole("button", { name: "Play", exact: true });
    await play.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(play).toBeFocused();
    await page.keyboard.press("Enter");
    const replay = bar.getByRole("button", { name: "Replay" });
    await expect(replay).toBeFocused();
    await expect(answers(page).getByRole("button").first()).toBeEnabled();
    await page.keyboard.press(digit);
    await expect(
      digit === "5" ? find.rightResult(page) : find.wrongResult(page),
    ).toBeVisible();
    await expect(bar.getByRole("button", { name: "Next" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(replay).toBeFocused();
    await expect(find.result(page)).toHaveCount(0);
  });
}

test("course progress and settings are reachable from the practice header", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/intervals");
  const points = page.getByRole("button", {
    name: "Your course, 0 of 12 points",
  });
  await expect(points).toHaveAttribute("aria-haspopup", "dialog");
  await points.focus();
  await page.keyboard.press("Enter");
  const course = coursePanel(page);
  await expect(course).toBeVisible();
  const first = course.getByRole("button", {
    name: "Major step 1, Fifth and octave",
  });
  await expect(first).toBeInViewport();
  await expect(first).toHaveAttribute("aria-current", "step");
  const up = course.getByRole("button", { name: "Step up" });
  // Follow the native dialog's tab order, including all step selectors.
  const buttons = await course.getByRole("button").count();
  for (
    let i = 0;
    i <= buttons &&
    !(await up.evaluate((node) => node === document.activeElement));
    i++
  ) {
    await page.keyboard.press("Tab");
  }
  await expect(up).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(
    course.getByRole("button", { name: "Descending" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(points).toBeFocused();
  await expect(course).toBeHidden();
  await expect(find.levelLine(page)).toContainText("Major ascending");
  const settings = await openSettings(page);
  await expect(
    settings.getByRole("radio", { name: "Free", exact: true }),
  ).toBeInViewport();
  await closePanel(page);
  await expect(settingsButton(page)).toBeFocused();
  await expect(learn(page)).toBeInViewport();
});

for (const [width, height] of [
  [320, 568],
  [390, 844],
  [1280, 920],
] as const) {
  test(`opening practice and graded feedback share the same piano and answer positions at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => {
      Math.random = () => 0.001;
    });
    await page.goto("/intervals");
    const keyboard = find.keyboard(page);
    const cards = answers(page);
    const play = find
      .actionBar(page)
      .getByRole("button", { name: "Play", exact: true });
    await expect(learn(page)).toBeInViewport({ ratio: 1 });
    await expect(keyboard).toBeInViewport({ ratio: 1 });
    await expect(play).toBeInViewport({ ratio: 1 });
    await expect(
      keyboard.locator(".key-guide.reference .degree-paper"),
    ).toBeVisible();
    await expect(keyboard.locator(".key-guide.idle-octave text")).toHaveText([
      "Do",
      "8",
    ]);
    await expect(
      keyboard.locator(".key-guide.idle-octave .degree-paper"),
    ).toHaveCount(0);
    const pianoPosition = await keyboard.boundingBox();
    const cardPosition = await cards.boundingBox();
    await keyboard.getByRole("button", { name: "C4", exact: true }).click();
    await expect(find.nowPlaying(page)).toContainText("Playing: C4");
    await expectTotals(page, "0 answered");
    await play.click();
    await expect(cards.getByRole("button").last()).toBeEnabled();
    await expect(keyboard).toHaveCount(0);
    expect(await cards.boundingBox()).toEqual(cardPosition);
    await cards.getByRole("button", { name: "Octave" }).click();
    await expect(
      page.getByText("It was a fifth.", { exact: false }),
    ).toBeInViewport();
    await expect(keyboard).toBeInViewport({ ratio: 1 });
    await expect(page.getByText("Tap any key", { exact: true })).toBeVisible();
    await expect(
      keyboard.locator('.key-guide.target[data-degree="5"] .degree-paper'),
    ).toBeVisible();
    await expect(
      keyboard.locator('.key-guide.mistake[data-degree="1"] .degree-paper'),
    ).toBeVisible();
    expect(await keyboard.boundingBox()).toEqual(pianoPosition);
    expect(await cards.boundingBox()).toEqual(cardPosition);
  });
}

test("a descending replay keeps the upper black key labelled as the lower note sounds", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Math.random = () => 0.99;
    localStorage.setItem(
      "great-ear:intervals",
      JSON.stringify({
        version: 2,
        settings: {
          progressive: false,
          key: { root: "C", octave: 4 },
          mode: "descending",
          intervals: ["9m", "9M"],
        },
      }),
    );
  });
  await page.goto("/intervals");
  await find
    .actionBar(page)
    .getByRole("button", { name: "Play", exact: true })
    .click();
  await answers(page).getByRole("button", { name: "Major 9th" }).click();
  await expect(find.rightResult(page)).toBeVisible();
  const piano = find.keyboard(page);
  await expect(
    piano.locator(".key-guide.target text:not(.outcome)"),
  ).toHaveText(["Re", "9"]);
  await answers(page).getByRole("button", { name: "Minor 9th" }).click();
  await expect(piano.locator('[data-midi="73"].ringing')).toBeVisible();
  await expect(piano.locator('[data-midi="60"].ringing')).toBeVisible();
  await expect(piano.locator('[data-midi="73"].lit')).toBeVisible();
  const upper = piano.locator(".key-guide.on-black");
  await expect(upper.locator("text")).toHaveText(["Ra", "♭9"]);
  await expect(upper.locator(".degree-paper")).toBeVisible();
});

test("the printed label on a black key stays legible throughout playback", async ({
  page,
}) => {
  // B3 to B4 leaves the other option (F♯4) on a dark key.
  await page.addInitScript(() => {
    Math.random = () => 0.99;
  });
  await page.goto("/intervals");
  await find
    .actionBar(page)
    .getByRole("button", { name: "Play", exact: true })
    .click();
  await answers(page).getByRole("button", { name: "Octave" }).click();
  await expect(find.rightResult(page)).toBeVisible();

  const piano = find.keyboard(page);
  const fifth = piano.getByRole("button", { name: "F♯4", exact: true });
  const guide = piano.locator(".key-guide.on-black");
  await expect(guide.locator("text")).toHaveText(["So", "5"]);
  await expect(guide.locator(".degree-paper")).toBeVisible();
  const contrast = () =>
    guide.evaluate((label) => {
      function luminance(color: string) {
        const [r, g, b] = color.match(/\d+/g)!.map((channel) => {
          const c = Number(channel) / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      }
      // The paper covers the ebony key. Include the shading at each gradient stop.
      const paper = label.querySelector(".degree-paper")!;
      const surface = paper.querySelector('rect[fill="var(--paper)"]')!;
      const base = getComputedStyle(surface).fill;
      const backgrounds = [luminance(base)];
      for (const stop of paper.querySelectorAll("stop")) {
        const { stopColor, stopOpacity } = getComputedStyle(stop);
        const tint = stopColor.match(/\d+/g)!;
        const shaded = base
          .match(/\d+/g)!
          .map((channel, i) =>
            Math.round(
              Number(channel) * (1 - Number(stopOpacity)) +
                Number(tint[i]) * Number(stopOpacity),
            ),
          );
        backgrounds.push(luminance(shaded.join(" ")));
      }
      const ratios = Array.from(label.querySelectorAll("text"), (text) => {
        const ink = luminance(getComputedStyle(text).fill);
        return Math.min(
          ...backgrounds.map(
            (bg) => (Math.max(ink, bg) + 0.05) / (Math.min(ink, bg) + 0.05),
          ),
        );
      });
      return ratios.length === 2 ? Math.min(...ratios) : 0;
    });
  expect(await contrast()).toBeGreaterThanOrEqual(4.5);
  await fifth.click();
  await expect(fifth).toHaveClass(/ringing/);
  expect(await contrast()).toBeGreaterThanOrEqual(4.5);
  await expect(fifth).not.toHaveClass(/ringing/);
  expect(await contrast()).toBeGreaterThanOrEqual(4.5);
});

test.describe("later Intervals on a phone", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  for (const [scale, step, count] of [
    ["major", 3, 4],
    ["minor", 6, 7],
    ["chromatic", 11, 12],
  ] as const) {
    test(`shows ${count} names without shorthand and keeps labels still on replay`, async ({
      page,
    }) => {
      await page.addInitScript(
        ({ scale, step }) => {
          Math.random = () => 0.001;
          localStorage.setItem(
            "great-ear:intervals",
            JSON.stringify({
              version: 2,
              settings: { progressive: true, scale, mode: "both" },
              progress: {
                [scale]: { melodic: { step, drill: 2, points: 7, newest: 3 } },
              },
            }),
          );
        },
        { scale, step },
      );
      await page.goto("/intervals");
      await find
        .actionBar(page)
        .getByRole("button", { name: "Play", exact: true })
        .tap();
      const cards = answers(page).getByRole("button");
      await expect(cards).toHaveCount(count);
      await expect(cards.last()).toBeEnabled();
      const labels = answers(page).locator(".answer-label");
      const positions = () =>
        labels.evaluateAll((nodes) =>
          nodes.map((node) => {
            const { x, y, width, height } = node.getBoundingClientRect();
            return [x, y, width, height];
          }),
        );
      await expect(
        answers(page).locator("[data-symbol], .play-icon"),
      ).toHaveCount(0);
      await expect(labels.last()).toHaveText("Octave");
      await expect(labels.last()).toBeInViewport({ ratio: 1 });
      const before = await positions();
      const offsets = await labels.evaluateAll((nodes) =>
        nodes.map((node) => {
          const label = node.getBoundingClientRect();
          const card = node.closest("button")!.getBoundingClientRect();
          return label.x + label.width / 2 - (card.x + card.width / 2);
        }),
      );
      for (const offset of offsets) expect(Math.abs(offset)).toBeLessThan(1);
      await cards.last().tap();
      await expect(find.wrongResult(page)).toBeVisible();
      await expect(page.locator(".reference-hint")).toHaveCount(0);
      await expect(answers(page).locator(".play-icon")).toHaveCount(count);
      await expect(cards.last()).toHaveAccessibleName("Octave");
      await expect(cards.last()).toHaveAccessibleDescription(/incorrect/i);
      await expect(answers(page).locator(".mark")).toHaveCount(2);
      expect(await positions()).toEqual(before);
      await cards.last().tap();
      await expect(find.nowPlaying(page)).toContainText("Playing: Octave");
      expect(await positions()).toEqual(before);
      await expectTotals(page, "1 answered");
    });
  }
});

test.describe("Chromatic on a short phone", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 640 } });
  test("keeps all twelve choices clear of the controls through grading", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Math.random = () => 0.001;
      localStorage.setItem(
        "great-ear:intervals",
        JSON.stringify({
          version: 2,
          settings: { progressive: true, scale: "chromatic" },
          progress: {
            chromatic: {
              melodic: { step: 11, drill: 0, points: 3, newest: 0 },
            },
          },
        }),
      );
    });
    await page.goto("/intervals");
    await find
      .actionBar(page)
      .getByRole("button", { name: "Play", exact: true })
      .tap();
    const cards = answers(page).getByRole("button");
    await expect(cards).toHaveCount(12);
    await expect(cards.first()).toBeEnabled();
    const check = async () => {
      const row = (await answers(page).boundingBox())!;
      const bar = (await find.actionBar(page).boundingBox())!;
      expect(row.y).toBeGreaterThanOrEqual(0);
      expect(row.y + row.height).toBeLessThanOrEqual(bar.y);
      return row;
    };
    const before = await check();
    await cards.nth(3).tap();
    await expect(find.wrongResult(page)).toBeVisible();
    expect(await check()).toEqual(before);
    const label = cards.nth(3).locator(".answer-label");
    const mark = cards.nth(3).locator(".mark");
    const play = cards.nth(3).locator(".play-icon");
    const text = (await label.boundingBox())!;
    const left = (await mark.boundingBox())!;
    expect(text.x - left.x - left.width).toBeGreaterThanOrEqual(4);
    expect(
      (await play.boundingBox())!.x - text.x - text.width,
    ).toBeGreaterThanOrEqual(4);
  });
});
