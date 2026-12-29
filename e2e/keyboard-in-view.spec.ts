import type { Page } from "@playwright/test";
import { expect, test } from "./clock";
import * as find from "./find";
import { closePanel, openSettings, settingsPanel } from "./interval-panels";

/**
 * After an answer the keyboard sits above the listening tools (#29).
 * For Intervals it's in the display above the choices. The bar is taller then, so these check that
 * the result and every answer can still be read and reached, on small
 * phones and with larger text. Chromatic practice has the most answers, and
 * a wrong answer the most buttons and the longest result; in Chords,
 * sevenths have the most answers and the longest names (#23).
 */
const SAVES = {
  intervals: [
    "great-ear:intervals",
    {
      version: 1,
      // From E♭4 every time, so the root, which is lit, is a black key.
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
  chords: [
    "great-ear:chords",
    {
      version: 1,
      settings: {
        group: "sevenths",
        sound: "broken",
        inversions: [0, 1, 2, 3],
      },
      progressive: false,
    },
  ],
} as const;

/** How many answers each save offers. */
const ANSWERS = { intervals: 12, degrees: 12, chords: 5 } as const;

const SCREENS = [
  { width: 360, height: 640, text: 16 },
  { width: 360, height: 760, text: 20 },
  { width: 390, height: 844, text: 20 },
] as const;

/** Opens the exercise with the save and text size, and answers wrongly. */
async function answerWrongly(
  page: Page,
  exercise: keyof typeof SAVES,
  text: number,
): Promise<void> {
  const [key, save] = SAVES[exercise];
  await page.addInitScript(
    ({ key, save, text }) => {
      localStorage.setItem(key, JSON.stringify(save));
      document.addEventListener("DOMContentLoaded", () => {
        document.documentElement.style.fontSize = `${text}px`;
      });
    },
    { key, save, text },
  );
  await page.goto(`/#/${exercise}`);
  if (exercise === "degrees") {
    await find.wrongDegree(page);
    await expect(
      page.getByRole("group", { name: "Resolutions" }).getByRole("button"),
    ).toHaveCount(ANSWERS[exercise]);
    return;
  }
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  // Every answer in the group, as chromatic practice offers them all.
  expect(await answers.count()).toBe(ANSWERS[exercise]);
  await page
    .getByRole("button", {
      name: exercise === "chords" ? "Start quiz" : /^Play/,
    })
    .click();
  await expect(async () => {
    const next = page.getByRole("button", { name: /^Next/ });
    if (await next.isVisible()) await next.click();
    await expect(answers.first()).toBeEnabled();
    await answers.first().click({ timeout: 1000 });
    await expect(find.result(page)).toBeVisible({ timeout: 1000 });
    expect(await find.wrongResult(page).isVisible()).toBe(true);
  }).toPass({ intervals: [0] });
}

/**
 * The bar's own buttons, such as Replay, Compare and Next: not the piano's
 * keys, which are buttons too once they can be played (#31).
 */
function barButtons(page: Page) {
  return find.actionBar(page).locator("button");
}

/** The top of the bar's first row of buttons, on the screen. */
async function buttonsTop(page: Page): Promise<number> {
  const box = await barButtons(page).first().boundingBox();
  return box?.y ?? NaN;
}

for (const exercise of ["intervals", "degrees", "chords"] as const) {
  for (const { width, height, text } of SCREENS) {
    test(`${exercise}: the keyboard is in view after an answer, ${width}×${height}, ${text} px text (#29)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await answerWrongly(page, exercise, text);
      await page.evaluate(() => window.scrollTo(0, 0));

      // The whole keyboard is on the screen, above the bar's buttons.
      const keyboard = find.keyboard(page);
      await expect(keyboard).toBeInViewport({ ratio: 1 });
      const keys = await keyboard.boundingBox();
      expect((keys?.y ?? NaN) + (keys?.height ?? NaN)).toBeLessThanOrEqual(
        await buttonsTop(page),
      );

      // The result and every answer can be scrolled clear of the bar.
      const bar = find.actionBar(page);
      const targets = [
        exercise === "degrees"
          ? find.resultSlot(page)
          : exercise === "intervals"
            ? page.locator(".verdict")
            : find.resultSlot(page),
        ...(await page
          .getByRole("group", {
            name: exercise === "degrees" ? "Resolutions" : "Answers",
          })
          .getByRole("button")
          .all()),
      ];
      for (const target of targets) {
        await target.evaluate((element) =>
          element.scrollIntoView({ block: "start" }),
        );
        const box = await target.boundingBox();
        const barTop = (await bar.boundingBox())?.y ?? NaN;
        const label = await target.innerText();
        // Within a pixel, here and below, as positions can be a fraction of
        // one and the page scrolls by whole ones.
        expect(box?.y, label).toBeGreaterThanOrEqual(-1);
        expect(
          (box?.y ?? NaN) + (box?.height ?? NaN),
          `${label}, scrolled to ${await page.evaluate(() => scrollY)}`,
        ).toBeLessThanOrEqual(barTop + 1);
      }

      // Tab and Shift+Tab through the answers: each one focused is shown
      // above the bar, not under it.
      const answers = page
        .getByRole("group", {
          name: exercise === "degrees" ? "Resolutions" : "Answers",
        })
        .getByRole("button");
      const count = await answers.count();
      // From nothing focused, as answering left the answer clicked focused.
      await page.evaluate(() => {
        (document.activeElement as HTMLElement | null)?.blur();
        window.scrollTo(0, 0);
      });
      await answers.first().focus();
      const clear = async (step: string) => {
        const focused = page.locator(":focus");
        const box = await focused.boundingBox();
        const barTop = (await bar.boundingBox())?.y ?? NaN;
        const name = `${await focused.innerText()} (${step})`;
        expect(box?.y, name).toBeGreaterThanOrEqual(-1);
        expect(
          (box?.y ?? NaN) + (box?.height ?? NaN),
          name,
        ).toBeLessThanOrEqual(barTop + 1);
      };
      await clear("first");
      for (let i = 1; i < count; i++) {
        await page.keyboard.press("Tab");
        await clear("Tab");
      }
      for (let i = 1; i < count; i++) {
        await page.keyboard.press("Shift+Tab");
        await clear("Shift+Tab");
      }
    });
  }
}

for (const exercise of ["intervals", "chords"] as const) {
  test(`${exercise}: the line under the keyboard never moves the keys or buttons (#29)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    await answerWrongly(page, exercise, 20);
    await page.evaluate(() => window.scrollTo(0, 0));
    const where = () =>
      page.evaluate(() =>
        [".keyboard", ".action-bar button, .ch-controls button"].map(
          (selector) =>
            Math.round(
              document.querySelector(selector)?.getBoundingClientRect().y ??
                NaN,
            ),
        ),
      );
    const before = await where();
    const nowPlaying = page
      .getByRole("status")
      .filter({ hasText: /^Playing: / });
    await page.getByRole("button", { name: "Compare" }).click();
    // The longest it says: your choice, with its notes.
    await expect(nowPlaying).toHaveText(/, your choice$/);
    expect(await where()).toEqual(before);
    await expect(nowPlaying).toHaveText(/, the one asked$/, { timeout: 5_000 });
    expect(await where()).toEqual(before);
    await expect(nowPlaying).toBeHidden({ timeout: 10_000 });
    expect(await where()).toEqual(before);
  });
}

test("each key's area is at least 24 px, and taps land on the key under them (#29)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await answerWrongly(page, "intervals", 20);
  const keyboard = find.keyboard(page);
  const keys = await keyboard.evaluate((svg) => {
    const box = (element: Element | null) => {
      const r = element?.getBoundingClientRect();
      return {
        left: r?.left ?? NaN,
        right: r?.right ?? NaN,
        top: r?.top ?? NaN,
        bottom: r?.bottom ?? NaN,
      };
    };
    const blackBottom =
      svg.querySelector(".black rect")?.getBoundingClientRect().bottom ?? NaN;
    return [...svg.querySelectorAll<SVGGElement>("[data-midi]")].map((g) => ({
      midi: Number(g.dataset.midi),
      black: g.classList.contains("black"),
      // A black key's area is its hit area; a white key's, its part below
      // the black keys.
      area: g.classList.contains("black")
        ? box(g.querySelector(".hit"))
        : { ...box(g.querySelector("rect")), top: blackBottom },
    }));
  });
  expect(keys.filter((key) => key.black).length).toBeGreaterThan(0);

  // Every dot and name is on its own key, the root's included: below the
  // black keys on a white key.
  const inside = await keyboard.locator("[data-midi]").evaluateAll((all) =>
    all.flatMap((g) => {
      const key = g.querySelector("rect")?.getBoundingClientRect();
      return [...g.querySelectorAll(".mark, text")].map((part) => {
        const box = part.getBoundingClientRect();
        return {
          part: `${part.tagName} on ${(g as SVGGElement).dataset.midi}`,
          inside:
            !!key &&
            box.left >= key.left &&
            box.right <= key.right &&
            box.top >= key.top &&
            box.bottom <= key.bottom,
        };
      });
    }),
  );
  expect(inside.length).toBeGreaterThanOrEqual(3);
  for (const { part, inside: isInside } of inside) {
    expect(isInside, part).toBe(true);
  }

  // A black key's area is never seen, so never over its name or dot, lit
  // or not. The root, E♭, is lit.
  const hits = await keyboard.locator(".black").evaluateAll((all) =>
    all.map((g) => {
      const style = getComputedStyle(g.querySelector(".hit") as Element);
      return {
        lit: g.classList.contains("lit"),
        fill: style.fill,
        stroke: style.stroke,
      };
    }),
  );
  expect(hits.some((hit) => hit.lit)).toBe(true);
  expect(hits.some((hit) => !hit.lit)).toBe(true);
  for (const hit of hits) {
    expect(hit).toEqual({
      lit: hit.lit,
      fill: "rgba(0, 0, 0, 0)",
      stroke: "none",
    });
  }

  /** The key at a point on the screen, by its MIDI number. */
  const keyAt = (x: number, y: number) =>
    page.evaluate(
      ([x, y]) =>
        Number(
          (
            document
              .elementFromPoint(x, y)
              ?.closest("[data-midi]") as SVGGElement | null
          )?.dataset.midi,
        ),
      [x, y] as const,
    );

  for (const { midi, area } of keys) {
    expect(area.right - area.left, `width of ${midi}`).toBeGreaterThanOrEqual(
      24,
    );
    expect(area.bottom - area.top, `height of ${midi}`).toBeGreaterThanOrEqual(
      24,
    );
    // Its middle, and 1 px inside each side, are that key, not a
    // neighbour's.
    const middleY = (area.top + area.bottom) / 2;
    expect(await keyAt((area.left + area.right) / 2, middleY)).toBe(midi);
    expect(await keyAt(area.left + 1, middleY)).toBe(midi);
    expect(await keyAt(area.right - 1, middleY)).toBe(midi);
  }
});

/** Opens the exercise with the save and text size, and plays the question. */
async function playQuestion(
  page: Page,
  exercise: keyof typeof SAVES,
  text: number,
): Promise<void> {
  const [key, save] = SAVES[exercise];
  await page.addInitScript(
    ({ key, save, text }) => {
      localStorage.setItem(key, JSON.stringify(save));
      document.addEventListener("DOMContentLoaded", () => {
        document.documentElement.style.fontSize = `${text}px`;
      });
    },
    { key, save, text },
  );
  await page.goto(`/#/${exercise}`);
  await page
    .getByRole("button", {
      name: exercise === "chords" ? "Start quiz" : /^Play/,
    })
    .click();
  if (exercise === "degrees") return find.awaitDegrees(page);
  await expect(
    page.getByRole("group", { name: "Answers" }).getByRole("button").first(),
  ).toBeEnabled();
}

for (const exercise of ["intervals", "degrees", "chords"] as const) {
  test(`${exercise}: an answer given with Enter stays in view as the keyboard comes (#29)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    await playQuestion(page, exercise, 20);
    // The last answer, reached with the keyboard, then Enter.
    const last =
      exercise === "degrees"
        ? find.degreeKeys(page).last()
        : page
            .getByRole("group", { name: "Answers" })
            .getByRole("button")
            .last();
    await last.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(last).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(find.result(page)).toBeVisible();
    await expect(find.keyboard(page)).toBeVisible();
    await expect(last).toBeFocused();
    // Once the bar has grown, the answer is above it.
    await expect(async () => {
      const box = await last.boundingBox();
      const barTop = (await find.actionBar(page).boundingBox())?.y ?? NaN;
      expect((box?.y ?? NaN) + (box?.height ?? NaN)).toBeLessThanOrEqual(
        barTop + 1,
      );
      expect(box?.y).toBeGreaterThanOrEqual(-1);
    }).toPass({ timeout: 2_000 });
  });

  for (const settings of ["open", "folded"] as const) {
    test(`${exercise}: on a phone on its side with the settings ${settings}, the bar stays in the page (#29)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 760, height: 360 });
      // Old Intervals saves may still have the inline settings preference.
      await page.addInitScript(
        ([key, open]) => localStorage.setItem(key, open),
        [
          exercise === "intervals"
            ? "great-ear:settings-left-open"
            : `great-ear:${exercise}-settings-left-open`,
          String(settings === "open"),
        ] as const,
      );
      await answerWrongly(page, exercise, 20);
      {
        // The modal covers the controls while open. Dismissing it restores
        // the same answered question, ready for keyboard navigation.
        if (settings === "open") {
          const panel = await openSettings(page);
          await expect(panel).toBeInViewport({ ratio: 1 });
          await closePanel(page);
        }
        await expect(settingsPanel(page)).toBeHidden();
        await expect(find.wrongResult(page)).toBeVisible();
      }
      const bar = find.actionBar(page);
      // Not at the bottom of the screen, where it would cover almost all of
      // it.
      expect(
        await bar.evaluate((element) => getComputedStyle(element).position),
      ).toBe("static");
      // The keyboard and its buttons fit on the screen together: all of
      // them, but for a fraction of a pixel, as the page scrolls by whole
      // ones.
      await find
        .keyboard(page)
        .evaluate((element) => element.scrollIntoView({ block: "start" }));
      await expect(find.keyboard(page)).toBeInViewport({ ratio: 0.99 });
      await expect(barButtons(page).first()).toBeInViewport({ ratio: 1 });
      // Every answer, reached with Tab, is on the screen and clear of the
      // bar. With the settings folded, the page's height can leave a
      // fraction of a pixel of one off the screen, as with the keyboard.
      const answers = page
        .getByRole("group", {
          name: exercise === "degrees" ? "Resolutions" : "Answers",
        })
        .getByRole("button");
      await page.evaluate(() => {
        (document.activeElement as HTMLElement | null)?.blur();
        window.scrollTo(0, 0);
      });
      await answers.first().focus();
      for (let i = 0; i < (await answers.count()); i++) {
        if (i > 0) await page.keyboard.press("Tab");
        const focused = page.locator(":focus");
        await expect(focused).toBeInViewport({
          ratio: settings === "open" ? 1 : 0.99,
        });
        const box = await focused.boundingBox();
        const barTop = (await bar.boundingBox())?.y ?? NaN;
        expect((box?.y ?? NaN) + (box?.height ?? NaN)).toBeLessThanOrEqual(
          barTop + 1,
        );
      }
    });
  }
}

test("progressions: on a phone on its side, Play stays at the bottom of the screen", async ({
  page,
}) => {
  // It has no keyboard: its bar stays at the bottom of the screen, with
  // Play on it, however short the screen (#29's review).
  await page.setViewportSize({ width: 760, height: 360 });
  await page.goto("/#/progressions");
  const bar = find.actionBar(page);
  expect(
    await bar.evaluate((element) => getComputedStyle(element).position),
  ).toBe("sticky");
  await expect(
    bar
      .getByRole("button", {
        name: /^Play/,
      })
      .first(),
  ).toBeInViewport({ ratio: 1 });
});
