import {
  CHORD_DRILLS,
  CHORD_LEVELS,
  atChordPlace,
  chordDrillRules,
  chordPlaceOf,
  finalChordPlace,
  finalChordStep,
  goToChordStep,
  introducedAt,
  isChordLevel,
  levelProgress,
  newestAt,
  nextChordLevel,
  previousChordLevel,
  qualitiesAt,
  recordChordAnswer,
  withLevelProgress,
  type ChordLevel,
  type ChordProgress,
  type ChordStepProgress,
} from "./chordProgress";
import {
  CHORD_GROUPS,
  CHORD_OCTAVES,
  CHORD_QUALITIES,
  CHORD_SOUNDS,
  GROUP_QUALITIES,
  INVERSIONS,
  chordQuestion,
  fitInversions,
  otherRoot,
  placement,
  type ChordGroup,
  type ChordOctave,
  type ChordQuality,
  type ChordQuestion,
  type ChordSound,
} from "./chords";
import { pickOther, type Tonic } from "./intervals";
import { NEWEST_ANSWERS, TO_MOVE_UP } from "./progress";
import { ROTATIONS, newestBoost, type Rotation } from "./quiz";
import { HISTORY, recordInHistory, weightOf, type History } from "./weighting";

/**
 * The chords exercise's state (#161): a pure value, as the other
 * exercises' are.
 */

export interface ChordSettings {
  group: ChordGroup;
  /** The group's qualities asked, in order, at least MIN_CHORDS. */
  chosen: readonly ChordQuality[];
  sound: ChordSound;
  /** The inversions asked (0 is root position), at least one. */
  inversions: readonly number[];
  /** The root's octave. */
  octave: ChordOctave;
  /** How often the root and the octave change by themselves. */
  rootRotation: Rotation;
  octaveRotation: Rotation;
}

/** The fewest qualities that can be asked: with one there's no question. */
export const MIN_CHORDS = 2;

export const DEFAULT_CHORD_SETTINGS: ChordSettings = {
  group: "triads",
  chosen: GROUP_QUALITIES.triads,
  sound: "together",
  inversions: [0],
  octave: 3,
  rootRotation: 1,
  octaveRotation: "manual",
};

export interface ChordTally {
  answered: number;
  correct: number;
}

/** Answers per quality, apart for together and broken. */
export type ChordTallies = Record<ChordSound, Record<ChordQuality, ChordTally>>;

export interface ChordResult {
  chosen: ChordQuality;
  correct: boolean;
}

/** Each quality's last answers, per sound (weighting.ts). */
export type ChordHistory = History<ChordSound, ChordQuality>;

export interface ChordQuizState {
  settings: ChordSettings;
  question: ChordQuestion;
  /** Questions in this root and octave so far, the current one included. */
  inRoot: number;
  inOctave: number;
  lastResult: ChordResult | null;
  tally: ChordTallies;
  /** Progressive practice: the group is a level of the course. */
  progressive: boolean;
  progress: ChordProgress;
  /** The quality the last answer brought in, introduced at Next. */
  introduced: ChordQuality | null;
  /** The drill reached (from 1), or "complete", until the next answer. */
  reached: number | "complete" | null;
  courseNext: ChordLevel | null;
  enteredLevel: ChordLevel | null;
  history: ChordHistory;
}

export function emptyChordTallies(): ChordTallies {
  const tally = {} as ChordTallies;
  for (const sound of CHORD_SOUNDS) {
    tally[sound] = {} as Record<ChordQuality, ChordTally>;
    for (const quality of CHORD_QUALITIES) {
      tally[sound][quality] = { answered: 0, correct: 0 };
    }
  }
  return tally;
}

export interface ChordCourse {
  progressive: boolean;
  progress: ChordProgress;
  history: ChordHistory;
}

const NO_COURSE: ChordCourse = {
  progressive: false,
  progress: {},
  history: {},
};

/** The level being practised, in progressive practice; else null. */
export function currentChordLevel(state: ChordQuizState): ChordLevel | null {
  const { group } = state.settings;
  return state.progressive && isChordLevel(group) ? group : null;
}

export function currentChordStep(
  state: ChordQuizState,
): ChordStepProgress | null {
  const level = currentChordLevel(state);
  return level ? levelProgress(state.progress, level) : null;
}

/**
 * How likely each quality is to be asked: the ones you miss more often,
 * and in the course a step's one new quality about a third of the time
 * (`newestBoost`).
 */
function weights(
  state: ChordQuizState,
  sound: ChordSound,
): (quality: ChordQuality) => number {
  const level = currentChordLevel(state);
  const step = currentChordStep(state);
  const newest = level && step ? newestAt(level, step.step) : [];
  const boosted = newest.length === 1 ? newest[0] : undefined;
  const boost = newestBoost(state.settings.chosen.length);
  return (quality) =>
    weightOf(state.history, sound, quality) * (quality === boosted ? boost : 1);
}

/** A new question in a root and octave, after `previous`. */
function ask(
  state: ChordQuizState,
  root: Tonic,
  octave: ChordOctave,
  random: () => number,
  previous?: ChordQuality,
): ChordQuestion {
  const { chosen, sound, inversions } = state.settings;
  return chordQuestion(
    root,
    octave,
    chosen,
    sound,
    inversions,
    random,
    previous,
    weights(state, sound),
  );
}

/** The first question, from a random root. */
export function startChordQuiz(
  random: () => number = Math.random,
  settings: ChordSettings = DEFAULT_CHORD_SETTINGS,
  tally: ChordTallies = emptyChordTallies(),
  course: ChordCourse = NO_COURSE,
): ChordQuizState {
  const blank: ChordQuizState = {
    settings,
    question: chordQuestion(
      otherRoot(undefined, random),
      settings.octave,
      settings.chosen,
      settings.sound,
      settings.inversions,
      random,
    ),
    inRoot: 1,
    inOctave: 1,
    lastResult: null,
    tally,
    progressive: false,
    progress: course.progress,
    introduced: null,
    reached: null,
    courseNext: null,
    enteredLevel: null,
    history: course.history,
  };
  return setChordProgressive(blank, course.progressive, random);
}

/** A first visit: the course, at Triads' first step. */
export function startChordCourse(
  random: () => number = Math.random,
): ChordQuizState {
  const state = startChordQuiz(
    random,
    DEFAULT_CHORD_SETTINGS,
    emptyChordTallies(),
    { ...NO_COURSE, progressive: true },
  );
  // Major and Minor, introduced before the first question.
  return { ...state, introduced: introducedAt("triads", 1) };
}

/**
 * Answers the question. Only the first answer counts, in the stats and the
 * course alike.
 */
export function answerChord(
  state: ChordQuizState,
  chosen: ChordQuality,
): ChordQuizState {
  if (state.lastResult) return state;
  const { quality: asked, sound } = state.question;
  const correct = chosen === asked;
  const before = state.tally[sound][asked];
  const answered: ChordQuizState = {
    ...state,
    lastResult: { chosen, correct },
    tally: {
      ...state.tally,
      [sound]: {
        ...state.tally[sound],
        [asked]: {
          answered: before.answered + 1,
          correct: before.correct + (correct ? 1 : 0),
        },
      },
    },
    history: recordInHistory(state.history, sound, asked, chosen),
    introduced: null,
    reached: null,
    enteredLevel: null,
  };
  const level = currentChordLevel(state);
  if (!level) return answered;
  const result = recordChordAnswer(
    levelProgress(state.progress, level),
    level,
    {
      quality: asked,
      correct,
    },
  );
  return followCourse({
    ...answered,
    progress: withLevelProgress(state.progress, level, result.progress),
    introduced: result.added,
    reached: result.completed ? "complete" : result.drillReached,
    courseNext: result.completed ? nextChordLevel(level) : state.courseNext,
  });
}

/**
 * The next question: the root changes after `rootRotation` questions, the
 * octave after `octaveRotation`. A completed level first moves on.
 */
export function nextChordQuestion(
  state: ChordQuizState,
  random: () => number = Math.random,
): ChordQuizState {
  const from = state.courseNext ? moveOn(state, state.courseNext) : state;
  const { settings, question, inRoot, inOctave } = from;
  const { rootRotation, octaveRotation } = settings;
  const changeRoot =
    from !== state || (rootRotation !== "manual" && inRoot >= rootRotation);
  const changeOctave =
    octaveRotation !== "manual" && inOctave >= octaveRotation;
  const root = changeRoot ? otherRoot(question.root, random) : question.root;
  const octave = changeOctave
    ? pickOther(CHORD_OCTAVES, settings.octave, random)
    : settings.octave;
  const next: ChordQuizState = {
    ...from,
    settings: { ...settings, octave },
    inRoot: changeRoot ? 1 : inRoot + 1,
    inOctave: changeOctave ? 1 : inOctave + 1,
    lastResult: null,
  };
  return {
    ...next,
    question: ask(next, root, octave, random, question.quality),
  };
}

/**
 * In progressive practice, sets the qualities, sound, inversions, how
 * often the root and octave change, and the octave, to the current drill's.
 * An unanswered question that no longer fits is replaced in the same root.
 */
function followCourse(
  state: ChordQuizState,
  random: () => number = Math.random,
): ChordQuizState {
  const level = currentChordLevel(state);
  if (!level) return state;
  const at = levelProgress(state.progress, level);
  const rules = chordDrillRules(level, at);
  const settings: ChordSettings = {
    ...state.settings,
    chosen: qualitiesAt(level, at.step),
    sound: rules.sound,
    inversions: fitInversions(rules.inversions, level),
    rootRotation: rules.rootRotation,
    octave: rules.octave ?? state.settings.octave,
    octaveRotation: rules.octave === null ? 1 : "manual",
  };
  const followed = { ...state, settings };
  const { question } = state;
  const fits =
    settings.chosen.includes(question.quality) &&
    question.sound === settings.sound &&
    settings.inversions.includes(question.inversion) &&
    (rules.octave === null || question.octave === rules.octave);
  if (state.lastResult) return followed;
  if (fits) return fitQuestion(followed);
  return {
    ...followed,
    question: ask(followed, question.root, settings.octave, random),
    inOctave: 1,
  };
}

/** Moves the course on to a level, where you'd left it. */
function moveOn(state: ChordQuizState, level: ChordLevel): ChordQuizState {
  const at = levelProgress(state.progress, level);
  return followCourse({
    ...state,
    settings: { ...state.settings, group: level },
    courseNext: null,
    enteredLevel: level,
    introduced: introducedAt(level, at.step),
  });
}

// A newly available choice can extend above the highest sampled key.
// Keep the question in its original register whenever it still fits.
function fitQuestion(state: ChordQuizState): ChordQuizState {
  const { question } = state;
  if (question.shift === -1) return state;
  const shift = placement(
    question.root,
    question.octave,
    question.inversion,
    state.settings.chosen,
  );
  return shift === question.shift
    ? state
    : { ...state, question: { ...question, shift } };
}

/** What leaving the course clears; its progress stays. */
function leftCourse(state: ChordQuizState): Partial<ChordQuizState> {
  if (!state.progressive) return {};
  return {
    progressive: false,
    introduced: null,
    reached: null,
    courseNext: null,
    enteredLevel: null,
  };
}

/** Turns progressive practice on or off. */
export function setChordProgressive(
  state: ChordQuizState,
  on: boolean,
  random: () => number = Math.random,
): ChordQuizState {
  if (on === state.progressive) return state;
  const cleared: ChordQuizState = {
    ...state,
    progressive: on,
    introduced: null,
    reached: null,
    courseNext: null,
    enteredLevel: null,
  };
  if (!on) return cleared;
  // Resuming and restoring a save both need to schedule the next level.
  // A completed step won't report completion again on a later answer.
  const group = state.settings.group;
  const level = isChordLevel(group) ? group : "triads";
  if (levelProgress(state.progress, level).step >= finalChordStep(level))
    cleared.courseNext = nextChordLevel(level);
  if (group === level) return followCourse(cleared, random);
  // A group outside the course: Triads, with a new question.
  const placed = followCourse(
    {
      ...cleared,
      settings: { ...state.settings, group: "triads" },
      lastResult: null,
    },
    random,
  );
  return {
    ...placed,
    question: ask(placed, state.question.root, placed.settings.octave, random),
  };
}

/**
 * ‹ and ›: one drill down or up the level, from no answers; past the ends,
 * the next or previous level. A new question follows.
 */
export function stepChordBy(
  state: ChordQuizState,
  by: 1 | -1,
  random: () => number = Math.random,
): ChordQuizState {
  const level = currentChordLevel(state);
  if (!level) return state;
  const place = chordPlaceOf(levelProgress(state.progress, level), level) + by;
  let moved: ChordQuizState;
  if (place > finalChordPlace(level) || place < 1) {
    const other = by > 0 ? nextChordLevel(level) : previousChordLevel(level);
    if (!other) return state;
    moved = moveOn(state, other);
  } else {
    moved = followCourse({
      ...state,
      progress: withLevelProgress(
        state.progress,
        level,
        atChordPlace(level, place),
      ),
      enteredLevel: null,
    });
  }
  const cleared: ChordQuizState = {
    ...moved,
    lastResult: null,
    reached: null,
    courseNext: null,
    introduced: null,
  };
  return {
    ...cleared,
    question: ask(
      cleared,
      cleared.question.root,
      cleared.settings.octave,
      random,
      state.question.quality,
    ),
    inRoot: 1,
    inOctave: 1,
  };
}

/**
 * Switches the group. Its qualities are all asked; a new question
 * follows. Choosing by hand leaves the course.
 */
export function changeChordGroup(
  state: ChordQuizState,
  group: ChordGroup,
  random: () => number = Math.random,
): ChordQuizState {
  if (group === state.settings.group) return state;
  const changed: ChordQuizState = {
    ...state,
    ...leftCourse(state),
    settings: {
      ...state.settings,
      group,
      chosen: GROUP_QUALITIES[group],
      inversions: fitInversions(state.settings.inversions, group),
    },
    lastResult: null,
  };
  return {
    ...changed,
    question: ask(changed, state.question.root, state.settings.octave, random),
  };
}

/**
 * Switches a quality on or off, keeping at least MIN_CHORDS. If the one
 * asked goes, an unanswered question is replaced. Leaves the course.
 */
export function toggleChord(
  state: ChordQuizState,
  quality: ChordQuality,
  random: () => number = Math.random,
): ChordQuizState {
  const { chosen, group } = state.settings;
  const on = chosen.includes(quality);
  if (on && chosen.length <= MIN_CHORDS) return state;
  const next = GROUP_QUALITIES[group].filter((q) =>
    q === quality ? !on : chosen.includes(q),
  );
  const changed: ChordQuizState = {
    ...state,
    ...leftCourse(state),
    settings: { ...state.settings, chosen: next },
  };
  if (state.lastResult) return changed;
  if (next.includes(state.question.quality)) return fitQuestion(changed);
  return {
    ...changed,
    question: ask(changed, state.question.root, state.settings.octave, random),
  };
}

/**
 * Switches an inversion on or off, keeping at least one; an unanswered
 * question is replaced so the change is heard at once. Leaves the course.
 */
export function toggleInversion(
  state: ChordQuizState,
  inversion: number,
  random: () => number = Math.random,
): ChordQuizState {
  const { inversions } = state.settings;
  const on = inversions.includes(inversion);
  if (on && inversions.length <= 1) return state;
  const next = INVERSIONS.filter((i) =>
    i === inversion ? !on : inversions.includes(i),
  );
  return changeChordSettings(state, { inversions: next }, random);
}

/**
 * Changes the sound, inversions, octave or how often the root and octave
 * change, from the next question; an unanswered question is replaced so
 * the change is heard at once. Each of them leaves the course, as its
 * drills set them.
 */
export function changeChordSettings(
  state: ChordQuizState,
  change: Partial<Omit<ChordSettings, "group" | "chosen">>,
  random: () => number = Math.random,
): ChordQuizState {
  const changed: ChordQuizState = {
    ...state,
    ...leftCourse(state),
    settings: { ...state.settings, ...change },
    ...("octave" in change && { inOctave: 1 }),
  };
  if (state.lastResult) return changed;
  return {
    ...changed,
    question: ask(
      changed,
      state.question.root,
      changed.settings.octave,
      random,
    ),
  };
}

export function resetChordTally(state: ChordQuizState): ChordQuizState {
  return { ...state, tally: emptyChordTallies(), history: {} };
}

/** All answers together. */
export function chordTotals(tally: ChordTallies): ChordTally {
  let answered = 0;
  let correct = 0;
  for (const sound of CHORD_SOUNDS) {
    for (const quality of CHORD_QUALITIES) {
      answered += tally[sound][quality].answered;
      correct += tally[sound][quality].correct;
    }
  }
  return { answered, correct };
}

// --- Saving ------------------------------------------------------------

/**
 * What's saved in the browser, under its own key: the settings, stats,
 * course and recent answers. Not the question: a visit starts afresh.
 */
export interface SavedChords {
  version: 1;
  settings: ChordSettings;
  tally: ChordTallies;
  progressive: boolean;
  progress: ChordProgress;
  history: ChordHistory;
}

export function toSavedChords(state: ChordQuizState): SavedChords {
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

function savedInversions(data: unknown): readonly number[] {
  const kept = Array.isArray(data)
    ? INVERSIONS.filter((i) => data.includes(i))
    : [];
  return kept.length ? kept : DEFAULT_CHORD_SETTINGS.inversions;
}

function savedProgress(data: unknown): ChordProgress {
  let progress: ChordProgress = {};
  for (const level of CHORD_LEVELS) {
    const entry = field(data, level);
    if (typeof entry !== "object" || entry === null) continue;
    const at = goToChordStep(
      level,
      Math.min(count(field(entry, "step")) || 1, finalChordStep(level)),
      Math.min(count(field(entry, "drill")), CHORD_DRILLS.length - 1),
    );
    const done = at.step >= finalChordStep(level);
    const newest: Partial<Record<ChordQuality, number>> = {};
    for (const quality of newestAt(level, at.step)) {
      const value = Math.min(
        count(field(field(entry, "newest"), quality)),
        NEWEST_ANSWERS,
      );
      if (value) newest[quality] = value;
    }
    progress = withLevelProgress(progress, level, {
      ...at,
      points: done ? 0 : Math.min(count(field(entry, "points")), TO_MOVE_UP),
      newest: done ? {} : newest,
    });
  }
  return progress;
}

function savedHistory(data: unknown): ChordHistory {
  const history: ChordHistory = {};
  for (const sound of CHORD_SOUNDS) {
    const answers = field(data, sound);
    const kept: Partial<Record<ChordQuality, readonly ChordQuality[]>> = {};
    for (const quality of CHORD_QUALITIES) {
      const picks = field(answers, quality);
      if (!Array.isArray(picks)) continue;
      const known = picks.filter((p): p is ChordQuality =>
        CHORD_QUALITIES.some((q) => q === p),
      );
      if (known.length) kept[quality] = known.slice(-HISTORY);
    }
    if (Object.keys(kept).length) history[sound] = kept;
  }
  return history;
}

/**
 * The settings, stats and course from a save, each part checked; null if
 * it isn't a save of this exercise.
 */
export function fromSavedChords(
  data: unknown,
  random: () => number = Math.random,
): ChordQuizState | null {
  if (field(data, "version") !== 1) return null;
  const saved = field(data, "settings");
  const group = oneOf(CHORD_GROUPS, field(saved, "group"), "triads");
  const listed = field(saved, "chosen");
  const chosen = Array.isArray(listed)
    ? GROUP_QUALITIES[group].filter((q) => listed.includes(q))
    : [];
  const d = DEFAULT_CHORD_SETTINGS;
  const settings: ChordSettings = {
    group,
    chosen: chosen.length >= MIN_CHORDS ? chosen : GROUP_QUALITIES[group],
    sound: oneOf(CHORD_SOUNDS, field(saved, "sound"), d.sound),
    inversions: fitInversions(
      savedInversions(field(saved, "inversions")),
      group,
    ),
    octave: oneOf(CHORD_OCTAVES, field(saved, "octave"), d.octave),
    rootRotation: oneOf(
      ROTATIONS,
      field(saved, "rootRotation"),
      d.rootRotation,
    ),
    octaveRotation: oneOf(
      ROTATIONS,
      field(saved, "octaveRotation"),
      d.octaveRotation,
    ),
  };
  const savedTally = field(data, "tally");
  const tally = emptyChordTallies();
  for (const sound of CHORD_SOUNDS) {
    for (const quality of CHORD_QUALITIES) {
      const entry = field(field(savedTally, sound), quality);
      const answered = count(field(entry, "answered"));
      tally[sound][quality] = {
        answered,
        correct: Math.min(count(field(entry, "correct")), answered),
      };
    }
  }
  return startChordQuiz(random, settings, tally, {
    progressive: field(data, "progressive") === true,
    progress: savedProgress(field(data, "progress")),
    history: savedHistory(field(data, "history")),
  });
}
