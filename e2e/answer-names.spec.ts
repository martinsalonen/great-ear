import type { Page } from "@playwright/test";
import { expect, test } from "./clock";
import * as find from "./find";
import { applySettings, openSettings } from "./interval-panels";

// Answer with a long name so it gets a mark whether it's right or wrong.
// The progression marks are on the slots, separate from the answer buttons.
const groups = [
  // exercise, group, number of answers, key
  ["intervals", "chromatic", 14, "8"],
  ["chords", "Triads", 4, "4"],
  ["chords", "Sevenths", 5, "4"],
  ["chords", "more7", 4, "4"],
  ["chords", "sus", 2, "1"],
  ["chords", "sixths", 2, "1"],
  ["degrees", "chromatic", 12, "t"],
  ["degrees", "lydian", 7, "t"],
  ["progressions", "Minor", 7, "7"],
] as const;

async function chooseGroup(page: Page, exercise: string, group: string) {
  await page.goto(`/${exercise}`);
  if (exercise === "intervals") {
    const settings = await openSettings(page);
    await settings.getByRole("radio", { name: "Free", exact: true }).check();
    await settings
      .getByRole("radio", { name: "Chromatic", exact: true })
      .check();
    await settings
      .getByRole("button", { name: "Select all", exact: true })
      .click();
    for (const name of ["Minor 9th", "Major 9th"]) {
      const ninth = settings.getByRole("button", { name });
      if ((await ninth.getAttribute("aria-pressed")) !== "true")
        await ninth.click();
      await expect(ninth).toHaveAttribute("aria-pressed", "true");
    }
    await applySettings(page);
    return;
  }
  if (exercise === "degrees") {
    const panel = await openSettings(page);
    await panel.getByRole("radio", { name: "Free" }).check();
    if (group === "chromatic")
      await panel.getByRole("radio", { name: "Chromatic" }).check();
    else
      await panel
        .getByRole("combobox", { name: "More scales" })
        .selectOption(group);
    for (const chip of await panel
      .getByRole("group", { name: "Practise" })
      .getByRole("button")
      .all())
      if ((await chip.getAttribute("aria-pressed")) === "false")
        await chip.click();
    await applySettings(page);
    return;
  }
  await openSettings(page);
  await page.getByRole("radio", { name: "Free" }).check();
  if (group === "Minor" || group === "Sevenths" || group === "Triads") {
    await page.getByRole("radio", { name: group, exact: true }).check();
  } else {
    await page
      .getByRole("combobox", { name: "More chords" })
      .selectOption(group);
  }

  if (group === "Triads") {
    const chips = page
      .getByRole("group", { name: "Practise" })
      .getByRole("checkbox");
    for (const chip of await chips.all()) {
      if (!(await chip.isChecked())) await chip.check();
    }
  }
  await applySettings(page);
}

// A long word can spill out of the label even when the button and the
// page fit. Measure the text on each line, leaving out the SVG play icon.
async function collisions(page: Page) {
  if (await page.locator(".degree-board").count()) {
    return page.locator(".degree-stage").evaluate((root) => {
      const issues: string[] = [];
      const bounds = [
        ...root.querySelectorAll("[data-midi] rect:first-child"),
      ].map((r) => r.getBoundingClientRect());
      for (const label of root.querySelectorAll(".key-guide")) {
        const texts = [...label.querySelectorAll("text")].map((t) =>
          t.getBoundingClientRect(),
        );
        for (const rect of texts) {
          const center = rect.x + rect.width / 2;
          const key = bounds.find(
            (k) => Math.abs(k.x + k.width / 2 - center) < 1,
          );
          if (!key || rect.width > key.width + 1)
            issues.push(label.textContent ?? "");
        }
        for (const [i, t] of texts.entries())
          if (i && texts[i - 1]!.bottom > t.top + 1)
            issues.push("overlap " + label.textContent);
      }
      for (const tile of root.querySelectorAll(".ear-grid button"))
        if (tile.scrollWidth > tile.clientWidth + 1)
          issues.push(tile.textContent ?? "");
      return issues;
    });
  }
  return page.getByRole("group", { name: "Answers" }).evaluate((group) => {
    // The shortcut is a CSS pseudo-element, with no getBoundingClientRect.
    // Measure a copy with the same size and position.
    function shortcutBox(label: HTMLElement) {
      const key = getComputedStyle(label, "::after");
      if (key.content === "none" || key.display === "none") return;
      const copy = document.createElement("span");
      for (const prop of [
        "position",
        "top",
        "right",
        "transform",
        "width",
        "height",
        "padding",
        "border",
      ]) {
        copy.style.setProperty(prop, key.getPropertyValue(prop));
      }
      label.append(copy);
      const rect = copy.getBoundingClientRect();
      copy.remove();
      return rect;
    }

    const problems: string[] = [];
    for (const button of group.querySelectorAll("button")) {
      const label = button.querySelector<HTMLElement>(
        ".answer-label, .ch-quality, .progression-card",
      )!;
      const box = button.getBoundingClientRect();
      const obstacles = {
        "play icon": button
          .querySelector(".play-icon")
          ?.getBoundingClientRect(),
        mark: button
          .querySelector(".mark, .ch-status")
          ?.getBoundingClientRect(),
        shortcut:
          button.querySelector("kbd")?.getBoundingClientRect() ??
          shortcutBox(label),
      };
      const text = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      while (text.nextNode()) {
        if (!text.currentNode.textContent?.trim()) continue;
        range.selectNodeContents(text.currentNode);
        for (const line of range.getClientRects()) {
          if (
            line.left < box.left ||
            line.right > box.right ||
            line.top < box.top ||
            line.bottom > box.bottom
          ) {
            problems.push(`${label.textContent} outside button`);
          }
          for (const [name, rect] of Object.entries(obstacles)) {
            if (
              rect &&
              line.right > rect.left &&
              line.left < rect.right &&
              line.bottom > rect.top &&
              line.top < rect.bottom
            ) {
              problems.push(`${label.textContent} overlaps ${name}`);
            }
          }
        }
      }
    }
    return problems;
  });
}

for (const touch of [true, false]) {
  test.describe(touch ? "touch" : "mouse", () => {
    test.use({ isMobile: touch, hasTouch: touch });

    for (const [exercise, group, count, key] of groups) {
      test(`${exercise} ${group} names fit with larger text (#77)`, async ({
        page,
      }) => {
        // Keep the interval question repeatable so Octave is wrong and Compare is available.
        if (exercise === "intervals") {
          await page.addInitScript(() => {
            let seed = 161;
            Math.random = () => {
              seed = (seed * 1664525 + 1013904223) % 2 ** 32;
              return seed / 2 ** 32;
            };
          });
        }
        await chooseGroup(page, exercise, group);
        const answers =
          exercise === "degrees"
            ? find.degreeKeys(page)
            : page.getByRole("group", { name: "Answers" }).getByRole("button");
        await expect(answers).toHaveCount(
          exercise === "degrees" ? count + 1 : count,
        );

        // Chrome's text setting scales media queries too (#77).
        const cdp = await page.context().newCDPSession(page);
        async function check(state: string) {
          const sizes: [number, number][] = [
            [412, 20],
            [320, 20],
            [360, 24],
            [320, 24],
          ];
          // Desktop Intervals shares the row with the piano from 900px.
          if ((exercise === "intervals" || exercise === "chords") && !touch)
            sizes.unshift([900, 24], [1280, 20]);
          for (const [width, standard] of sizes) {
            await page.setViewportSize({ width, height: 760 });
            await cdp.send("Page.setFontSizes", { fontSizes: { standard } });
            await expect(page.locator("html")).toHaveCSS(
              "font-size",
              standard + "px",
            );
            expect
              .soft(
                await collisions(page),
                `${state}, ${width}px, ${standard}px text`,
              )
              .toEqual([]);
          }
        }

        await check("before");
        await find
          .actionBar(page)
          .getByRole("button", { name: /^(Play|Start quiz)/ })
          .click();
        if (exercise === "degrees") await find.awaitDegrees(page);
        if (exercise === "progressions")
          await expect(
            page.getByRole("button", { name: "Replay", exact: true }),
          ).toBeVisible();
        await expect(answers.first()).toBeEnabled({ timeout: 15000 });
        await page.keyboard.press(key);
        if (exercise === "progressions") await page.keyboard.press(key);
        await expect(find.result(page)).toBeVisible();
        if (exercise === "intervals") {
          await expect(answers.locator(".play-icon")).toHaveCount(count);
          await expect(answers.locator(".play-icon").last()).toBeVisible();
        }
        if (exercise === "degrees")
          await expect(page.locator(".ear-grid button")).toHaveCount(count);
        if (exercise === "progressions")
          await page.getByRole("button", { name: "Hear cards" }).click();
        await check("after");

        if (touch && exercise === "intervals") {
          await page.keyboard.press("t");
          await expect(page.locator(".answer.sounding")).toHaveText(/Tritone/);
          expect(await collisions(page)).toEqual([]);
          await page.getByRole("button", { name: "Compare" }).click();
          await expect(page.locator(".answer.sounding")).toHaveText(/Octave/);
          expect(await collisions(page)).toEqual([]);
        }
      });
    }
  });
}
