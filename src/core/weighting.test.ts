import { describe, expect, it } from "vitest";
import {
  CONFUSED_WEIGHT,
  HISTORY,
  MAX_WEIGHT,
  recordInHistory,
  weightOf,
  type History,
} from "./weighting";
import type { Degree } from "./degrees";

/** A history of the given answers, each [asked, chosen], ascending. */
function answered(...answers: [string, string][]): History {
  let history: History = {};
  for (const [asked, chosen] of answers) {
    history = recordInHistory(
      history,
      "ascending",
      asked as "4P",
      chosen as "4P",
    );
  }
  return history;
}

describe("recordInHistory", () => {
  it("keeps what was picked, per way and interval asked, oldest first", () => {
    const history = answered(["4P", "4P"], ["4P", "5P"], ["3M", "3M"]);
    expect(history).toEqual({
      ascending: { "4P": ["4P", "5P"], "3M": ["3M"] },
    });
  });

  it(`keeps only the last ${HISTORY}`, () => {
    const many = Array.from(
      { length: HISTORY + 3 },
      (_, i) => ["4P", i < 3 ? "5P" : "4P"] as [string, string],
    );
    const kept = answered(...many).ascending?.["4P"];
    expect(kept).toHaveLength(HISTORY);
    // The three wrong ones were the oldest, so they're gone.
    expect(kept?.every((chosen) => chosen === "4P")).toBe(true);
  });
});

describe("weightOf", () => {
  it("is 1 with no recent mistakes", () => {
    expect(weightOf({}, "ascending", "4P")).toBe(1);
    expect(weightOf(answered(["4P", "4P"]), "ascending", "4P")).toBe(1);
  });

  it("grows by 1 with each recent mistake on it", () => {
    const history = answered(["4P", "5P"], ["4P", "3M"], ["4P", "4P"]);
    expect(weightOf(history, "ascending", "4P")).toBe(3);
  });

  it("grows by half for each time it was picked by mistake", () => {
    const history = answered(["4P", "5P"], ["3M", "5P"]);
    expect(weightOf(history, "ascending", "5P")).toBe(1 + 2 * CONFUSED_WEIGHT);
    // The 4th, asked and missed, gets a whole mistake.
    expect(weightOf(history, "ascending", "4P")).toBe(2);
    // An interval not involved stays at 1.
    expect(weightOf(history, "ascending", "8P")).toBe(1);
  });

  it(`stops at ${MAX_WEIGHT}`, () => {
    const history = answered(
      ...Array.from({ length: 8 }, () => ["4P", "5P"] as [string, string]),
    );
    expect(weightOf(history, "ascending", "4P")).toBe(MAX_WEIGHT);
    expect(weightOf(history, "ascending", "5P")).toBe(MAX_WEIGHT);
  });

  it("keeps each way apart", () => {
    const history = answered(["4P", "5P"]);
    expect(weightOf(history, "descending", "4P")).toBe(1);
    expect(weightOf(history, "harmonic", "4P")).toBe(1);
  });
});

describe("for scale degrees (#156)", () => {
  it("weighs degrees, numbered or not, as it does intervals", () => {
    let history: History<"degrees", Degree> = {};
    history = recordInHistory(history, "degrees", 4, 3);
    history = recordInHistory(history, "degrees", "b3", 3);
    history = recordInHistory(history, "degrees", 4, 4);
    expect(weightOf(history, "degrees", 4)).toBe(2);
    expect(weightOf(history, "degrees", 3)).toBe(2);
    expect(weightOf(history, "degrees", "b3")).toBe(2);
    expect(weightOf(history, "degrees", 5)).toBe(1);
  });
});
