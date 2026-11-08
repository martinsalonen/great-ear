import { Note } from "tonal";

/**
 * The intervals asked in the first quiz: from C4 up to each note of the
 * C major scale, within one octave. `name` is Tonal's interval name.
 */
export const INTERVALS = [
  { name: "2M", label: "Major 2nd", short: "M2" },
  { name: "3M", label: "Major 3rd", short: "M3" },
  { name: "4P", label: "Perfect 4th", short: "P4" },
  { name: "5P", label: "Perfect 5th", short: "P5" },
  { name: "6M", label: "Major 6th", short: "M6" },
  { name: "7M", label: "Major 7th", short: "M7" },
  { name: "8P", label: "Octave", short: "P8" },
] as const;

export type IntervalName = (typeof INTERVALS)[number]["name"];

/** Every question starts on middle C. */
export const ROOT = "C4";

export interface IntervalQuestion {
  /** The first, lower note, e.g. "C4". */
  root: string;
  /** The second, higher note, e.g. "E4". */
  top: string;
  interval: IntervalName;
}

/** The human-readable label of an interval, e.g. "Major 3rd". */
export function intervalLabel(name: IntervalName): string {
  const found = INTERVALS.find((interval) => interval.name === name);
  if (!found) throw new RangeError(`unknown interval: ${name}`);
  return found.label;
}

/**
 * Picks a random interval and builds the question for it. The interval
 * asked just before (`previous`) is never picked again straight away.
 *
 * `random` must return a number in [0, 1), like Math.random; tests pass a
 * fixed function so the pick is predictable.
 */
export function createQuestion(
  random: () => number = Math.random,
  previous?: IntervalName,
): IntervalQuestion {
  const choices = INTERVALS.filter((interval) => interval.name !== previous);
  const value = random();
  if (!(value >= 0 && value < 1)) {
    throw new RangeError("random() must return a number in [0, 1)");
  }
  const picked = choices[Math.floor(value * choices.length)];
  if (!picked) throw new RangeError("no interval to pick");

  const top = Note.transpose(ROOT, picked.name);
  if (!top)
    throw new Error(`Tonal couldn't transpose ${ROOT} by ${picked.name}`);
  return { root: ROOT, top, interval: picked.name };
}
