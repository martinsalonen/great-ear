import {
  ALL_INTERVALS,
  DEFAULT_KEY,
  DIRECTIONS,
  createQuestion,
  pickDirection,
  rootNote,
  spellTonic,
  type Direction,
  type DirectionMode,
  type IntervalName,
  type IntervalQuestion,
  type Key,
  type Scale,
} from "./intervals";
import { accuracy } from "./stats";

/** How often one interval was asked and answered correctly. */
export interface IntervalTally {
  answered: number;
  correct: number;
}

/** The tally of every interval, in one direction. */
export type IntervalTallies = Record<IntervalName, IntervalTally>;

/** Ascending and descending are counted apart: one is often harder. */
export type Tally = Record<Direction, IntervalTallies>;

export interface AnswerResult {
  chosen: IntervalName;
  correct: boolean;
}

/**
 * The whole quiz. Every function below returns a new state and leaves the
 * one it was given unchanged, so the UI can keep it in React state.
 */
export interface QuizState {
  /** Which directions new questions are asked in. */
  mode: DirectionMode;
  /** The tonic and octave new questions start from. */
  key: Key;
  /** Major or (natural) minor: which intervals are asked. */
  scale: Scale;
  question: IntervalQuestion;
  tally: Tally;
  /** The answer to the current question, or null if not answered yet. */
  lastResult: AnswerResult | null;
}

export function emptyTally(): Tally {
  const tally = {} as Tally;
  for (const direction of DIRECTIONS) {
    tally[direction] = {} as IntervalTallies;
    for (const { name } of ALL_INTERVALS) {
      tally[direction][name] = { answered: 0, correct: 0 };
    }
  }
  return tally;
}

function newQuestion(
  mode: DirectionMode,
  key: Key,
  scale: Scale,
  random: () => number,
  previous?: IntervalName,
): IntervalQuestion {
  const direction = pickDirection(mode, random);
  return createQuestion(random, previous, direction, rootNote(key), scale);
}

export function startQuiz(
  random: () => number = Math.random,
  mode: DirectionMode = "ascending",
  key: Key = DEFAULT_KEY,
  scale: Scale = "major",
): QuizState {
  const spelled = { ...key, tonic: spellTonic(key.tonic, scale) };
  return {
    mode,
    key: spelled,
    scale,
    question: newQuestion(mode, spelled, scale, random),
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

/** Moves on to a new question, never the same interval twice in a row. */
export function nextQuestion(
  state: QuizState,
  random: () => number = Math.random,
): QuizState {
  return {
    ...state,
    question: newQuestion(
      state.mode,
      state.key,
      state.scale,
      random,
      state.question.interval,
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
  if (mode === "both" || mode === state.question.direction) {
    return { ...state, mode };
  }
  return {
    ...state,
    mode,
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
 * Switches to another key (tonic or octave). The current question is in
 * the old key, so a new one replaces it, even if it was answered. The tally
 * is kept: an interval is the same skill in every key. The tonic is
 * respelled for the scale, so D♭ in a minor scale becomes C♯.
 */
export function changeKey(
  state: QuizState,
  key: Key,
  random: () => number = Math.random,
): QuizState {
  const spelled = { ...key, tonic: spellTonic(key.tonic, state.scale) };
  if (
    spelled.tonic === state.key.tonic &&
    spelled.octave === state.key.octave
  ) {
    return state;
  }
  return {
    ...state,
    key: spelled,
    question: newQuestion(
      state.mode,
      spelled,
      state.scale,
      random,
      state.question.interval,
    ),
    lastResult: null,
  };
}

/**
 * Switches between major and minor. The tonic stays on the same piano key
 * but is respelled for the scale (D♭ major becomes C♯ minor), and a new
 * question replaces the current one, as for a new key. The tally is kept.
 */
export function changeScale(
  state: QuizState,
  scale: Scale,
  random: () => number = Math.random,
): QuizState {
  if (scale === state.scale) return state;
  const key = { ...state.key, tonic: spellTonic(state.key.tonic, scale) };
  return {
    ...state,
    key,
    scale,
    question: newQuestion(
      state.mode,
      key,
      scale,
      random,
      state.question.interval,
    ),
    lastResult: null,
  };
}

/** Totals over all intervals, in both directions. */
export function totals(tally: Tally): IntervalTally {
  let answered = 0;
  let correct = 0;
  for (const direction of DIRECTIONS) {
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
