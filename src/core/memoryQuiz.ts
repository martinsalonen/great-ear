import { otherTonic } from "./degrees";
import type { Tonic } from "./intervals";
import { generateMemoryPair, type MemoryPair } from "./musicalMemory";
import { RIGHT_POINTS, WRONG_POINTS } from "./progress";

export const MEMORY_POINTS = 8;
export const LENGTHS = [4, 5, 6] as const;
export const COMPLETE = 2 * LENGTHS.length;

export interface MemoryProgress {
  /** Zero-based, Practice then One listen for each length. */
  drill: number;
  points: number;
  example: boolean;
  answered: number;
  correct: number;
}

export interface MemoryQuestion extends MemoryPair {
  tonic: Tonic;
  drill: number;
  example: boolean;
}

export interface MemoryQuiz {
  progress: MemoryProgress;
  question: MemoryQuestion;
  busy: boolean;
  heard: boolean;
  chosen: number | null;
}

const example: MemoryPair = {
  first: [1, 2, 3, 2],
  second: [1, 2, 5, 2],
  changed: 2,
};

export function oneListen(drill: number) {
  return drill === COMPLETE || drill % 2 === 1;
}

export function askMemory(
  progress: MemoryProgress,
  random: () => number = Math.random,
): MemoryQuiz {
  const { drill, example: demo } = progress;
  // Continue with the last One listen drill after the course.
  const length = LENGTHS[Math.floor(drill / 2)] ?? 6;
  return {
    progress,
    question: {
      ...(demo ? example : generateMemoryPair(length, random)),
      tonic: demo ? "C" : otherTonic(undefined, random),
      drill,
      example: demo,
    },
    busy: false,
    heard: false,
    chosen: null,
  };
}

export function canPlayMemory(state: MemoryQuiz) {
  return (
    state.chosen !== null ||
    (!state.busy && (!state.heard || !oneListen(state.question.drill)))
  );
}

export function canAnswerMemory(state: MemoryQuiz) {
  return state.heard && !state.busy && state.chosen === null;
}

export function answerMemory(state: MemoryQuiz, chosen: number): MemoryQuiz {
  const { question, progress } = state;
  if (
    !canAnswerMemory(state) ||
    !Number.isInteger(chosen) ||
    chosen < 0 ||
    chosen >= question.first.length
  )
    return state;
  if (question.example)
    return { ...state, chosen, progress: { ...progress, example: false } };
  const right = chosen === question.changed;
  let { points, drill } = progress;
  if (drill < COMPLETE) {
    points = Math.max(0, points + (right ? RIGHT_POINTS : -WRONG_POINTS));
    if (points >= MEMORY_POINTS) {
      drill++;
      points = 0;
    }
  }
  return {
    ...state,
    chosen,
    progress: {
      ...progress,
      drill,
      points,
      answered: progress.answered + 1,
      correct: progress.correct + Number(right),
    },
  };
}

export function stepMemory(
  state: MemoryQuiz,
  by: -1 | 1,
  random: () => number = Math.random,
): MemoryQuiz {
  const drill = state.progress.drill + by;
  if (state.busy || state.progress.example || drill < 0 || drill >= COMPLETE)
    return state;
  return askMemory({ ...state.progress, drill, points: 0 }, random);
}

export function saveMemory(progress: MemoryProgress) {
  return { version: 1, progress };
}

/** Only completed answers survive a visit. Never restore a partly heard pair. */
export function readMemory(data: unknown): MemoryProgress {
  const start = { drill: 0, points: 0, example: true, answered: 0, correct: 0 };
  if (
    !data ||
    typeof data !== "object" ||
    !("version" in data) ||
    data.version !== 1 ||
    !("progress" in data)
  )
    return start;
  const p = data.progress as Partial<MemoryProgress> | null;
  if (!p) return start;
  function count(n: unknown): n is number {
    return typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
  }
  const { drill, points, answered, correct } = p;
  if (
    !count(drill) ||
    drill > COMPLETE ||
    !count(points) ||
    points >= MEMORY_POINTS ||
    (drill === COMPLETE && points !== 0) ||
    typeof p.example !== "boolean" ||
    (p.example && (drill !== 0 || points !== 0))
  )
    return start;
  const valid = count(answered) && count(correct) && correct <= answered;
  return {
    drill,
    points,
    example: p.example,
    answered: valid ? answered : 0,
    correct: valid ? correct : 0,
  };
}
