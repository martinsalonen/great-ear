import { describe, expect, it } from "vitest";
import {
  melodyChoices,
  melodyProbabilities,
  melodyStep,
  type MelodyHistory,
  type Tune,
} from "./melodies";
import {
  generateMemoryPair,
  memoryReplacements,
  type MemoryPair,
} from "./musicalMemory";

const rules = melodyStep(9);
const empty: MelodyHistory = { recent: [], missed: new Set() };
const lengths = [4, 5, 6] as const;

/** Draw from the middle of each desired note's probability interval. */
function drawsFor(tune: Tune) {
  return tune.map((note, i) => {
    let start = 0;
    for (const { degree, probability } of melodyProbabilities(
      rules,
      tune.length,
      tune.slice(0, i),
      empty,
    )) {
      if (degree === note) return start + probability / 2;
      start += probability;
    }
    throw new Error("illegal test tune");
  });
}

function checkPair({ first, second, changed }: MemoryPair, length: number) {
  for (const tune of [first, second]) {
    expect(tune).toHaveLength(length);
    tune.forEach((note, i) => {
      expect(melodyChoices(rules, tune.slice(0, i))).toContain(note);
    });
  }
  // The eight degrees have distinct pitches in one register, including upper do.
  expect(first.flatMap((note, i) => (note === second[i] ? [] : [i]))).toEqual([
    changed,
  ]);
}

describe("Musical memory pairs", () => {
  it.each(lengths)(
    "can change either endpoint and swap the same %i-note pair",
    (length) => {
      const tune: Tune = [8, 8, 7, 6, 5, 4];
      const original = tune.slice(0, length);
      for (const changed of [0, length - 1]) {
        const play = (order: number) => {
          const draws = [changed / length, ...drawsFor(original), 0, order];
          return generateMemoryPair(length, () => draws.shift()!);
        };
        const pair = play(0.499);
        checkPair(pair, length);
        expect(pair.changed).toBe(changed);
        expect(pair.first).toEqual(original);
        expect(play(0.5)).toEqual({
          first: pair.second,
          second: original,
          changed,
        });
      }
    },
  );

  it("checks movement out of the changed note and repeats on both sides", () => {
    const replacements = (tune: Tune, i: number) =>
      memoryReplacements(tune, i).map((c) => c.notes[i]);
    // Both 1 -> 8 and 8 -> 3 are allowed leaps, but 8 -> 2 isn't.
    expect(replacements([1, 2, 3, 2], 1)).toContain(8);
    expect(replacements([1, 2, 2, 1], 1)).not.toContain(8);
    expect(replacements([1, 2, 2, 1], 0)).not.toContain(2);
    expect(replacements([1, 2, 1, 2], 1)).not.toContain(1);
    expect(replacements([1, 2, 2, 1], 3)).not.toContain(2);
    expect(replacements([1, 2, 3, 2], 1)).toContain(3);
  });

  it.each([
    { direction: "fall", tune: [3, 3, 2, 1] },
    { direction: "rise", tune: [2, 2, 3, 4] },
  ] as const)("distinguishes a repeat from a $direction", ({ tune }) => {
    // Every replacement breaks the opening repeat, so none gets a shape bonus.
    const replacements = memoryReplacements(tune, 1);
    expect(replacements.length).toBeGreaterThan(1);
    const weights = replacements.map(({ notes }) =>
      notes.reduce<number>((weight, note, i) => {
        const choices = melodyProbabilities(
          rules,
          notes.length,
          notes.slice(0, i),
          empty,
        );
        return weight * choices.find((c) => c.degree === note)!.probability;
      }, 1),
    );
    const total = weights.reduce((a, b) => a + b);
    replacements.forEach(({ probability }, i) => {
      expect(probability).toBeCloseTo(weights[i]! / total, 12);
    });
  });

  it("draws from the probabilities of the complete replacement tunes", () => {
    const original: Tune = [1, 3, 5, 4];
    // Only 2 and 4 preserve both rises. Include the probability of 4
    // after 5, which can depend on how the melody arrived at 5.
    const alternatives = [1, 2, 4, 5, 8] as const;
    const weights = alternatives.map((degree) => {
      const tune: Tune = [1, degree, 5, 4];
      let weight = degree === 2 || degree === 4 ? 1.5 : 1;
      tune.forEach((note, i) => {
        const choices = melodyProbabilities(rules, 4, tune.slice(0, i), empty);
        weight *= choices.find((c) => c.degree === note)!.probability;
      });
      return weight;
    });
    const total = weights.reduce((a, b) => a + b);
    let start = 0;
    alternatives.forEach((degree, i) => {
      const width = weights[i]! / total;
      for (const fraction of [0.001, 0.999]) {
        const draws = [0.3, ...drawsFor(original), start + width * fraction, 0];
        const pair = generateMemoryPair(4, () => draws.shift()!);
        expect(pair.second).toEqual([1, degree, 5, 4]);
      }
      start += width;
    });
  });

  it.each(lengths)(
    "keeps the chosen position across retries and fallback at length %i",
    (length) => {
      for (let changed = 1; changed < length - 1; changed++) {
        // Only 5 can bridge 2 and 7 under these rules.
        const blocked: Tune = [1, 1, 2, 2, 5, 7, 5, 4, 3];
        const tune = blocked.slice(4 - changed, 4 - changed + length);
        expect(memoryReplacements(tune, changed)).toEqual([]);
        const retry: Tune = [3, 2, 3, 2, 3, 2];
        for (const attempts of [1, 8]) {
          const draws = [
            (changed + 0.5) / length,
            ...Array(attempts).fill(drawsFor(tune)).flat(),
          ];
          if (attempts === 1) draws.push(...drawsFor(retry.slice(0, length)));
          draws.push(1 - Number.EPSILON, 0);
          const pair = generateMemoryPair(length, () => draws.shift()!);
          expect(draws).toHaveLength(0);
          checkPair(pair, length);
          expect(pair.changed).toBe(changed);
          expect(pair.first).toEqual(
            (attempts === 1 ? retry : [1, 2, 1, 2, 1, 2]).slice(0, length),
          );
        }
      }
    },
  );

  it.each(lengths)(
    "samples positions uniformly and balances pitch direction at length %i",
    (length) => {
      let seed = 91;
      function random() {
        seed = (1664525 * seed + 1013904223) % 2 ** 32;
        return seed / 2 ** 32;
      }
      const count = 20000;
      const positions = new Array<number>(length).fill(0);
      let higher = 0;
      for (let i = 0; i < count; i++) {
        const pair = generateMemoryPair(length, random);
        const { first, second, changed } = pair;
        if (i < 100) checkPair(pair, length);
        positions[changed]!++;
        if (second[changed]! > first[changed]!) higher++;
      }
      for (const n of positions)
        expect(Math.abs(n / count - 1 / length)).toBeLessThan(0.012);
      expect(Math.abs(higher / count - 0.5)).toBeLessThan(0.012);
    },
  );
});
