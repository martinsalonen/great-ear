import {
  ALL_INTERVALS,
  DEFAULT_KEY,
  OCTAVES,
  TONICS,
  WAYS,
  createQuestion,
  pickDirection,
  pickOther,
  rootNote,
  type DirectionMode,
  type IntervalName,
  type IntervalQuestion,
  type Key,
  type Octave,
  type Scale,
  type Sound,
  type Way,
} from "./intervals";
import { accuracy } from "./stats";

/** How often one interval was asked and answered correctly. */
export interface IntervalTally {
  answered: number;
  correct: number;
}

/** The tally of every interval, in one direction. */
export type IntervalTallies = Record<IntervalName, IntervalTally>;

/**
 * Ascending, descending and harmonic are counted apart: each is a different
 * skill, and one is often harder.
 */
export type Tally = Record<Way, IntervalTallies>;

/**
 * How often the root (or the octave) changes by itself: never ("manual"), or
 * after this many questions.
 */
export const ROTATIONS = ["manual", 1, 5, 10, 20] as const;

export type Rotation = (typeof ROTATIONS)[number];

export interface Rotations {
  root: Rotation;
  octave: Rotation;
}

/** What changed by itself for the current question. */
export type AutoChange = "root" | "octave" | "both";

export interface AnswerResult {
  chosen: IntervalName;
  correct: boolean;
}

/**
 * The whole quiz. Every function below returns a new state and leaves the
 * one it was given unchanged, so the UI can keep it in React state.
 */
export interface QuizState {
  /** Melodic (one note after the other) or harmonic (together). */
  sound: Sound;
  /** Which directions new melodic questions are asked in. */
  mode: DirectionMode;
  /** The root and octave new questions start from. */
  key: Key;
  /** Which group of intervals is asked, named after its scale. */
  scale: Scale;
  /** How often the root and the octave change by themselves. */
  rotation: Rotations;
  /**
   * Questions asked from the current root and in the current octave,
   * counting the current question. A change starts the count again.
   */
  askedInRoot: number;
  askedInOctave: number;
  /** Set when the current question's root or octave changed by itself. */
  autoChange: AutoChange | null;
  question: IntervalQuestion;
  tally: Tally;
  /** The answer to the current question, or null if not answered yet. */
  lastResult: AnswerResult | null;
}

export function emptyTally(): Tally {
  const tally = {} as Tally;
  for (const direction of WAYS) {
    tally[direction] = {} as IntervalTallies;
    for (const { name } of ALL_INTERVALS) {
      tally[direction][name] = { answered: 0, correct: 0 };
    }
  }
  return tally;
}

/**
 * A harmonic question has no direction to pick. The quiz has no key, so
 * notes always get their plain names.
 */
function newQuestion(
  mode: DirectionMode,
  key: Key,
  scale: Scale,
  random: () => number,
  previous?: IntervalName,
  sound: Sound = "melodic",
): IntervalQuestion {
  const direction: Way =
    sound === "harmonic" ? "harmonic" : pickDirection(mode, random);
  return createQuestion(
    random,
    previous,
    direction,
    rootNote(key),
    scale,
    true,
  );
}

/**
 * A random root in the given octave: where the app starts. `startQuiz`
 * itself defaults to middle C, so tests can rely on it.
 */
export function randomKey(
  random: () => number = Math.random,
  octave: Octave = DEFAULT_KEY.octave,
): Key {
  // Nothing to avoid yet, so any of the 12.
  const root = pickOther<Key["root"] | undefined>(TONICS, undefined, random);
  return { root: root ?? DEFAULT_KEY.root, octave };
}

export function startQuiz(
  random: () => number = Math.random,
  mode: DirectionMode = "ascending",
  key: Key = DEFAULT_KEY,
  scale: Scale = "major",
  sound: Sound = "melodic",
): QuizState {
  return {
    sound,
    mode,
    key,
    scale,
    rotation: { root: "manual", octave: "manual" },
    askedInRoot: 1,
    askedInOctave: 1,
    autoChange: null,
    question: newQuestion(mode, key, scale, random, undefined, sound),
    tally: emptyTally(),
    lastResult: null,
  };
}

/**
 * Records an answer to the current question. A second answer to the same
 * question is ignored, so double clicks can't count twice.
 */
export function answerQuestion(
  state: QuizState,
  chosen: IntervalName,
): QuizState {
  if (state.lastResult) return state;

  const { interval: asked, direction } = state.question;
  const correct = chosen === asked;
  const before = state.tally[direction][asked];
  return {
    ...state,
    tally: {
      ...state.tally,
      [direction]: {
        ...state.tally[direction],
        [asked]: {
          answered: before.answered + 1,
          correct: before.correct + (correct ? 1 : 0),
        },
      },
    },
    lastResult: { chosen, correct },
  };
}

/** Whether a rotation is due after `asked` questions. */
function due(rotation: Rotation, asked: number): boolean {
  return rotation !== "manual" && asked >= rotation;
}

/**
 * Moves on to a new question, never the same interval twice in a row. If
 * the key or octave is due to change by itself, the new question is in a
 * different, randomly picked tonic or octave.
 */
export function nextQuestion(
  state: QuizState,
  random: () => number = Math.random,
): QuizState {
  const newRoot = due(state.rotation.root, state.askedInRoot);
  const newOctave = due(state.rotation.octave, state.askedInOctave);
  let key = state.key;
  if (newRoot) {
    key = { ...key, root: pickOther(TONICS, key.root, random) };
  }
  if (newOctave) {
    key = { ...key, octave: pickOther(OCTAVES, key.octave, random) };
  }
  return {
    ...state,
    key,
    askedInRoot: newRoot ? 1 : state.askedInRoot + 1,
    askedInOctave: newOctave ? 1 : state.askedInOctave + 1,
    autoChange:
      newRoot && newOctave
        ? "both"
        : newRoot
          ? "root"
          : newOctave
            ? "octave"
            : null,
    question: newQuestion(
      state.mode,
      key,
      state.scale,
      random,
      state.question.interval,
      state.sound,
    ),
    lastResult: null,
  };
}

/**
 * Switches the direction mode. The current question stays if the new mode
 * still asks its direction (ascending → both, for example); otherwise a new
 * question replaces it. The tally is kept either way.
 */
export function changeMode(
  state: QuizState,
  mode: DirectionMode,
  random: () => number = Math.random,
): QuizState {
  if (mode === state.mode) return state;
  // Harmonic questions have no direction: the mode is kept for later.
  if (
    state.sound === "harmonic" ||
    mode === "both" ||
    mode === state.question.direction
  ) {
    return { ...state, mode };
  }
  return {
    ...state,
    mode,
    autoChange: null,
    question: newQuestion(
      mode,
      state.key,
      state.scale,
      random,
      state.question.interval,
    ),
    lastResult: null,
  };
}

/**
 * Switches between melodic and harmonic. The current question is played the
 * other way, so a new one replaces it. The tally is kept, and the direction
 * mode is remembered for going back to melodic.
 */
export function changeSound(
  state: QuizState,
  sound: Sound,
  random: () => number = Math.random,
): QuizState {
  if (sound === state.sound) return state;
  return {
    ...state,
    sound,
    autoChange: null,
    question: newQuestion(
      state.mode,
      state.key,
      state.scale,
      random,
      state.question.interval,
      sound,
    ),
    lastResult: null,
  };
}

/**
 * Switches to another octave. The current question is in the old one, so a
 * new one replaces it, even if it was answered. The root and the tally are
 * kept: an interval is the same skill in every octave.
 */
export function changeOctave(
  state: QuizState,
  octave: Octave,
  random: () => number = Math.random,
): QuizState {
  if (octave === state.key.octave) return state;
  const key = { ...state.key, octave };
  return {
    ...state,
    key,
    // An octave you pick yourself starts the count again.
    askedInOctave: 1,
    autoChange: null,
    question: newQuestion(
      state.mode,
      key,
      state.scale,
      random,
      state.question.interval,
      state.sound,
    ),
    lastResult: null,
  };
}

/**
 * Switches to another group of intervals (major, minor, chromatic, …). A new
 * question from the new group replaces the current one. The root and the
 * tally are kept.
 */
export function changeScale(
  state: QuizState,
  scale: Scale,
  random: () => number = Math.random,
): QuizState {
  if (scale === state.scale) return state;
  return {
    ...state,
    scale,
    autoChange: null,
    question: newQuestion(
      state.mode,
      state.key,
      scale,
      random,
      state.question.interval,
      state.sound,
    ),
    lastResult: null,
  };
}

/**
 * Sets how often the root and octave change by themselves. The count starts
 * again from the current question for whichever setting changed.
 */
export function changeRotation(
  state: QuizState,
  rotation: Partial<Rotations>,
): QuizState {
  const next = { ...state.rotation, ...rotation };
  if (
    next.root === state.rotation.root &&
    next.octave === state.rotation.octave
  ) {
    return state;
  }
  return {
    ...state,
    rotation: next,
    askedInRoot: next.root === state.rotation.root ? state.askedInRoot : 1,
    askedInOctave:
      next.octave === state.rotation.octave ? state.askedInOctave : 1,
  };
}

/** Clears every count, keeping the settings and the current question. */
export function resetTally(state: QuizState): QuizState {
  return { ...state, tally: emptyTally() };
}

/** Totals over all intervals, played every way. */
export function totals(tally: Tally): IntervalTally {
  let answered = 0;
  let correct = 0;
  for (const direction of WAYS) {
    for (const { name } of ALL_INTERVALS) {
      answered += tally[direction][name].answered;
      correct += tally[direction][name].correct;
    }
  }
  return { answered, correct };
}

/**
 * Accuracy for one interval in one direction's tallies, as a whole
 * percentage (0 if never asked).
 */
export function intervalAccuracy(
  tallies: IntervalTallies,
  name: IntervalName,
): number {
  return accuracy(tallies[name].correct, tallies[name].answered);
}
