import {
  generateMelody,
  melodyProbabilities,
  melodyStep,
  type MelodyHistory,
  type Tune,
} from "./melodies";

export type MemoryLength = 4 | 5 | 6;

export interface MemoryPair {
  first: Tune;
  second: Tune;
  /** Zero-based index in both tunes. */
  changed: number;
}

const rules = melodyStep(9);
const history: MelodyHistory = { recent: [], missed: new Set() };
const fallback: Tune = [1, 2, 1, 2, 1, 2];

/** A repeat is a third direction, distinct from both rising and falling. */
function sameShape(a: Tune, b: Tune): boolean {
  return a.every(
    (d, i) =>
      i === 0 || Math.sign(d - a[i - 1]!) === Math.sign(b[i]! - b[i - 1]!),
  );
}

/** The unchanged prefix has the same probability for every candidate.
 * Include the whole suffix so a replacement must also lead legally and
 * naturally into the following notes, including any repeats. */
export function memoryReplacements(original: Tune, changed: number) {
  const length = original.length;
  // Endpoints have only one neighbour, so more changes preserve their
  // shape. These factors give about 20% preserved at either kind of slot.
  const shapeWeight = changed === 0 || changed === length - 1 ? 0.4 : 1.5;
  const choices = melodyProbabilities(
    rules,
    length,
    original.slice(0, changed),
    history,
  );
  const weighted = [];
  let total = 0;
  for (const { degree, probability } of choices) {
    if (degree === original[changed]) continue;
    const notes = original.slice();
    notes[changed] = degree;
    let weight = probability;
    for (let i = changed + 1; i < length; i++) {
      const next = melodyProbabilities(
        rules,
        length,
        notes.slice(0, i),
        history,
      ).find((choice) => choice.degree === notes[i]);
      if (!next) {
        weight = 0;
        break;
      }
      weight *= next.probability;
    }
    if (!weight) continue;
    if (sameShape(original, notes)) weight *= shapeWeight;
    weighted.push({ notes, weight });
    total += weight;
  }
  return weighted.map(({ notes, weight }) => ({
    notes,
    probability: weight / total,
  }));
}

export function generateMemoryPair(
  length: MemoryLength,
  random: () => number = Math.random,
): MemoryPair {
  function draw() {
    const value = random();
    if (!(value >= 0 && value < 1)) throw new RangeError("invalid random draw");
    return value;
  }
  const changed = Math.floor(draw() * length);
  // Keep the position through retries. In the fallback, 3 can replace
  // any note without making an illegal leap or three consecutive repeats.
  for (let attempt = 0; attempt <= 8; attempt++) {
    const original =
      attempt === 8
        ? fallback.slice(0, length)
        : generateMelody(rules, length, history, random);
    const choices = memoryReplacements(original, changed);
    if (!choices.length) continue;
    let left = draw();
    const other = (
      choices.find((c) => (left -= c.probability) < 0) ?? choices.at(-1)!
    ).notes;
    return draw() < 0.5
      ? { first: original, second: other, changed }
      : { first: other, second: original, changed };
  }
  throw new RangeError("no replacement in fallback tune");
}
