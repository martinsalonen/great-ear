import { otherTonic } from "./degrees";
import type { Tonic } from "./intervals";
import { NEWEST_ANSWERS } from "./progress";
import {
  COURSE_START,
  FINAL_PROGRESSION_STEP,
  TO_MOVE_ON,
  atProgressionPlace,
  chordsAt,
  drillsAt,
  finalProgressionPlace,
  goToProgressionStep,
  newestAt,
  progressionDrillRules,
  progressionPlaceOf,
  recordProgressionAnswers,
  type ProgressionStepProgress,
} from "./progressionProgress";
import {
  LENGTHS,
  NUMERALS,
  canMake,
  progressionQuestion,
  type Length,
  type Numeral,
  type ProgressionQuestion,
} from "./progressions";
import { ROTATIONS, newestBoost, type Rotation } from "./quiz";
import { HISTORY, recordInHistory, weightOf, type History } from "./weighting";

/**
 * The chord-progressions exercise's state (#164): a pure value, as the
 * other exercises' are.
 */

export interface ProgressionSettings {
  /** The chords asked, in order; I is always one. */
  chosen: readonly Numeral[];
  /** How many chords a progression has, the given I included. */
  length: Length;
  /** How often the key changes by itself. */
  keyRotation: Rotation;
}

/**
 * Free practice starts with the five commonest chords; iii and vii° are
 * switched on in the settings (Claude's choice, #164).
 */
export const DEFAULT_PROGRESSION_SETTINGS: ProgressionSettings = {
  chosen: ["I", "ii", "IV", "V", "vi"],
  length: 4,
  keyRotation: 1,
};

export interface ProgressionTally {
  answered: number;
  correct: number;
}

/** Answers per chord. */
export type ProgressionTallies = Record<Numeral, ProgressionTally>;

/** A question's answer: a chord per slot after the given I. */
export interface ProgressionResult {
  chosen: readonly Numeral[];
  correct: readonly boolean[];
}

/** Each chord's last answers (weighting.ts); one way of playing. */
export type ProgressionHistory = History<"major", Numeral>;

export interface ProgressionQuizState {
  settings: ProgressionSettings;
  question: ProgressionQuestion;
  /** Questions in this key so far, the current one included. */
  inKey: number;
  /** The chords entered so far for the slots after I, before the answer. */
  entered: readonly Numeral[];
  lastResult: ProgressionResult | null;
  tally: ProgressionTallies;
  progressive: boolean;
  progress: ProgressionStepProgress;
  /** The step whose introduction plays at Next (or at the first Play). */
  introduced: number | null;
  /** The drill reached (from 1), or "complete", until the next answer. */
  reached: number | "complete" | null;
  history: ProgressionHistory;
}

export function emptyProgressionTallies(): ProgressionTallies {
  const tally = {} as ProgressionTallies;
  for (const numeral of NUMERALS) tally[numeral] = { answered: 0, correct: 0 };
  return tally;
}

export interface ProgressionCourse {
  progressive: boolean;
  progress: ProgressionStepProgress;
  history: ProgressionHistory;
}

const NO_COURSE: ProgressionCourse = {
  progressive: false,
  progress: COURSE_START,
  history: {},
};

/**
 * How likely each chord is to come next, where the rules leave a choice:
 * the ones you miss more often, and in the course a later step's new
 * chord more often still.
 */
function weights(state: ProgressionQuizState): (numeral: Numeral) => number {
  const newest = state.progressive ? newestAt(state.progress.step) : [];
  const boosted = newest.length === 1 ? newest[0] : undefined;
  const boost = newestBoost(state.settings.chosen.length);
  return (numeral) =>
    weightOf(state.history, "major", numeral) *
    (numeral === boosted ? boost : 1);
}

function ask(
  state: ProgressionQuizState,
  tonic: Tonic,
  random: () => number,
): ProgressionQuestion {
  const { chosen, length } = state.settings;
  return progressionQuestion(tonic, chosen, length, random, weights(state));
}

/** The first question, in a random key. */
export function startProgressionQuiz(
  random: () => number = Math.random,
  settings: ProgressionSettings = DEFAULT_PROGRESSION_SETTINGS,
  tally: ProgressionTallies = emptyProgressionTallies(),
  course: ProgressionCourse = NO_COURSE,
): ProgressionQuizState {
  const blank: ProgressionQuizState = {
    settings,
    question: progressionQuestion(
      otherTonic(undefined, random),
      settings.chosen,
      settings.length,
      random,
    ),
    inKey: 1,
    entered: [],
    lastResult: null,
    tally,
    progressive: false,
    progress: course.progress,
    introduced: null,
    reached: null,
    history: course.history,
  };
  return course.progressive
    ? setProgressionProgressive(blank, true, random)
    : blank;
}

/** A first visit: the course, with step 1's chords introduced first. */
export function startProgressionCourse(
  random: () => number = Math.random,
): ProgressionQuizState {
  const state = startProgressionQuiz(
    random,
    DEFAULT_PROGRESSION_SETTINGS,
    emptyProgressionTallies(),
    { ...NO_COURSE, progressive: true },
  );
  return { ...state, introduced: 1 };
}

/** How many chords are answered: all but the given I. */
export function slotsToAnswer(state: ProgressionQuizState): number {
  return state.question.chords.length - 1;
}

/**
 * Enters a chord in the next slot. Filling the last one answers the
 * question; only that first answer counts, in the stats and the course.
 */
export function enterChord(
  state: ProgressionQuizState,
  numeral: Numeral,
): ProgressionQuizState {
  if (state.lastResult || !state.settings.chosen.includes(numeral)) {
    return state;
  }
  const entered = [...state.entered, numeral];
  if (entered.length < slotsToAnswer(state)) return { ...state, entered };
  return answerProgression({ ...state, entered: [] }, entered);
}

/** Backspace: takes the last chord entered back. */
export function takeBack(state: ProgressionQuizState): ProgressionQuizState {
  if (state.lastResult || state.entered.length === 0) return state;
  return { ...state, entered: state.entered.slice(0, -1) };
}

function answerProgression(
  state: ProgressionQuizState,
  chosen: readonly Numeral[],
): ProgressionQuizState {
  const asked = state.question.chords.slice(1);
  const correct = asked.map((numeral, index) => chosen[index] === numeral);
  const tally = { ...state.tally };
  let history = state.history;
  asked.forEach((numeral, index) => {
    const picked = chosen[index] ?? numeral;
    const before = tally[numeral];
    tally[numeral] = {
      answered: before.answered + 1,
      correct: before.correct + (correct[index] ? 1 : 0),
    };
    history = recordInHistory(history, "major", numeral, picked);
  });
  const answered: ProgressionQuizState = {
    ...state,
    entered: [],
    lastResult: { chosen, correct },
    tally,
    history,
    introduced: null,
    reached: null,
  };
  if (!state.progressive) return answered;
  const result = recordProgressionAnswers(
    state.progress,
    asked.map((numeral, index) => ({
      asked: numeral,
      chosen: chosen[index] ?? numeral,
    })),
  );
  return followCourse({
    ...answered,
    progress: result.progress,
    introduced: result.added,
    reached: result.completed ? "complete" : result.drillReached,
  });
}

/** The next question: the key changes after `keyRotation` questions. */
export function nextProgressionQuestion(
  state: ProgressionQuizState,
  random: () => number = Math.random,
): ProgressionQuizState {
  const { settings, question, inKey } = state;
  const { keyRotation } = settings;
  const changeKey = keyRotation !== "manual" && inKey >= keyRotation;
  const tonic = changeKey ? otherTonic(question.tonic, random) : question.tonic;
  const next: ProgressionQuizState = {
    ...state,
    inKey: changeKey ? 1 : inKey + 1,
    entered: [],
    lastResult: null,
  };
  return { ...next, question: ask(next, tonic, random) };
}

/**
 * In progressive practice, sets the chords, length and key changes to the
 * current drill's. An unanswered question that no longer fits is replaced
 * in the same key.
 */
function followCourse(
  state: ProgressionQuizState,
  random: () => number = Math.random,
): ProgressionQuizState {
  if (!state.progressive) return state;
  const rules = progressionDrillRules(state.progress);
  const settings: ProgressionSettings = {
    chosen: chordsAt(state.progress.step),
    length: rules.length,
    keyRotation: rules.keyRotation,
  };
  const followed = { ...state, settings };
  const { question } = state;
  const fits =
    question.chords.length === settings.length &&
    question.chords.every((n) => settings.chosen.includes(n));
  if (state.lastResult || fits) return followed;
  return {
    ...followed,
    entered: [],
    question: ask(followed, question.tonic, random),
  };
}

/** Turns progressive practice on or off; the course's place is kept. */
export function setProgressionProgressive(
  state: ProgressionQuizState,
  on: boolean,
  random: () => number = Math.random,
): ProgressionQuizState {
  if (on === state.progressive) return state;
  const cleared: ProgressionQuizState = {
    ...state,
    progressive: on,
    introduced: null,
    reached: null,
  };
  return on ? followCourse(cleared, random) : cleared;
}

/** ‹ and ›: one drill down or up the course, from no answers. */
export function stepProgressionBy(
  state: ProgressionQuizState,
  by: 1 | -1,
  random: () => number = Math.random,
): ProgressionQuizState {
  if (!state.progressive) return state;
  const place = progressionPlaceOf(state.progress) + by;
  if (place < 1 || place > finalProgressionPlace()) return state;
  const moved = followCourse({
    ...state,
    progress: atProgressionPlace(place),
    lastResult: null,
    reached: null,
    introduced: null,
  });
  return {
    ...moved,
    entered: [],
    question: ask(moved, moved.question.tonic, random),
    inKey: 1,
  };
}

/** What changing a setting by hand clears: it leaves the course. */
function leftCourse(
  state: ProgressionQuizState,
): Partial<ProgressionQuizState> {
  return state.progressive
    ? { progressive: false, introduced: null, reached: null }
    : {};
}

/**
 * Whether switching a chord on or off is allowed: I always stays, and the
 * chords left must make progressions of the length (#164's review).
 */
export function canToggle(
  settings: ProgressionSettings,
  numeral: Numeral,
): boolean {
  if (numeral === "I") return false;
  return canMake(toggled(settings.chosen, numeral), settings.length);
}

function toggled(chosen: readonly Numeral[], numeral: Numeral): Numeral[] {
  const on = chosen.includes(numeral);
  return NUMERALS.filter((n) => (n === numeral ? !on : chosen.includes(n)));
}

/**
 * Switches a chord on or off. An unanswered question is replaced so the
 * change is heard at once. Leaves the course.
 */
export function toggleNumeral(
  state: ProgressionQuizState,
  numeral: Numeral,
  random: () => number = Math.random,
): ProgressionQuizState {
  if (!canToggle(state.settings, numeral)) return state;
  return changeProgressionSettings(
    state,
    { chosen: toggled(state.settings.chosen, numeral) },
    random,
  );
}

/** Whether the chords chosen can make progressions of a length. */
export function canUseLength(
  settings: ProgressionSettings,
  length: Length,
): boolean {
  return canMake(settings.chosen, length);
}

/**
 * Changes the chords, length or key changes, from the next question; an
 * unanswered question is replaced so the change is heard at once. A
 * change that can't make a progression is ignored. Leaves the course, as
 * its drills set them.
 */
export function changeProgressionSettings(
  state: ProgressionQuizState,
  change: Partial<ProgressionSettings>,
  random: () => number = Math.random,
): ProgressionQuizState {
  const settings = { ...state.settings, ...change };
  if (!canMake(settings.chosen, settings.length)) return state;
  const changed: ProgressionQuizState = {
    ...state,
    ...leftCourse(state),
    settings,
  };
  if (state.lastResult) return changed;
  return {
    ...changed,
    entered: [],
    question: ask(changed, state.question.tonic, random),
  };
}

export function resetProgressionTally(
  state: ProgressionQuizState,
): ProgressionQuizState {
  return { ...state, tally: emptyProgressionTallies(), history: {} };
}

/** All answers together. */
export function progressionTotals(tally: ProgressionTallies): ProgressionTally {
  let answered = 0;
  let correct = 0;
  for (const numeral of NUMERALS) {
    answered += tally[numeral].answered;
    correct += tally[numeral].correct;
  }
  return { answered, correct };
}

// --- Saving ------------------------------------------------------------

/**
 * What's saved in the browser, under its own key: the settings, stats,
 * course and recent answers. Not the question: a visit starts afresh.
 */
export interface SavedProgressions {
  version: 1;
  settings: ProgressionSettings;
  tally: ProgressionTallies;
  progressive: boolean;
  progress: ProgressionStepProgress;
  history: ProgressionHistory;
}

export function toSavedProgressions(
  state: ProgressionQuizState,
): SavedProgressions {
  return {
    version: 1,
    settings: state.settings,
    tally: state.tally,
    progressive: state.progressive,
    progress: state.progress,
    history: state.history,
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

function oneOf<T>(items: readonly T[], value: unknown, fallback: T): T {
  return items.find((item) => item === value) ?? fallback;
}

function isNumeral(value: unknown): value is Numeral {
  return NUMERALS.some((n) => n === value);
}

function savedProgress(data: unknown): ProgressionStepProgress {
  if (typeof data !== "object" || data === null) return COURSE_START;
  const step = Math.min(
    count(field(data, "step")) || 1,
    FINAL_PROGRESSION_STEP,
  );
  const at = goToProgressionStep(
    step,
    Math.min(count(field(data, "drill")), drillsAt(step) - 1),
  );
  if (at.step >= FINAL_PROGRESSION_STEP) return at;
  const newest: Partial<Record<Numeral, number>> = {};
  for (const numeral of newestAt(at.step)) {
    const value = Math.min(
      count(field(field(data, "newest"), numeral)),
      NEWEST_ANSWERS,
    );
    if (value) newest[numeral] = value;
  }
  return {
    ...at,
    points: Math.min(count(field(data, "points")), TO_MOVE_ON),
    newest,
  };
}

function savedHistory(data: unknown): ProgressionHistory {
  const answers = field(data, "major");
  const kept: Partial<Record<Numeral, readonly Numeral[]>> = {};
  for (const numeral of NUMERALS) {
    const picks = field(answers, numeral);
    if (!Array.isArray(picks)) continue;
    const known = picks.filter(isNumeral);
    if (known.length) kept[numeral] = known.slice(-HISTORY);
  }
  return Object.keys(kept).length ? { major: kept } : {};
}

/**
 * The settings, stats and course from a save, each part checked; null if
 * it isn't a save of this exercise.
 */
export function fromSavedProgressions(
  data: unknown,
  random: () => number = Math.random,
): ProgressionQuizState | null {
  if (field(data, "version") !== 1) return null;
  const saved = field(data, "settings");
  const d = DEFAULT_PROGRESSION_SETTINGS;
  const listed = field(saved, "chosen");
  const chosen = Array.isArray(listed)
    ? NUMERALS.filter((n) => n === "I" || listed.includes(n))
    : d.chosen;
  const length = oneOf(LENGTHS, field(saved, "length"), d.length);
  const usable = canMake(chosen, length);
  const settings: ProgressionSettings = {
    chosen: usable ? chosen : d.chosen,
    length: usable ? length : d.length,
    keyRotation: oneOf(ROTATIONS, field(saved, "keyRotation"), d.keyRotation),
  };
  const savedTally = field(data, "tally");
  const tally = emptyProgressionTallies();
  for (const numeral of NUMERALS) {
    const entry = field(savedTally, numeral);
    const answered = count(field(entry, "answered"));
    tally[numeral] = {
      answered,
      correct: Math.min(count(field(entry, "correct")), answered),
    };
  }
  return startProgressionQuiz(random, settings, tally, {
    progressive: field(data, "progressive") === true,
    progress: savedProgress(field(data, "progress")),
    history: savedHistory(field(data, "history")),
  });
}
