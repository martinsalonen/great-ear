import { describe, expect, it } from "vitest";
import { DEGREE_SCALES, MIN_DEGREES, SCALE_DEGREES } from "../core/degrees";
import { MAX_COLUMNS, answerColumns } from "./answerLayout";

/** The rows a number of answers makes: 7 is [4, 3]. */
function rows(answers: number): number[] {
  const columns = answerColumns(answers);
  const sizes: number[] = [];
  for (let left = answers; left > 0; left -= columns) {
    sizes.push(Math.min(columns, left));
  }
  return sizes;
}

describe("answerColumns", () => {
  it("keeps a few answers in one row", () => {
    expect(rows(2)).toEqual([2]);
    expect(rows(3)).toEqual([3]);
    expect(rows(4)).toEqual([4]);
  });

  it("evens out the rows instead of leaving one tile alone", () => {
    expect(rows(5)).toEqual([3, 2]);
    expect(rows(6)).toEqual([3, 3]);
    expect(rows(7)).toEqual([4, 3]);
    expect(rows(8)).toEqual([4, 4]);
    expect(rows(9)).toEqual([3, 3, 3]);
    expect(rows(12)).toEqual([4, 4, 4]);
  });

  it("never has more than four in a row, or a last row under half full", () => {
    const most = Math.max(...DEGREE_SCALES.map((s) => SCALE_DEGREES[s].length));
    for (let answers = MIN_DEGREES; answers <= most; answers++) {
      const sizes = rows(answers);
      expect(Math.max(...sizes)).toBeLessThanOrEqual(MAX_COLUMNS);
      expect((sizes.at(-1) ?? 0) * 2).toBeGreaterThanOrEqual(sizes[0] ?? 0);
    }
  });

  it("copes with nothing to show", () => {
    expect(answerColumns(0)).toBe(1);
  });
});
