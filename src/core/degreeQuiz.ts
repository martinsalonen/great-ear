import {
  DEGREE_SCALES,
  MIN_DEGREES,
  SCALE_DEGREES,
  STARTING_DEGREES,
  STAT_DEGREES,
  degreeQuestion,
  keyTonic,
  majorSpelling,
  otherTonic,
  statDegree,
  switchDegrees,
  type Degree,
  type DegreeQuestion,
  type DegreeScale,
  type StatDegree,
} from "./degrees";
import { ROTATIONS, type Rotation } from "./quiz";

/**
 * The scale-degree exercise's state (#153): a pure value. Each change
 * returns a new state, so the page only ever swaps one for the next.
 */

/** When the cadence plays: before every question, or only in a new key. */
export const CADENCE_WHEN = ["every", "key-change"] as const;

export type CadenceWhen = (typeof CADENCE_WHEN)[number];

export interface DegreeSettings {
  /** The scale group asked (#155). */
  scale: DegreeScale;
  /** The group's degrees asked, in order, at least MIN_DEGREES. */
  degrees: readonly Degree[];
  /** How often the key changes by itself: "manual" never, as for roots. */
  keyRotation: Rotation;
  cadence: CadenceWhen;
  /** Whether the note settles on do after each answer. */
  resolution: boolean;
}

export const DEFAULT_SETTINGS: DegreeSettings = {
  scale: "major",
  degrees: STARTING_DEGREES,
  keyRotation: 1,
  cadence: "every",
  resolution: true,
};

export interface DegreeTally {
  answered: number;
  correct: number;
}

/**
 * One row per piano key above the tonic, whatever group asked it. ♯4 has
 * no row of its own: its answers count in ♭5's (`statDegree`).
 */
export type DegreeTallies = Record<StatDegree, DegreeTally> & {
  readonly "#4"?: undefined;
};

export interface DegreeResult {
  chosen: Degree;
  correct: boolean;
}

export interface DegreeQuizState {
  settings: DegreeSettings;
  question: DegreeQuestion;
  /** Whether the question plays the cadence before its note. */
  withCadence: boolean;
  /** Questions asked in this key so far, the current one included. */
  inKey: number;
  /** The first answer to the current question, or null before it. */
  lastResult: DegreeResult | null;
  tally: DegreeTallies;
}

export function emptyTallies(): DegreeTallies {
  const tallies: Partial<Record<StatDegree, DegreeTally>> = {};
  for (const degree of STAT_DEGREES) {
    tallies[degree] = { answered: 0, correct: 0 };
  }
  return tallies as DegreeTallies;
}

/** A new key for the group, never the current one, spelled for it. */
function newKey(
  current: string | undefined,
  scale: DegreeScale,
  random: () => number,
): string {
  const from = current === undefined ? undefined : majorSpelling(current);
  return keyTonic(otherTonic(from, random), scale);
}

/** The first question, in a random key, always with its cadence. */
export function startDegreeQuiz(
  random: () => number = Math.random,
  settings: DegreeSettings = DEFAULT_SETTINGS,
  tally: DegreeTallies = emptyTallies(),
): DegreeQuizState {
  const { scale, degrees } = settings;
  const tonic = newKey(undefined, scale, random);
  return {
    settings,
    question: degreeQuestion(tonic, degrees, random, undefined, scale),
    withCadence: true,
    inKey: 1,
    lastResult: null,
    tally,
  };
}

/**
 * Answers the question. Only the first answer counts, in the stats too:
 * after it, the answers play their degree instead (the page's job).
 */
export function answerDegree(
  state: DegreeQuizState,
  chosen: Degree,
): DegreeQuizState {
  if (state.lastResult) return state;
  const asked = state.question.place.degree;
  const correct = chosen === asked;
  const row = statDegree(asked);
  const before = state.tally[row];
  return {
    ...state,
    lastResult: { chosen, correct },
    tally: {
      ...state.tally,
      [row]: {
        answered: before.answered + 1,
        correct: before.correct + (correct ? 1 : 0),
      },
    },
  };
}

/**
 * The next question. The key changes once it has been asked
 * `keyRotation` times; then the cadence plays again even when it's set to
 * play only on key changes.
 */
export function nextDegreeQuestion(
  state: DegreeQuizState,
  random: () => number = Math.random,
): DegreeQuizState {
  const { settings, question, inKey } = state;
  const { keyRotation, scale } = settings;
  const changeKey = keyRotation !== "manual" && inKey >= keyRotation;
  const tonic = changeKey
    ? newKey(question.tonic, scale, random)
    : question.tonic;
  return {
    ...state,
    question: degreeQuestion(
      tonic,
      settings.degrees,
      random,
      question.place.degree,
      scale,
    ),
    withCadence: changeKey || settings.cadence === "every",
    inKey: changeKey ? 1 : inKey + 1,
    lastResult: null,
  };
}

/**
 * Switches a degree on or off, keeping at least MIN_DEGREES on and the
 * degrees in order. If the question's degree goes, an unanswered question
 * is replaced in the same key, with its cadence.
 */
export function toggleDegree(
  state: DegreeQuizState,
  degree: Degree,
  random: () => number = Math.random,
): DegreeQuizState {
  const { degrees, scale } = state.settings;
  const on = degrees.includes(degree);
  if (on && degrees.length <= MIN_DEGREES) return state;
  const next = SCALE_DEGREES[scale].filter((d) =>
    d === degree ? !on : degrees.includes(d),
  );
  const settings = { ...state.settings, degrees: next };
  const asked = state.question.place.degree;
  if (next.includes(asked) || state.lastResult) return { ...state, settings };
  return {
    ...state,
    settings,
    question: degreeQuestion(
      state.question.tonic,
      next,
      random,
      undefined,
      scale,
    ),
    withCadence: true,
  };
}

/**
 * Switches the scale group (#155). The degrees carry over as far as the
 * new group has them, with its own note added (`switchDegrees`). The key
 * stays on the same piano key, spelled for the group, and a new question
 * comes with its chords, which change with the group, whatever the chords
 * setting says.
 */
export function changeScale(
  state: DegreeQuizState,
  scale: DegreeScale,
  random: () => number = Math.random,
): DegreeQuizState {
  if (scale === state.settings.scale) return state;
  const degrees = switchDegrees(state.settings.degrees, scale);
  const tonic = keyTonic(state.question.tonic, scale);
  return {
    ...state,
    settings: { ...state.settings, scale, degrees },
    question: degreeQuestion(tonic, degrees, random, undefined, scale),
    withCadence: true,
    inKey: 1,
    lastResult: null,
  };
}

/** Changes the other settings; each takes effect from the next question. */
export function changeDegreeSettings(
  state: DegreeQuizState,
  change: Partial<Omit<DegreeSettings, "degrees" | "scale">>,
): DegreeQuizState {
  return { ...state, settings: { ...state.settings, ...change } };
}

export function resetDegreeTally(state: DegreeQuizState): DegreeQuizState {
  return { ...state, tally: emptyTallies() };
}

/** All answers together. */
export function degreeTotals(tally: DegreeTallies): DegreeTally {
  return STAT_DEGREES.reduce(
    (sum, degree) => ({
      answered: sum.answered + tally[degree].answered,
      correct: sum.correct + tally[degree].correct,
    }),
    { answered: 0, correct: 0 },
  );
}

// --- Saving ------------------------------------------------------------

/**
 * What's saved in the browser: the settings and the stats, under their own
 * key, so the interval exercise's save is untouched. The key and question
 * aren't saved: a visit starts in a new key. The version says how to read
 * it; fields a later version adds are ignored by this one, and missing or
 * broken ones fall back to their defaults. Saves from before #155 have no
 * scale group and count as Major, and their stats are its rows 1 to 7, so
 * the version stays 1.
 */
export interface SavedDegrees {
  version: 1;
  settings: DegreeSettings;
  tally: DegreeTallies;
}

export const SAVED_DEGREES_VERSION = 1;

export function toSavedDegrees(state: DegreeQuizState): SavedDegrees {
  return {
    version: SAVED_DEGREES_VERSION,
    settings: state.settings,
    tally: state.tally,
  };
}

function field(value: unknown, name: string): unknown {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)[name]
    : undefined;
}

function count(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : 0;
}

/**
 * The settings and stats from a save, each part checked; null if it isn't
 * a save of this exercise at all, so the quiz starts afresh.
 */
export function fromSavedDegrees(
  data: unknown,
  random: () => number = Math.random,
): DegreeQuizState | null {
  if (field(data, "version") !== SAVED_DEGREES_VERSION) return null;
  const saved = field(data, "settings");

  const savedScale = field(saved, "scale");
  const scale =
    DEGREE_SCALES.find((s) => s === savedScale) ?? DEFAULT_SETTINGS.scale;
  const listed = field(saved, "degrees");
  const degrees = Array.isArray(listed)
    ? SCALE_DEGREES[scale].filter((d) => listed.includes(d))
    : [];
  const rotation = field(saved, "keyRotation");
  const cadence = field(saved, "cadence");
  const resolution = field(saved, "resolution");
  const settings: DegreeSettings = {
    scale,
    degrees:
      degrees.length >= MIN_DEGREES
        ? degrees
        : scale === DEFAULT_SETTINGS.scale
          ? STARTING_DEGREES
          : switchDegrees(STARTING_DEGREES, scale),
    keyRotation:
      ROTATIONS.find((r) => r === rotation) ?? DEFAULT_SETTINGS.keyRotation,
    cadence:
      CADENCE_WHEN.find((c) => c === cadence) ?? DEFAULT_SETTINGS.cadence,
    resolution:
      typeof resolution === "boolean"
        ? resolution
        : DEFAULT_SETTINGS.resolution,
  };

  const savedTally = field(data, "tally");
  const tally = emptyTallies();
  for (const degree of STAT_DEGREES) {
    const entry = field(savedTally, String(degree));
    const answered = count(field(entry, "answered"));
    const correct = Math.min(count(field(entry, "correct")), answered);
    tally[degree] = { answered, correct };
  }
  return startDegreeQuiz(random, settings, tally);
}
