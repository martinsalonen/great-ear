import {
  INTERVALS,
  createQuestion,
  type IntervalName,
  type IntervalQuestion,
} from "./intervals";
import { accuracy } from "./stats";

/** How often one interval was asked and answered correctly. */
export interface IntervalTally {
  answered: number;
  correct: number;
}

export type Tally = Record<IntervalName, IntervalTally>;

export interface AnswerResult {
  chosen: IntervalName;
  correct: boolean;
}

/**
 * The whole quiz. Every function below returns a new state and leaves the
 * one it was given unchanged, so the UI can keep it in React state.
 */
export interface QuizState {
  question: IntervalQuestion;
  tally: Tally;
  /** The answer to the current question, or null if not answered yet. */
  lastResult: AnswerResult | null;
}

export function emptyTally(): Tally {
  const tally = {} as Tally;
  for (const { name } of INTERVALS) tally[name] = { answered: 0, correct: 0 };
  return tally;
}

export function startQuiz(random: () => number = Math.random): QuizState {
  return {
    question: createQuestion(random),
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

  const asked = state.question.interval;
  const correct = chosen === asked;
  const before = state.tally[asked];
  return {
    ...state,
    tally: {
      ...state.tally,
      [asked]: {
        answered: before.answered + 1,
        correct: before.correct + (correct ? 1 : 0),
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
    question: createQuestion(random, state.question.interval),
    lastResult: null,
  };
}

/** Totals over all intervals. */
export function totals(tally: Tally): IntervalTally {
  let answered = 0;
  let correct = 0;
  for (const { name } of INTERVALS) {
    answered += tally[name].answered;
    correct += tally[name].correct;
  }
  return { answered, correct };
}

/** Accuracy for one interval, as a whole percentage (0 if never asked). */
export function intervalAccuracy(tally: Tally, name: IntervalName): number {
  return accuracy(tally[name].correct, tally[name].answered);
}
