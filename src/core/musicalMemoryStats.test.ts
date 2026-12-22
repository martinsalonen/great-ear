import { expect, it } from "vitest";
import {
  melodyProbabilities,
  melodyStep,
  type MelodyHistory,
  type Tune,
} from "./melodies";
import { memoryReplacements } from "./musicalMemory";

const rules = melodyStep(9);
const empty: MelodyHistory = { recent: [], missed: new Set() };

function enumerate(length: number) {
  const tunes = new Map<
    string,
    { notes: Tune; probability: number; contour: string; mass: number[] }
  >();
  function visit(notes: Tune, probability: number) {
    if (notes.length === length) {
      tunes.set(notes.join(""), {
        notes,
        probability,
        contour: shape(notes),
        mass: new Array<number>(length).fill(0),
      });
      return;
    }
    for (const choice of melodyProbabilities(rules, length, notes, empty)) {
      visit([...notes, choice.degree], probability * choice.probability);
    }
  }
  visit([], 1);
  return tunes;
}

function shape(notes: Tune) {
  return notes
    .slice(1)
    .map((d, i) => Math.sign(d - notes[i]!))
    .join(",");
}

/** Expected wins when guessing uniformly among tied highest scores. */
function guess(mass: number[], scores: number[]) {
  const best = Math.max(...scores);
  const tied = mass.filter((_, i) => scores[i] === best);
  return tied.reduce((a, b) => a + b) / tied.length;
}

/** Enumerate P(observed tune, changed position) for either presentation
 * order. At a fixed position, retries condition the original distribution
 * on having a replacement. The best single-tune guess takes the largest
 * joint mass at each observed tune, then sums those masses over all tunes.
 *
 * Baseline percentages for #91, with empty Melodies history. Jump guesses
 * either end of the largest scale-degree movement. Repeat guesses a note
 * equal to a neighbour. Both split ties, including when no note repeats.
 *
 * Notes   Tunes   Preserved   Chance   Optimal   Jump    Repeat
 *   4     1,784     19.91      25.00    28.87    25.29   25.52
 *   5    10,888     19.93      20.00    23.89    20.58   20.53
 *   6    66,488     19.94      16.67    20.47    17.35   17.18
 */
it.each([4, 5, 6])(
  "limits clues in a single %i-note tune",
  { timeout: 60000 },
  (length) => {
    const tunes = enumerate(length);
    const success = new Array<number>(length).fill(0);
    const preserved = new Array<number>(length).fill(0);
    for (const original of tunes.values()) {
      for (let i = 0; i < length; i++) {
        const options = memoryReplacements(original.notes, i);
        if (!options.length) continue;
        success[i]! += original.probability;
        original.mass[i]! += original.probability / 2;
        for (const { notes, probability } of options) {
          const weight = original.probability * probability;
          const other = tunes.get(notes.join(""))!;
          other.mass[i]! += weight / 2;
          if (other.contour === original.contour) preserved[i]! += weight;
        }
      }
    }
    const rates = preserved.map((p, i) => p / success[i]!);
    for (const p of success) {
      // At most this much probability is omitted by ignoring the fallback.
      expect((1 - p) ** 8).toBeLessThan(1e-19);
    }
    for (const rate of rates) expect(Math.abs(rate - 0.2)).toBeLessThan(0.05);
    expect(Math.abs(rates.reduce((a, b) => a + b) / length - 0.2)).toBeLessThan(
      0.02,
    );

    let total = 0,
      optimal = 0,
      jump = 0,
      repeat = 0;
    for (const { notes, mass } of tunes.values()) {
      const joint = mass.map((p, i) => p / success[i]! / length);
      total += joint.reduce((a, b) => a + b);
      optimal += Math.max(...joint);
      jump += guess(
        joint,
        notes.map((d, i) =>
          Math.max(
            Math.abs(d - (notes[i - 1] ?? d)),
            Math.abs(d - (notes[i + 1] ?? d)),
          ),
        ),
      );
      repeat += guess(
        joint,
        notes.map((d, i) => Number(notes[i - 1] === d || notes[i + 1] === d)),
      );
    }
    expect(total).toBeCloseTo(1, 10);
    expect(optimal).toBeLessThan(1 / length + 0.06);
    expect(jump).toBeLessThan(1 / length + 0.03);
    expect(repeat).toBeLessThan(1 / length + 0.03);
  },
);
