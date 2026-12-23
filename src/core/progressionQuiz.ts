import { otherTonic } from "./degrees";
import type { Tonic } from "./intervals";
import { NEWEST_ANSWERS } from "./progress";
import {
  PROGRESSION_LEVELS,
  TO_MOVE_ON,
  atProgressionPlace,
  chordsAt,
  drillsAt,
  finalProgressionPlace,
  finalProgressionStep,
  goToProgressionStep,
  levelProgress,
  newestAt,
  nextProgressionLevel,
  previousProgressionLevel,
  progressionDrillRules,
  progressionPlaceOf,
  recordProgressionAnswers,
  withLevelProgress,
  type ProgressionProgress,
  type ProgressionStepProgress,
} from "./progressionProgress";
import {
  HOME,
  LENGTHS,
  LEVEL_NUMERALS,
  MODES,
  MODE_NUMERALS,
  canMake,
  modeOf,
  progressionQuestion,
  type Length,
  type Mode,
  type Numeral,
  type ProgressionLevel,
  type ProgressionQuestion,
} from "./progressions";
import type { Speed } from "./progressionSchedule";
import { ROTATIONS, newestBoost, type Rotation } from "./quiz";
import { HISTORY, recordInHistory, weightOf, type History } from "./weighting";

/**
 * The chord-progressions exercise's state (#164, #167): a pure value, as
 * the other exercises' are.
 */

export interface ProgressionSettings {
  /** Major or minor keys. */
  mode: Mode;
  /**
   * The chords asked in each mode, in order; the home chord is always one.
   * Each mode keeps its own (#167).
   */
  chords: Record<Mode, readonly Numeral[]>;
  /** How many chords a progression has, the given home chord included. */
  length: Length;
  /** How often the key changes by itself. */
  keyRotation: Rotation;
}

/**
 * Free practice's speed: medium. The course paces each drill itself
 * (#170); a Speed setting was tried, and Martin had it removed.
 */
export const FREE_SPEED: Speed = "medium";

/** How fast the chords come: the course drill's speed, or free practice's. */
export function speedOf(state: ProgressionQuizState): Speed {
  const level = currentProgressionLevel(state);
  if (!level) return FREE_SPEED;
  return progressionDrillRules(level, levelProgress(state.progress, level))
    .speed;
}

/** The chords asked in the settings' mode. */
export function chosenOf(settings: ProgressionSettings): readonly Numeral[] {
  return settings.chords[settings.mode];
}

/**
 * Free practice starts with the five commonest chords in major, I, ii,
 * IV, V and vi (iii and vii° are switched on in the settings), and with
 * all seven in minor (#164 and #167).
 */
export const DEFAULT_PROGRESSION_SETTINGS: ProgressionSettings = {
  mode: "major",
  chords: {
    major: ["I", "ii", "IV", "V", "vi"],
    minor: MODE_NUMERALS.minor,
  },
  length: 4,
  keyRotation: 1,
};

export interface ProgressionTally {
  answered: number;
  correct: number;
}

/**
 * Count answers separately for each level, including the borrowed triads.
 */
export type ProgressionTallies = Record<
  ProgressionLevel,
  Partial<Record<Numeral, ProgressionTally>>
>;

/** A chord's answers in a level. */
export function tallyOf(
  tally: ProgressionTallies,
  level: ProgressionLevel,
  numeral: Numeral,
): ProgressionTally {
  return tally[level][numeral] ?? { answered: 0, correct: 0 };
}

/** A question's answer: a chord per slot after the given home chord. */
export interface ProgressionResult {
  chosen: readonly Numeral[];
  correct: readonly boolean[];
  /**
   * The speed the question was heard at, for the replays after it: the
   * answer may move the course on to a faster drill (#171's review).
   */
  speed: Speed;
}

/** Each chord's last answers per level (weighting.ts). */
export type ProgressionHistory = History<ProgressionLevel, Numeral>;

export interface ProgressionQuizState {
  /** Active drill or Free settings. Only freeSettings is persisted. */
  settings: ProgressionSettings;
  question: ProgressionQuestion;
  /** Questions in this key so far, the current one included. */
  inKey: number;
  /**
   * The chords named so far, one place per slot after home, before the
   * answer; null or missing where none is named, or one was removed with
   * its × (#168).
   */
  entered: readonly (Numeral | null)[];
  /**
   * The slots named, in the order they were (#168's review), so Backspace
   * undoes the latest even when it filled an earlier slot.
   */
  named: readonly number[];
  lastResult: ProgressionResult | null;
  tally: ProgressionTallies;
  /** Keep the course position and Free practice choices across switches. */
  level: ProgressionLevel;
  freeSettings: ProgressionSettings;
  progressive: boolean;
  progress: ProgressionProgress;
  /** The step whose introduction plays at Next (or at the first Play). */
  introduced: number | null;
  /** The drill reached (from 1), or "complete", until the next answer. */
  reached: number | "complete" | null;
  /** The level the course moves on to at Next, once one is complete. */
  courseNext: ProgressionLevel | null;
  /** The level just entered, until the next answer. */
  enteredLevel: ProgressionLevel | null;
  history: ProgressionHistory;
}

export function emptyProgressionTallies(): ProgressionTallies {
  return { major: {}, minor: {}, borrowed: {} };
}

export interface ProgressionCourse {
  level: ProgressionLevel;
  advance: boolean;
  progressive: boolean;
  progress: ProgressionProgress;
  history: ProgressionHistory;
}

const NO_COURSE: ProgressionCourse = {
  level: "major",
  advance: false,
  progressive: false,
  progress: {},
  history: {},
};

/** The level being practised, in progressive practice; else null. */
export function currentProgressionLevel(
  state: ProgressionQuizState,
): ProgressionLevel | null {
  return state.progressive ? state.level : null;
}

export function currentProgressionStep(
  state: ProgressionQuizState,
): ProgressionStepProgress | null {
  const level = currentProgressionLevel(state);
  return level ? levelProgress(state.progress, level) : null;
}

/**
 * How likely each chord is to come next, where the rules leave a choice:
 * the ones you miss more often, and in the course a later step's new
 * chord more often still.
 */
function weights(state: ProgressionQuizState): (numeral: Numeral) => number {
  const level = currentProgressionLevel(state) ?? state.settings.mode;
  const step = currentProgressionStep(state);
  const newest = step ? newestAt(level, step.step) : [];
  const boosted = newest.length === 1 ? newest[0] : undefined;
  const boost = newestBoost(chosenOf(state.settings).length);
  return (numeral) =>
    weightOf(state.history, level, numeral) * (numeral === boosted ? boost : 1);
}

function ask(
  state: ProgressionQuizState,
  tonic: Tonic,
  random: () => number,
): ProgressionQuestion {
  const { mode, length } = state.settings;
  return progressionQuestion(
    currentProgressionLevel(state) ?? mode,
    tonic,
    chosenOf(state.settings),
    length,
    random,
    weights(state),
  );
}

/** The first question, in a random key. */
export function startProgressionQuiz(
  random: () => number = Math.random,
  settings: ProgressionSettings = DEFAULT_PROGRESSION_SETTINGS,
  tally: ProgressionTallies = emptyProgressionTallies(),
  course: ProgressionCourse = NO_COURSE,
): ProgressionQuizState {
  // An earned move survives a Free detour. The step arrows can also put
  // someone on a completed level deliberately, to stay and review it.
  const { level, progress } = course;
  const done =
    levelProgress(progress, level).step >= finalProgressionStep(level);
  const blank: ProgressionQuizState = {
    settings,
    freeSettings: settings,
    level,
    question: progressionQuestion(
      settings.mode,
      otherTonic(undefined, random),
      chosenOf(settings),
      settings.length,
      random,
    ),
    inKey: 1,
    entered: [],
    named: [],
    lastResult: null,
    tally,
    progressive: false,
    progress,
    introduced: null,
    reached: null,
    courseNext: course.advance && done ? nextProgressionLevel(level) : null,
    enteredLevel: null,
    history: course.history,
  };
  return course.progressive
    ? setProgressionProgressive(blank, true, random)
    : blank;
}

/** A first visit: the course, with Major's step 1 introduced first. */
export function startProgressionCourse(
  random: () => number = Math.random,
): ProgressionQuizState {
  const state = startProgressionQuiz(
    random,
    DEFAULT_PROGRESSION_SETTINGS,
    emptyProgressionTallies(),
    { ...NO_COURSE, progressive: true },
  );
  return { ...state, freeSettings: state.settings, introduced: 1 };
}

/** How many chords are answered: all but the given home chord. */
export function slotsToAnswer(state: ProgressionQuizState): number {
  return state.question.chords.length - 1;
}

/**
 * The slot the next chord goes in (an index after home): the first
 * without a chord.
 */
export function currentSlot(state: ProgressionQuizState): number {
  const slots = slotsToAnswer(state);
  for (let slot = 0; slot < slots; slot++) {
    if (!state.entered[slot]) return slot;
  }
  return slots;
}

/**
 * Names a chord in the first empty slot. Naming the last one answers the
 * question (#168: Martin preferred that to a Check button); only that
 * first answer counts, in the stats and the course.
 */
export function enterChord(
  state: ProgressionQuizState,
  numeral: Numeral,
): ProgressionQuizState {
  if (state.lastResult || !chosenOf(state.settings).includes(numeral)) {
    return state;
  }
  const slots = slotsToAnswer(state);
  const at = currentSlot(state);
  const entered = Array.from({ length: slots }, (_, i) =>
    i === at ? numeral : (state.entered[i] ?? null),
  );
  const named = [...state.named.filter((slot) => slot !== at), at];
  if (entered.some((n) => n === null)) return { ...state, entered, named };
  return answerProgression(
    state,
    entered.filter((n): n is Numeral => n !== null),
  );
}

/**
 * A chord's ×, before the answer (#168): removes it, leaving its slot
 * for the next chord named.
 */
export function removeChord(
  state: ProgressionQuizState,
  slot: number,
): ProgressionQuizState {
  if (state.lastResult || !state.entered[slot]) return state;
  return {
    ...state,
    entered: state.entered.map((n, i) => (i === slot ? null : n)),
    named: state.named.filter((s) => s !== slot),
  };
}

/**
 * Backspace: removes the chord named most recently, wherever it is
 * (#168's review: after refilling an earlier slot, that one).
 */
export function takeBack(state: ProgressionQuizState): ProgressionQuizState {
  const latest = state.named[state.named.length - 1];
  if (state.lastResult || latest === undefined) return state;
  return removeChord(state, latest);
}

function answerProgression(
  state: ProgressionQuizState,
  chosen: readonly Numeral[],
): ProgressionQuizState {
  const level = currentProgressionLevel(state);
  const group = level ?? state.question.mode;
  const asked = state.question.chords.slice(1);
  const correct = asked.map((numeral, index) => chosen[index] === numeral);
  const tallies = { ...state.tally[group] };
  let history = state.history;
  asked.forEach((numeral, index) => {
    const picked = chosen[index] ?? numeral;
    const now = tallies[numeral] ?? { answered: 0, correct: 0 };
    tallies[numeral] = {
      answered: now.answered + 1,
      correct: now.correct + (correct[index] ? 1 : 0),
    };
    history = recordInHistory(history, group, numeral, picked);
  });
  const answered: ProgressionQuizState = {
    ...state,
    entered: [],
    named: [],
    lastResult: { chosen, correct, speed: speedOf(state) },
    tally: { ...state.tally, [group]: tallies },
    history,
    introduced: null,
    reached: null,
    enteredLevel: null,
  };
  if (!level) return answered;
  const result = recordProgressionAnswers(
    level,
    levelProgress(state.progress, level),
    asked.map((numeral, index) => ({
      asked: numeral,
      chosen: chosen[index] ?? numeral,
    })),
  );
  return followCourse({
    ...answered,
    progress: withLevelProgress(state.progress, level, result.progress),
    introduced: result.added,
    reached: result.completed ? "complete" : result.drillReached,
    courseNext: result.completed
      ? nextProgressionLevel(level)
      : state.courseNext,
  });
}

/**
 * The next question: the key changes after `keyRotation` questions. A
 * completed level first moves on, in a new key.
 */
export function nextProgressionQuestion(
  state: ProgressionQuizState,
  random: () => number = Math.random,
): ProgressionQuizState {
  const from =
    state.progressive && state.courseNext
      ? moveOn(state, state.courseNext)
      : state;
  const { settings, question, inKey } = from;
  const { keyRotation } = settings;
  const changeKey =
    from !== state || (keyRotation !== "manual" && inKey >= keyRotation);
  const tonic = changeKey ? otherTonic(question.tonic, random) : question.tonic;
  const next: ProgressionQuizState = {
    ...from,
    inKey: changeKey ? 1 : inKey + 1,
    entered: [],
    named: [],
    lastResult: null,
  };
  return { ...next, question: ask(next, tonic, random) };
}

/** Apply the drill without overwriting the learner's Free choices. */
function followCourse(state: ProgressionQuizState): ProgressionQuizState {
  const { level } = state;
  const at = levelProgress(state.progress, level);
  const rules = progressionDrillRules(level, at);
  const mode = modeOf(level);
  const settings: ProgressionSettings = {
    mode,
    chords: { ...state.freeSettings.chords, [mode]: chordsAt(level, at.step) },
    length: rules.length,
    keyRotation: rules.keyRotation,
  };
  return { ...state, settings };
}

/** Moves the course on to a level, where you'd left it. */
function moveOn(
  state: ProgressionQuizState,
  level: ProgressionLevel,
): ProgressionQuizState {
  const at = levelProgress(state.progress, level);
  const done = at.step >= finalProgressionStep(level);
  return followCourse({
    ...state,
    level,
    // Continue one level per Next. Manual stepping clears this for review.
    courseNext: done ? nextProgressionLevel(level) : null,
    enteredLevel: level,
    introduced: done ? null : at.step,
  });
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
    enteredLevel: null,
  };
  const changed = on
    ? followCourse(cleared)
    : { ...cleared, settings: state.freeSettings };
  const { question, settings } = changed;
  // Borrowed and Free use different moves even when both keys are major.
  const fits =
    state.level !== "borrowed" &&
    question.mode === settings.mode &&
    question.chords.length === settings.length &&
    question.chords.every((n) => chosenOf(settings).includes(n));
  return fits ? changed : restart(changed, random);
}

/**
 * ‹ and ›: one drill down or up the level, from no answers; past the ends,
 * the next or previous level. A new question follows.
 */
export function stepProgressionBy(
  state: ProgressionQuizState,
  by: 1 | -1,
  random: () => number = Math.random,
): ProgressionQuizState {
  const level = currentProgressionLevel(state);
  if (!level) return state;
  const place =
    progressionPlaceOf(level, levelProgress(state.progress, level)) + by;
  let moved: ProgressionQuizState;
  if (place > finalProgressionPlace(level) || place < 1) {
    const other =
      by > 0 ? nextProgressionLevel(level) : previousProgressionLevel(level);
    if (!other) return state;
    moved = moveOn(state, other);
  } else {
    moved = followCourse({
      ...state,
      progress: withLevelProgress(
        state.progress,
        level,
        atProgressionPlace(level, place),
      ),
      enteredLevel: null,
    });
  }
  return restart(
    { ...moved, reached: null, courseNext: null, introduced: null },
    random,
  );
}

/** What changing a setting by hand clears: it leaves the course. */
function leftCourse(
  state: ProgressionQuizState,
): Partial<ProgressionQuizState> {
  return state.progressive
    ? {
        progressive: false,
        introduced: null,
        reached: null,
        enteredLevel: null,
      }
    : {};
}

function toggled(
  mode: Mode,
  chosen: readonly Numeral[],
  numeral: Numeral,
): Numeral[] {
  const on = chosen.includes(numeral);
  return MODE_NUMERALS[mode].filter((n) =>
    n === numeral ? !on : chosen.includes(n),
  );
}

/**
 * Whether switching a chord on or off is allowed: the home chord always
 * stays, and the chords left must make questions of the length (#164's
 * and #167's reviews).
 */
export function canToggle(
  settings: ProgressionSettings,
  numeral: Numeral,
): boolean {
  if (numeral === HOME[settings.mode]) return false;
  return canMake(
    settings.mode,
    toggled(settings.mode, chosenOf(settings), numeral),
    settings.length,
  );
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
  const { settings } = state;
  if (!canToggle(settings, numeral)) return state;
  return changeProgressionSettings(
    state,
    {
      chords: {
        ...settings.chords,
        [settings.mode]: toggled(settings.mode, chosenOf(settings), numeral),
      },
    },
    random,
  );
}

/** Whether the chords chosen can make questions of a length. */
export function canUseLength(
  settings: ProgressionSettings,
  length: Length,
): boolean {
  return canMake(settings.mode, chosenOf(settings), length);
}

/**
 * Changes the mode, chords, length or key changes, from the next question;
 * an unanswered question, or any in another mode, is replaced so the
 * change is heard at once. A change that can't make a question is
 * ignored. Leaves the course, as its drills set them.
 */
export function changeProgressionSettings(
  state: ProgressionQuizState,
  change: Partial<ProgressionSettings>,
  random: () => number = Math.random,
): ProgressionQuizState {
  // The borrowed palette is course-only. Free controls appear on leaving it.
  if (currentProgressionLevel(state) === "borrowed") return state;
  const settings = { ...state.settings, ...change };
  if (!canMake(settings.mode, chosenOf(settings), settings.length)) {
    return state;
  }
  const changed: ProgressionQuizState = {
    ...state,
    ...leftCourse(state),
    settings,
    freeSettings: settings,
  };
  if (state.lastResult && settings.mode === state.settings.mode) return changed;
  return restart(changed, random);
}

function restart(
  changed: ProgressionQuizState,
  random: () => number,
): ProgressionQuizState {
  return {
    ...changed,
    inKey: 1,
    entered: [],
    named: [],
    lastResult: null,
    question: ask(changed, changed.question.tonic, random),
  };
}

/**
 * Free practice's Key switch (#167): major or minor, each with its own
 * chords. One whose chords can't make the length starts from its defaults.
 */
export function changeMode(
  state: ProgressionQuizState,
  mode: Mode,
  random: () => number = Math.random,
): ProgressionQuizState {
  if (mode === state.settings.mode) return state;
  const { chords, length } = state.settings;
  const fits = canMake(mode, chords[mode], length);
  return changeProgressionSettings(
    state,
    {
      mode,
      chords: fits
        ? chords
        : { ...chords, [mode]: DEFAULT_PROGRESSION_SETTINGS.chords[mode] },
    },
    random,
  );
}

export function resetProgressionTally(
  state: ProgressionQuizState,
): ProgressionQuizState {
  return { ...state, tally: emptyProgressionTallies(), history: {} };
}

/** All answers in a level together. */
export function progressionTotals(
  tally: ProgressionTallies,
  level: ProgressionLevel,
): ProgressionTally {
  let answered = 0;
  let correct = 0;
  for (const numeral of LEVEL_NUMERALS[level]) {
    const entry = tallyOf(tally, level, numeral);
    answered += entry.answered;
    correct += entry.correct;
  }
  return { answered, correct };
}

// --- Saving ------------------------------------------------------------

/**
 * What's saved in the browser, under its own key: the settings, stats,
 * course and recent answers. Not the question: a visit starts afresh.
 * Version 3 separates the course level from Free practice settings.
 * Version 2 kept chords, stats and progress per mode. Version 1
 * (#164, major only) is read as Major's.
 */
export interface SavedProgressions {
  version: 3;
  advance: boolean;
  level: ProgressionLevel;
  settings: ProgressionSettings;
  tally: ProgressionTallies;
  progressive: boolean;
  progress: ProgressionProgress;
  history: ProgressionHistory;
}

export function toSavedProgressions(
  state: ProgressionQuizState,
): SavedProgressions {
  return {
    version: 3,
    advance: state.courseNext !== null,
    level: state.level,
    settings: state.freeSettings,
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

function savedLevel(
  level: ProgressionLevel,
  data: unknown,
): ProgressionStepProgress {
  const final = finalProgressionStep(level);
  const step = Math.min(count(field(data, "step")) || 1, final);
  const at = goToProgressionStep(
    level,
    step,
    Math.min(count(field(data, "drill")), drillsAt(level, step) - 1),
  );
  if (at.step >= final) return at;
  const newest: Partial<Record<Numeral, number>> = {};
  for (const numeral of newestAt(level, at.step)) {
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

function savedChords(mode: Mode, data: unknown): readonly Numeral[] {
  if (!Array.isArray(data)) return DEFAULT_PROGRESSION_SETTINGS.chords[mode];
  return MODE_NUMERALS[mode].filter(
    (n) => n === HOME[mode] || data.includes(n),
  );
}

function savedTallies(
  level: ProgressionLevel,
  data: unknown,
): Partial<Record<Numeral, ProgressionTally>> {
  const kept: Partial<Record<Numeral, ProgressionTally>> = {};
  for (const numeral of LEVEL_NUMERALS[level]) {
    const entry = field(data, numeral);
    const answered = count(field(entry, "answered"));
    if (!answered) continue;
    kept[numeral] = {
      answered,
      correct: Math.min(count(field(entry, "correct")), answered),
    };
  }
  return kept;
}

function savedAnswers(
  level: ProgressionLevel,
  data: unknown,
): Partial<Record<Numeral, readonly Numeral[]>> {
  const kept: Partial<Record<Numeral, readonly Numeral[]>> = {};
  const known = LEVEL_NUMERALS[level];
  for (const numeral of known) {
    const picks = field(data, numeral);
    if (!Array.isArray(picks)) continue;
    const valid = picks.filter((p): p is Numeral => known.some((n) => n === p));
    if (valid.length) kept[numeral] = valid.slice(-HISTORY);
  }
  return kept;
}

/**
 * The settings, stats and course from a save, each part checked; null if
 * it isn't a save of this exercise. A version-1 save (#164) holds major
 * only: its chords, stats, course and recent answers become Major's.
 */
export function fromSavedProgressions(
  data: unknown,
  random: () => number = Math.random,
): ProgressionQuizState | null {
  const version = field(data, "version");
  if (version !== 1 && version !== 2 && version !== 3) return null;
  const old = version === 1;
  /** Version 1 had no levels. Its single record belongs to Major. */
  const part = (value: unknown, mode: ProgressionLevel): unknown =>
    old ? (mode === "major" ? value : undefined) : field(value, mode);
  const saved = field(data, "settings");
  const d = DEFAULT_PROGRESSION_SETTINGS;
  const savedLength = oneOf(LENGTHS, field(saved, "length"), d.length);
  const chords = {} as Record<Mode, readonly Numeral[]>;
  for (const mode of MODES) {
    const listed = old
      ? part(field(saved, "chosen"), mode)
      : part(field(saved, "chords"), mode);
    const chosen = savedChords(mode, listed);
    chords[mode] = canMake(mode, chosen, savedLength) ? chosen : d.chords[mode];
  }
  // The defaults make every length, but a mode's own may not.
  const length = MODES.every((m) => canMake(m, chords[m], savedLength))
    ? savedLength
    : d.length;
  const settings: ProgressionSettings = {
    mode: old ? "major" : oneOf(MODES, field(saved, "mode"), d.mode),
    chords,
    length,
    keyRotation: oneOf(ROTATIONS, field(saved, "keyRotation"), d.keyRotation),
  };
  const tally = emptyProgressionTallies();
  let progress: ProgressionProgress = {};
  const history: ProgressionHistory = {};
  for (const level of version === 3 ? PROGRESSION_LEVELS : MODES) {
    tally[level] = savedTallies(level, part(field(data, "tally"), level));
    const entry = part(field(data, "progress"), level);
    if (typeof entry === "object" && entry !== null) {
      progress = withLevelProgress(progress, level, savedLevel(level, entry));
    }
    // Version 1 kept major's history under "major" already.
    const answers = savedAnswers(level, field(field(data, "history"), level));
    if (Object.keys(answers).length) history[level] = answers;
  }
  const progressive = field(data, "progressive") === true;
  return startProgressionQuiz(random, settings, tally, {
    // Only v3 records a deliberate stop for review. In Free the move waits
    // until the learner resumes the course.
    advance: version !== 3 || field(data, "advance") !== false,
    level:
      version === 3
        ? oneOf(PROGRESSION_LEVELS, field(data, "level"), settings.mode)
        : settings.mode,
    progressive,
    progress,
    history,
  });
}
