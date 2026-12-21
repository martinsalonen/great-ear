import { VOICINGS, otherTonic, type Voicing } from "./degrees";
import type { Tonic } from "./intervals";
import {
  generateMelody,
  melodyStep,
  type MelodyDegree,
  type MelodyHistory,
  type Tune,
} from "./melodies";
import {
  adjacentDrill,
  melodyCourseComplete,
  melodyLength,
  scoreMelody,
  startDrill,
  type Drill,
  type MelodyProgress,
} from "./melodyProgress";

export const RECALL_HEARINGS = 3;

export interface MelodyQuestion {
  tonic: Tonic;
  voicing: Voicing;
  /** Retain the original rules while reviewing an answer that moved on. */
  step: number;
  drill: Drill;
  /** After completion we keep asking Recall questions without another pass. */
  courseWasComplete: boolean;
  notes: Tune;
  introduce: boolean;
}

export interface MelodyTally {
  answered: number;
  correct: number;
}

export interface MelodyStats {
  degrees: Partial<Record<MelodyDegree, MelodyTally>>;
  tunes: MelodyTally;
}

export interface MelodyQuizState {
  progress: MelodyProgress;
  stats: MelodyStats;
  history: MelodyHistory;
  question: MelodyQuestion;
  inKey: number;
  /** Includes the given do, if any. Retained for comparison. */
  entered: Tune;
  lastResult: { correct: readonly (boolean | null)[]; perfect: boolean } | null;
  hearings: number;
  /** Pending includes piano loading, examples and the cadence. */
  playback: "idle" | "pending" | "playing";
}

function ask(
  progress: MelodyProgress,
  stats: MelodyStats,
  history: MelodyHistory,
  tonic: Tonic,
  inKey: number,
  introduce: boolean,
  random: () => number,
): MelodyQuizState {
  const { step, drill } = progress;
  const rules = melodyStep(step);
  const voicing = VOICINGS[Math.floor(random() * VOICINGS.length)];
  if (voicing === undefined) throw new RangeError("invalid voicing draw");
  const notes = generateMelody(rules, melodyLength(progress), history, random);
  return {
    progress,
    stats,
    history,
    question: {
      step,
      drill: drill === "complete" ? "recall" : drill,
      courseWasComplete: melodyCourseComplete(progress),
      tonic,
      voicing,
      notes,
      introduce,
    },
    inKey,
    entered: rules.given ? notes.slice(0, 1) : [],
    lastResult: null,
    hearings: 0,
    playback: "idle",
  };
}

function emptyStats(): MelodyStats {
  return { degrees: {}, tunes: { answered: 0, correct: 0 } };
}

function emptyHistory(): MelodyHistory {
  return { recent: [], missed: new Set() };
}

/** Reset the tallies and the answers used to weight questions together. */
export function resetMelodyStats(state: MelodyQuizState): MelodyQuizState {
  return { ...state, stats: emptyStats(), history: emptyHistory() };
}

export function startMelodyCourse(
  random: () => number = Math.random,
  progress: MelodyProgress = startDrill(),
  stats: MelodyStats = emptyStats(),
): MelodyQuizState {
  return ask(
    progress,
    stats,
    emptyHistory(),
    otherTonic(undefined, random),
    1,
    progress.drill === "practice" && progress.completed === 0,
    random,
  );
}

/** Unlimited in Practice and when comparing a completed answer. */
export function hearingsLeft(state: MelodyQuizState): number {
  return state.question.drill === "recall" && !state.lastResult
    ? RECALL_HEARINGS - state.hearings
    : Infinity;
}

/** Lock the question before loading. After an answer each comparison
 * replaces the previous one, even while the piano is still playing. */
export function requestPlayback(state: MelodyQuizState): MelodyQuizState {
  if (
    !state.lastResult &&
    (state.playback !== "idle" || hearingsLeft(state) === 0)
  ) {
    return state;
  }
  return { ...state, playback: "pending" };
}

/** Called at the question playback's hearingAt time. */
export function melodyStarted(state: MelodyQuizState): MelodyQuizState {
  if (state.playback !== "pending") return state;
  return {
    ...state,
    playback: "playing",
    hearings: state.lastResult ? state.hearings : state.hearings + 1,
  };
}

/** Also releases the controls after a failed load, without charging a hearing. */
export function playbackEnded(state: MelodyQuizState): MelodyQuizState {
  return { ...state, playback: "idle" };
}

/** Hear the first play in full, then keep entry and undo available on replay. */
export function canEnter(state: MelodyQuizState): boolean {
  const firstPlaying = state.playback === "playing" && state.hearings === 1;
  return state.hearings > 0 && !firstPlaying && !state.lastResult;
}

export function takeBack(state: MelodyQuizState): MelodyQuizState {
  const given = melodyStep(state.question.step).given ? 1 : 0;
  if (!canEnter(state) || state.entered.length <= given) return state;
  return { ...state, entered: state.entered.slice(0, -1) };
}

function add(tally: MelodyTally | undefined, right: boolean): MelodyTally {
  return {
    answered: (tally?.answered ?? 0) + 1,
    correct: (tally?.correct ?? 0) + Number(right),
  };
}

export function noteTotals(stats: MelodyStats): MelodyTally {
  return Object.values(stats.degrees).reduce(
    (sum, t) => ({
      answered: sum.answered + t.answered,
      correct: sum.correct + t.correct,
    }),
    { answered: 0, correct: 0 },
  );
}

/** Silent entry. Only the last tap changes stats, progress and session history. */
export function enterNote(
  state: MelodyQuizState,
  degree: MelodyDegree,
): MelodyQuizState {
  const { step, notes } = state.question;
  if (!canEnter(state) || !melodyStep(step).degrees.includes(degree)) {
    return state;
  }
  const entered = [...state.entered, degree];
  if (entered.length < notes.length) return { ...state, entered };
  const { result, progress } = scoreMelody(state.progress, notes, entered);
  const degrees = { ...state.stats.degrees };
  const missed = new Set(state.history.missed);
  notes.forEach((asked, i) => {
    const right = result.correct[i];
    if (right == null) return;
    degrees[asked] = add(degrees[asked], right);
    if (right) missed.delete(asked);
    else missed.add(asked);
  });
  return {
    ...state,
    progress,
    entered,
    lastResult: result,
    stats: { degrees, tunes: add(state.stats.tunes, result.perfect) },
    history: { missed, recent: [...state.history.recent.slice(-2), notes] },
  };
}

export function nextMelodyQuestion(
  state: MelodyQuizState,
  random: () => number = Math.random,
): MelodyQuizState {
  if (!state.lastResult) return state;
  const { progress, question, inKey } = state;
  const introduce = question.step !== progress.step;
  const change = introduce || progress.drill !== "practice" || inKey >= 5;
  return ask(
    progress,
    state.stats,
    state.history,
    change ? otherTonic(question.tonic, random) : question.tonic,
    change ? 1 : inKey + 1,
    introduce,
    random,
  );
}

export function stepMelodyBy(
  state: MelodyQuizState,
  by: 1 | -1,
  random: () => number = Math.random,
): MelodyQuizState {
  const progress = adjacentDrill(state.progress, by);
  if (!progress) return state;
  return ask(
    progress,
    state.stats,
    state.history,
    otherTonic(state.question.tonic, random),
    1,
    progress.step !== state.question.step,
    random,
  );
}
