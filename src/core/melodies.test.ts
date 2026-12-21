import { describe, expect, it } from "vitest";
import {
  generateMelody,
  hitsTarget,
  melodyChoices,
  melodyProbabilities,
  melodyStep,
  MELODY_STEPS,
  type MelodyHistory,
  type MelodyStep,
  type Tune,
} from "./melodies";

const empty: MelodyHistory = { missed: new Set(), recent: [] };

/** Equally long beginnings ending on the same note, repeated or not,
 * have the same number of legal continuations. Visit each state once. */
function countTunes(step: MelodyStep, length: number) {
  const counts = new Map<string, number>();
  const endings = new Set<number>();
  function walk(before: Tune): number {
    if (before.length === length) {
      endings.add(before.at(-1) ?? 0);
      return 1;
    }
    const key = [
      before.length,
      before.at(-1),
      before.at(-1) === before.at(-2),
    ].join();
    const known = counts.get(key);
    if (known !== undefined) return known;
    const choices = melodyChoices(step, before);
    if (before.length || step.starts.length > 1)
      expect(new Set(choices).size).toBeGreaterThanOrEqual(2);
    const count = choices.reduce<number>(
      (sum, d) => sum + walk([...before, d]),
      0,
    );
    counts.set(key, count);
    return count;
  }
  const count = walk([]);
  expect(endings).toEqual(new Set(step.degrees));
  return count;
}

describe("Major melodies", () => {
  it.each([
    [1, 4, 22],
    [2, 4, 44],
    [3, 4, 77],
    [4, 5, 558],
    [5, 5, 848],
    [6, 5, 1544],
    [7, 5, 2088],
    [8, 6, 14115],
    [9, 7, 406014],
    [9, 8, 2479416],
  ])(
    "step %i has two choices at every answered place in %i notes",
    (step, length, count) => {
      expect(countTunes(melodyStep(step), length)).toBe(count);
    },
  );

  it("keeps introductions playable and demonstrates each target", () => {
    for (const step of MELODY_STEPS) {
      for (const phrase of step.examples) {
        phrase.forEach((d, i) =>
          expect(melodyChoices(step, phrase.slice(0, i))).toContain(d),
        );
      }
      if (step.target !== null)
        expect(
          step.examples.some((tune) =>
            tune.some((d, i) => hitsTarget(step.target, tune[i - 1], d)),
          ),
        ).toBe(true);
    }
  });

  it("adds upper do before la and ti, with the tonic chord leaps first", () => {
    expect(melodyChoices(melodyStep(1), [])).toEqual([1]);
    expect(melodyChoices(melodyStep(4), [1, 1])).toEqual([2, 3]);
    expect(melodyChoices(melodyStep(5), [1])).toContain(5);
    expect(melodyChoices(melodyStep(6), [5, 8])).toEqual([1, 3, 5, 8]);
    expect(melodyChoices(melodyStep(7), [8, 8])).toEqual([1, 3, 5, 6]);
    expect(melodyChoices(melodyStep(8), [7])).toContain(8);
    expect(melodyChoices(melodyStep(8), [])).toEqual([1, 3, 5]);
    expect(melodyChoices(melodyStep(9), [4])).toContain(8);
    expect(melodyChoices(melodyStep(9), [5])).toContain(2);
  });

  it("draws once per slot, including at the extremes of the distribution", () => {
    for (const step of MELODY_STEPS) {
      for (const r of [0, 0.5, 1 - Number.EPSILON]) {
        let draws = 0;
        const tune = generateMelody(step, step.length, empty, () => {
          draws++;
          return r;
        });
        expect(draws).toBe(step.length);
        expect(tune).toHaveLength(step.length);
        tune.forEach((d, i) =>
          expect(melodyChoices(step, tune.slice(0, i))).toContain(d),
        );
      }
    }
    expect(() => generateMelody(melodyStep(1), 4, empty, () => 1)).toThrow(
      RangeError,
    );
  });

  it("checks the exact baseline frequency of the focus in each step", () => {
    // Sum the probability mass of each first hit. Step 1 tracks either third.
    const expected = [
      4 / 9,
      0.506846,
      0.524625,
      0.550772,
      0.490367,
      0.485989,
      0.487351,
      0.495213,
    ];
    expected.forEach((rate, index) => {
      const step = melodyStep(index + 1);
      function firstHit(before: Tune): number {
        if (before.length === step.length) return 0;
        return melodyProbabilities(step, step.length, before, empty).reduce(
          (sum, { degree, probability }) => {
            const hit = hitsTarget(
              step.target ?? [1, 3],
              before.at(-1),
              degree,
            );
            return (
              sum + probability * (hit ? 1 : firstHit([...before, degree]))
            );
          },
          0,
        );
      }
      expect(firstHit([])).toBeCloseTo(rate, 5);
    });
  });

  it("boosts a target only until heard and favours stepping back after a leap", () => {
    const step = melodyStep(5);
    function odds(prefix: Tune, a: number, b: number) {
      const choices = melodyProbabilities(step, step.length, prefix, empty);
      const chance = (n: number) =>
        choices.find((c) => c.degree === n)?.probability ?? 0;
      return chance(a) / chance(b);
    }
    expect(odds([1], 5, 2)).toBeCloseTo(5 / 4);
    expect(odds([1, 5], 1, 4)).toBeCloseTo(1 / 6);
    expect(odds([5, 1], 5, 2)).toBeCloseTo(1 / 6);
  });

  it("caps after recent tunes and mistakes, retaining the relative odds of alternatives", () => {
    const choices = melodyProbabilities(melodyStep(1), 4, [1, 2, 2], {
      missed: new Set([3]),
      recent: [[1, 2, 2, 1]],
    });
    expect(choices.map((c) => c.degree)).toEqual([1, 3]);
    expect(choices[0]?.probability).toBeCloseTo(0.3);
    expect(choices[1]?.probability).toBe(0.7);
    const many = melodyProbabilities(melodyStep(8), 6, [5, 6], {
      missed: new Set([7]),
      recent: [],
    });
    expect(many.find((c) => c.degree === 7)?.probability).toBe(0.7);
    expect(many.reduce((sum, c) => sum + c.probability, 0)).toBeCloseTo(1);
    const p = (n: number) => many.find((c) => c.degree === n)?.probability ?? 0;
    expect(p(5) / p(6)).toBeCloseTo(2);
  });

  it("only penalises a recent tune at the last note and only for an exact match", () => {
    const history: MelodyHistory = {
      missed: new Set([1]),
      recent: [
        [1, 2, 1, 1],
        [1, 2, 1, 2, 3],
        [1, 3, 1, 3],
      ],
    };
    const options = (prefix: Tune) =>
      melodyProbabilities(melodyStep(1), 4, prefix, history).map(
        (c) => c.probability,
      );
    expect(options([1])).toEqual([3 / 9, 4 / 9, 2 / 9]);
    const [one = 0, two = 0, three = 0] = options([1, 2, 1]);
    expect(one / three).toBeCloseTo(0.15);
    expect(two / three).toBeCloseTo(4 / 2.5);
  });
});
