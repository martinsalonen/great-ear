import { Note } from "tonal";

/**
 * The intervals of a major scale: from the tonic up to each note of the
 * scale, within one octave. `name` is Tonal's interval name.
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

/**
 * The keys to choose from, by their tonic (the home note), spelled as
 * major keys usually are: D♭ and E♭ rather than C♯ and D♯.
 */
export const TONICS = [
  "C",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "F#",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
] as const;

export type Tonic = (typeof TONICS)[number];

/**
 * The octaves the tonic can be in. Octave 4 starts at middle C; the lowest
 * tonic is C2 and the highest note asked is B5, an octave above B4.
 */
export const OCTAVES = [2, 3, 4] as const;

export type Octave = (typeof OCTAVES)[number];

export interface Key {
  tonic: Tonic;
  octave: Octave;
}

/** The key the quiz starts in: C major, from middle C. */
export const DEFAULT_KEY: Key = { tonic: "C", octave: 4 };

/** The tonic with its octave, e.g. "G3". */
export function rootNote(key: Key): string {
  return `${key.tonic}${key.octave}`;
}

/** The root of the default key, middle C. */
export const ROOT = rootNote(DEFAULT_KEY);

/**
 * Which way the melody goes: up from C4 to the other note, or from the
 * other note down to C4.
 */
export const DIRECTIONS = ["ascending", "descending"] as const;

export type Direction = (typeof DIRECTIONS)[number];

/** What the quiz asks: one direction, or both mixed at random. */
export type DirectionMode = Direction | "both";

export interface IntervalQuestion {
  /** The lower note, the key's tonic, e.g. "C4". */
  root: string;
  /** The higher note, e.g. "E4". */
  top: string;
  interval: IntervalName;
  /** Ascending plays `root` then `top`; descending plays `top` then `root`. */
  direction: Direction;
}

/** The human-readable label of an interval, e.g. "Major 3rd". */
export function intervalLabel(name: IntervalName): string {
  const found = INTERVALS.find((interval) => interval.name === name);
  if (!found) throw new RangeError(`unknown interval: ${name}`);
  return found.label;
}

/** Calls `random` and checks it returned a number in [0, 1). */
function draw(random: () => number): number {
  const value = random();
  if (!(value >= 0 && value < 1)) {
    throw new RangeError("random() must return a number in [0, 1)");
  }
  return value;
}

/**
 * The direction of the next question: the mode itself, or for "both" a
 * random one, each half the time.
 */
export function pickDirection(
  mode: DirectionMode,
  random: () => number = Math.random,
): Direction {
  if (mode !== "both") return mode;
  return draw(random) < 0.5 ? "ascending" : "descending";
}

/**
 * Picks a random interval and builds the question for it, in the given
 * direction and from the given root. The interval asked just before
 * (`previous`) is never picked again straight away, whichever direction it
 * went.
 *
 * `random` must return a number in [0, 1), like Math.random; tests pass a
 * fixed function so the pick is predictable.
 */
export function createQuestion(
  random: () => number = Math.random,
  previous?: IntervalName,
  direction: Direction = "ascending",
  root: string = ROOT,
): IntervalQuestion {
  const choices = INTERVALS.filter((interval) => interval.name !== previous);
  const picked = choices[Math.floor(draw(random) * choices.length)];
  if (!picked) throw new RangeError("no interval to pick");

  const top = Note.transpose(root, picked.name);
  if (!top)
    throw new RangeError(`Tonal couldn't transpose ${root} by ${picked.name}`);
  return { root, top, interval: picked.name, direction };
}
