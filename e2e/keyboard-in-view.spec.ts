import { expect, test, type Page } from "@playwright/test";
import * as find from "./find";

/**
 * After an answer the keyboard joins the button bar, so it's in view next
 * to Replay and Compare (#29). The bar is taller then, so these check that
 * the result and every answer can still be read and reached, on small
 * phones and with larger text. Chromatic practice has the most answers, and
 * a wrong answer the most buttons and the longest result.
 */
const SAVES = {
  intervals: [
    "ear-trainer:intervals",
    { version: 1, settings: { progressive: false, scale: "chromatic" } },
  ],
  degrees: [
    "ear-trainer:degrees",
    {
      version: 1,
      settings: {
        scale: "chromatic",
        degrees: [1, "b2", 2, "b3", 3, 4, "#4", "b5", 5, "b6", 6, "b7", 7],
      },
      progressive: false,
    },
  ],
} as const;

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
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  // Every answer in the group, as chromatic practice offers them all.
  expect(await answers.count()).toBe(12);
  await page.getByRole("button", { name: /^Play/ }).click();
  await expect(async () => {
    const next = page.getByRole("button", { name: /^Next/ });
    if (await next.isVisible()) await next.click();
    await answers.first().click({ timeout: 1000 });
    await expect(find.wrongResult(page)).toBeVisible({ timeout: 1000 });
  }).toPass({ intervals: [0] });
}

/** The top of the bar's first row of buttons, on the screen. */
async function buttonsTop(page: Page): Promise<number> {
  const box = await find
    .actionBar(page)
    .getByRole("button")
    .first()
    .boundingBox();
  return box?.y ?? NaN;
}

for (const exercise of ["intervals", "degrees"] as const) {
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
        find.result(page),
        ...(await page
          .getByRole("group", { name: "Answers" })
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
        // Within a pixel, as positions can be a fraction of one.
        expect(box?.y, label).toBeGreaterThanOrEqual(-1);
        expect(
          (box?.y ?? NaN) + (box?.height ?? NaN),
          `${label}, scrolled to ${await page.evaluate(() => scrollY)}`,
        ).toBeLessThanOrEqual(barTop);
      }
    });
  }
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
