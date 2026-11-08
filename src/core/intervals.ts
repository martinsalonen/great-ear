import { Note } from "tonal";

/** Every interval the quiz asks. `name` is Tonal's interval name. */
const M2 = { name: "2M", label: "Major 2nd", short: "M2" } as const;
const m3 = { name: "3m", label: "Minor 3rd", short: "m3" } as const;
const M3 = { name: "3M", label: "Major 3rd", short: "M3" } as const;
const P4 = { name: "4P", label: "Perfect 4th", short: "P4" } as const;
const P5 = { name: "5P", label: "Perfect 5th", short: "P5" } as const;
const m6 = { name: "6m", label: "Minor 6th", short: "m6" } as const;
const M6 = { name: "6M", label: "Major 6th", short: "M6" } as const;
const m7 = { name: "7m", label: "Minor 7th", short: "m7" } as const;
const M7 = { name: "7M", label: "Major 7th", short: "M7" } as const;
const P8 = { name: "8P", label: "Octave", short: "P8" } as const;

/**
 * The intervals of a major scale: from the tonic up to each note of the
 * scale, within one octave.
 */
export const INTERVALS = [M2, M3, P4, P5, M6, M7, P8] as const;

/**
 * The intervals of a natural minor scale: the major scale with its 3rd,
 * 6th and 7th a semitone lower.
 */
export const MINOR_INTERVALS = [M2, m3, P4, P5, m6, m7, P8] as const;

/** All of them, from the smallest to the octave. */
export const ALL_INTERVALS = [M2, m3, M3, P4, P5, m6, M6, m7, M7, P8] as const;

export type Interval = (typeof ALL_INTERVALS)[number];

export type IntervalName = Interval["name"];

/** Which scale the questions come from. Minor means natural minor. */
export const SCALES = ["major", "minor"] as const;

export type Scale = (typeof SCALES)[number];

/** The intervals asked in each scale. */
export const SCALE_INTERVALS: Record<Scale, readonly Interval[]> = {
  major: INTERVALS,
  minor: MINOR_INTERVALS,
};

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

/**
 * The same 12 tonics, spelled as minor keys usually are: C♯ and G♯ minor
 * rather than D♭ and A♭ minor, which would need double flats.
 */
export const MINOR_TONICS = [
  "C",
  "C#",
  "D",
  "Eb",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "Bb",
  "B",
] as const;

export type Tonic = (typeof TONICS)[number] | (typeof MINOR_TONICS)[number];

/** The tonics to choose from in each scale. */
export const SCALE_TONICS: Record<Scale, readonly Tonic[]> = {
  major: TONICS,
  minor: MINOR_TONICS,
};

/**
 * The tonic spelled for the scale: the same piano key, but D♭ major
 * becomes C♯ minor, and G♯ minor becomes A♭ major.
 */
export function spellTonic(tonic: Tonic, scale: Scale): Tonic {
  const chroma = Note.chroma(tonic);
  const spelled = SCALE_TONICS[scale].find((t) => Note.chroma(t) === chroma);
  if (!spelled) throw new RangeError(`not a tonic: ${tonic}`);
  return spelled;
}

/**
 * The octaves the tonic can be in. Octave 4 starts at middle C; the lowest
 * tonic is C2 and the highest note asked is B5, an octave above B4.
 */
export const OCTAVES = [2, 3, 4] as const;

export type Octave = (typeof OCTAVES)[number];

/**
 * Where questions start: the tonic and its octave. Whether the key is
 * major or minor is the quiz's `Scale`.
 */
export interface Key {
  tonic: Tonic;
  octave: Octave;
}

/** Where the quiz starts: C, from middle C (in C major, by default). */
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
  const found = ALL_INTERVALS.find((interval) => interval.name === name);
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
 * Picks one of `items` at random, never `current`. Used to move to another
 * key or octave.
 */
export function pickOther<T>(
  items: readonly T[],
  current: T,
  random: () => number = Math.random,
): T {
  const choices = items.filter((item) => item !== current);
  const picked = choices[Math.floor(draw(random) * choices.length)];
  if (picked === undefined) throw new RangeError("nothing else to pick");
  return picked;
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
 * Picks a random interval of the scale and builds the question for it, in
 * the given direction and from the given root. The interval asked just before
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
  scale: Scale = "major",
): IntervalQuestion {
  const choices = SCALE_INTERVALS[scale].filter(
    (interval) => interval.name !== previous,
  );
  const picked = choices[Math.floor(draw(random) * choices.length)];
  if (!picked) throw new RangeError("no interval to pick");
  return intervalQuestion(root, picked.name, direction);
}

/**
 * The question for one given interval, from `root` in `direction`. After an
 * answer, the quiz plays these so you can hear the other intervals from the
 * same note and compare them with the one asked.
 */
export function intervalQuestion(
  root: string,
  interval: IntervalName,
  direction: Direction,
): IntervalQuestion {
  const top = Note.transpose(root, interval);
  if (!top)
    throw new RangeError(`Tonal couldn't transpose ${root} by ${interval}`);
  return { root, top, interval, direction };
}
