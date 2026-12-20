import { Interval as TonalInterval, Note, Scale as TonalScale } from "tonal";

/** Every interval the quiz asks. `name` is Tonal's interval name. */
const m2 = { name: "2m", label: "Minor 2nd", short: "m2" } as const;
const M2 = { name: "2M", label: "Major 2nd", short: "M2" } as const;
const m3 = { name: "3m", label: "Minor 3rd", short: "m3" } as const;
const M3 = { name: "3M", label: "Major 3rd", short: "M3" } as const;
const P4 = { name: "4P", label: "Perfect 4th", short: "P4" } as const;
/**
 * Six semitones. Named as an augmented 4th, spelled the simpler way where
 * that gives an odd name (see `intervalQuestion`), and labelled just
 * "Tritone", as musicians call it.
 */
const TT = { name: "4A", label: "Tritone", short: "TT" } as const;
const P5 = { name: "5P", label: "Perfect 5th", short: "P5" } as const;
const m6 = { name: "6m", label: "Minor 6th", short: "m6" } as const;
const M6 = { name: "6M", label: "Major 6th", short: "M6" } as const;
const m7 = { name: "7m", label: "Minor 7th", short: "m7" } as const;
const M7 = { name: "7M", label: "Major 7th", short: "M7" } as const;
const P8 = { name: "8P", label: "Octave", short: "P8" } as const;

/** The scale groups and course stay within one octave. */
export const SIMPLE_INTERVALS = [
  m2,
  M2,
  m3,
  M3,
  P4,
  TT,
  P5,
  m6,
  M6,
  m7,
  M7,
  P8,
] as const;

/** Optional in free melodic practice, alongside any scale group. */
export const NINTHS = [
  { name: "9m", label: "Minor 9th", short: "m9" },
  { name: "9M", label: "Major 9th", short: "M9" },
] as const;

export const ALL_INTERVALS = [...SIMPLE_INTERVALS, ...NINTHS] as const;

export type Interval = (typeof ALL_INTERVALS)[number];

export type IntervalName = Interval["name"];

/**
 * The groups of intervals to practise, named after the scale they come from:
 * the intervals from a scale's root up to each of its notes, plus the octave.
 * There's no key: the root is any note, and only the sizes matter.
 * Chromatic is all 12.
 */
export const SCALES = [
  "major",
  "minor",
  "chromatic",
  "dorian",
  "phrygian",
  "lydian",
  "mixolydian",
  "locrian",
  "harmonic-minor",
  "melodic-minor",
  "major-pentatonic",
  "minor-pentatonic",
  "blues",
] as const;

export type Scale = (typeof SCALES)[number];

/** Each group's label, and its scale's name in Tonal. */
export const SCALE_INFO: Record<Scale, { label: string; tonal: string }> = {
  major: { label: "Major", tonal: "major" },
  minor: { label: "Minor", tonal: "minor" },
  chromatic: { label: "Chromatic", tonal: "chromatic" },
  dorian: { label: "Dorian", tonal: "dorian" },
  phrygian: { label: "Phrygian", tonal: "phrygian" },
  lydian: { label: "Lydian", tonal: "lydian" },
  mixolydian: { label: "Mixolydian", tonal: "mixolydian" },
  locrian: { label: "Locrian", tonal: "locrian" },
  "harmonic-minor": { label: "Harmonic minor", tonal: "harmonic minor" },
  "melodic-minor": { label: "Melodic minor", tonal: "melodic minor" },
  "major-pentatonic": { label: "Major pentatonic", tonal: "major pentatonic" },
  "minor-pentatonic": { label: "Minor pentatonic", tonal: "minor pentatonic" },
  blues: { label: "Blues", tonal: "blues" },
};

/**
 * A scale's intervals, as the quiz names them. Tonal lists each scale's
 * intervals from its root; they're matched to ours by size in semitones, so
 * Tonal's diminished 5th (in Locrian and Blues) and augmented 4th (in
 * Lydian) are both the Tritone. The unison is left out and the octave added.
 */
function scaleIntervals(scale: Scale): readonly Interval[] {
  const semitones = new Set(
    TonalScale.get(SCALE_INFO[scale].tonal).intervals.map((name) =>
      TonalInterval.semitones(name),
    ),
  );
  if (semitones.size === 0) throw new RangeError(`unknown scale: ${scale}`);
  semitones.add(12);
  return SIMPLE_INTERVALS.filter((interval) =>
    semitones.has(TonalInterval.semitones(interval.name)),
  );
}

/** The intervals asked for each group, smallest first. */
export const SCALE_INTERVALS = Object.fromEntries(
  SCALES.map((scale) => [scale, scaleIntervals(scale)]),
) as Record<Scale, readonly Interval[]>;

/**
 * The intervals of a major scale: from its root up to each note of the
 * scale, within one octave.
 */
export const INTERVALS = SCALE_INTERVALS.major;

/**
 * The intervals of a natural minor scale: the major scale with its 3rd,
 * 6th and 7th a semitone lower.
 */
export const MINOR_INTERVALS = SCALE_INTERVALS.minor;

/**
 * The 12 starting notes in pitch-class order, indexed by Note.chroma:
 * D♭ and E♭ rather than C♯ and D♯.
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
 * The octaves the root can be in. Octave 4 starts at middle C; the lowest
 * root is C2 and the highest note asked is C♯6, a major 9th above B4.
 */
export const OCTAVES = [2, 3, 4] as const;

export type Octave = (typeof OCTAVES)[number];

/**
 * Where questions start: the root note and its octave. The quiz picks the
 * root; there's no key.
 */
export interface Key {
  root: Tonic;
  octave: Octave;
}

/** Middle C: the default for functions given no root. */
export const DEFAULT_KEY: Key = { root: "C", octave: 4 };

/** The root with its octave, e.g. "G3". */
export function rootNote(key: Key): string {
  return `${key.root}${key.octave}`;
}

/** Middle C, as a note. */
export const ROOT = rootNote(DEFAULT_KEY);

/**
 * Which way the melody goes: up from the root to the other note, or from
 * the other note down to the root.
 */
export const DIRECTIONS = ["ascending", "descending"] as const;

export type Direction = (typeof DIRECTIONS)[number];

/**
 * Every way a question can be played: one note after the other, up or down,
 * or both notes together ("harmonic"). Each is counted apart.
 */
export const WAYS = [...DIRECTIONS, "harmonic"] as const;

export type Way = (typeof WAYS)[number];

/** Whether the notes come one after the other, or together. */
export const SOUNDS = ["melodic", "harmonic"] as const;

export type Sound = (typeof SOUNDS)[number];

/** What the quiz asks: one direction, or both mixed at random. */
export type DirectionMode = Direction | "both";

export interface IntervalQuestion {
  /** The lower note, the root, e.g. "C4". */
  root: string;
  /** The higher note, e.g. "E4". */
  top: string;
  interval: IntervalName;
  /**
   * Ascending plays `root` then `top`; descending plays `top` then `root`;
   * harmonic plays both together.
   */
  direction: Way;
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
 * root or octave.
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
 * How much of its weight an interval that needs practice keeps when it was
 * just asked: it can come again straight away, but less likely.
 */
export const REPEAT_WEIGHT = 0.5;

/**
 * Picks a random interval of the scale group, or of the given intervals, and
 * builds the question for it, in the given direction and from the given
 * root. The interval asked just before (`previous`), whichever direction it
 * went, isn't picked again straight away unless it needs practice (its
 * weight is above 1; see REPEAT_WEIGHT), or there are only two to pick
 * from.
 *
 * `random` must return a number in [0, 1), like Math.random; tests pass a
 * fixed function so the pick is predictable. `weight` makes some intervals
 * likelier than others (weighting.ts); by default all are equally likely.
 */
export function createQuestion(
  random: () => number = Math.random,
  previous?: IntervalName,
  direction: Way = "ascending",
  root: string = ROOT,
  scale: Scale | readonly Interval[] = "major",
  plain = false,
  weight: (name: IntervalName) => number = () => 1,
): IntervalQuestion {
  const choices = typeof scale === "string" ? SCALE_INTERVALS[scale] : scale;
  // The interval just asked doesn't come again straight away, so questions
  // vary, unless it needs practice (weighs more than 1): then it can, at
  // REPEAT_WEIGHT of its weight. With only two to pick from, either can
  // come next: never repeating would make them take turns, and you could
  // answer without listening.
  const again = (name: IntervalName) => {
    if (name !== previous || choices.length <= 2) return 1;
    return weight(name) > 1 ? REPEAT_WEIGHT : 0;
  };
  // Each interval takes a share of the draw as big as its weight. With
  // equal weights, a draw picks the same interval as an even split would.
  const weights = choices.map(
    ({ name }) => Math.max(0, weight(name)) * again(name),
  );
  let left = draw(random) * weights.reduce((sum, w) => sum + w, 0);
  let picked = choices[choices.length - 1];
  for (const [i, interval] of choices.entries()) {
    left -= weights[i] ?? 0;
    if (left < 0) {
      picked = interval;
      break;
    }
  }
  if (!picked) throw new RangeError("no interval to pick");
  return intervalQuestion(root, picked.name, direction, plain);
}

/**
 * The question for one given interval, from `root` in `direction`. After an
 * answer, the quiz plays these so you can hear the other intervals from the
 * same note and compare them with the one asked.
 *
 * The top note is spelled by the interval, as music theory does in a key:
 * F♯ up a major 7th is E♯. With `plain`, which the quiz uses because it has
 * no key, a hard-to-read name (a double flat or sharp, E♯, B♯, F♭ or C♭) is
 * replaced by the simpler name of the same note: F, and D♭ up a minor 2nd is
 * D rather than E𝄫. The sound is the same either way.
 */
export function intervalQuestion(
  root: string,
  interval: IntervalName,
  direction: Way,
  plain = false,
): IntervalQuestion {
  const strict = Note.transpose(root, interval);
  if (!strict)
    throw new RangeError(`Tonal couldn't transpose ${root} by ${interval}`);
  const top = plain ? Note.simplify(strict) : strict;
  return { root, top, interval, direction };
}
