import {
  DEGREES,
  MIN_DEGREES,
  STARTING_DEGREES,
  degreeQuestion,
  otherTonic,
  type Degree,
  type DegreeQuestion,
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
  /** The degrees asked, in order, at least MIN_DEGREES. */
  degrees: readonly Degree[];
  /** How often the key changes by itself: "manual" never, as for roots. */
  keyRotation: Rotation;
  cadence: CadenceWhen;
  /** Whether the note settles on do after each answer. */
  resolution: boolean;
}

export const DEFAULT_SETTINGS: DegreeSettings = {
  degrees: STARTING_DEGREES,
  keyRotation: 1,
  cadence: "every",
  resolution: true,
};

export interface DegreeTally {
  answered: number;
  correct: number;
}

export type DegreeTallies = Record<Degree, DegreeTally>;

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
  return Object.fromEntries(
    DEGREES.map((degree) => [degree, { answered: 0, correct: 0 }]),
  ) as DegreeTallies;
}

/** The first question, in a random key, always with its cadence. */
export function startDegreeQuiz(
  random: () => number = Math.random,
  settings: DegreeSettings = DEFAULT_SETTINGS,
  tally: DegreeTallies = emptyTallies(),
): DegreeQuizState {
  const tonic = otherTonic(undefined, random);
  return {
    settings,
    question: degreeQuestion(tonic, settings.degrees, random),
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
  const before = state.tally[asked];
  return {
    ...state,
    lastResult: { chosen, correct },
    tally: {
      ...state.tally,
      [asked]: {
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
  const { keyRotation } = settings;
  const newKey = keyRotation !== "manual" && inKey >= keyRotation;
  const tonic = newKey ? otherTonic(question.tonic, random) : question.tonic;
  return {
    ...state,
    question: degreeQuestion(
      tonic,
      settings.degrees,
      random,
      question.place.degree,
    ),
    withCadence: newKey || settings.cadence === "every",
    inKey: newKey ? 1 : inKey + 1,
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
  const { degrees } = state.settings;
  const on = degrees.includes(degree);
  if (on && degrees.length <= MIN_DEGREES) return state;
  const next = DEGREES.filter((d) =>
    d === degree ? !on : degrees.includes(d),
  );
  const settings = { ...state.settings, degrees: next };
  const asked = state.question.place.degree;
  if (next.includes(asked) || state.lastResult) return { ...state, settings };
  return {
    ...state,
    settings,
    question: degreeQuestion(state.question.tonic, next, random),
    withCadence: true,
  };
}

/** Changes the other settings; each takes effect from the next question. */
export function changeDegreeSettings(
  state: DegreeQuizState,
  change: Partial<Omit<DegreeSettings, "degrees">>,
): DegreeQuizState {
  return { ...state, settings: { ...state.settings, ...change } };
}

export function resetDegreeTally(state: DegreeQuizState): DegreeQuizState {
  return { ...state, tally: emptyTallies() };
}

/** All answers together. */
export function degreeTotals(tally: DegreeTallies): DegreeTally {
  return DEGREES.reduce(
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
 * broken ones fall back to their defaults.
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

  const listed = field(saved, "degrees");
  const degrees = Array.isArray(listed)
    ? DEGREES.filter((d) => listed.includes(d))
    : [];
  const rotation = field(saved, "keyRotation");
  const cadence = field(saved, "cadence");
  const resolution = field(saved, "resolution");
  const settings: DegreeSettings = {
    degrees: degrees.length >= MIN_DEGREES ? degrees : STARTING_DEGREES,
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
  for (const degree of DEGREES) {
    const entry = field(savedTally, String(degree));
    const answered = count(field(entry, "answered"));
    const correct = Math.min(count(field(entry, "correct")), answered);
    tally[degree] = { answered, correct };
  }
  return startDegreeQuiz(random, settings, tally);
}
