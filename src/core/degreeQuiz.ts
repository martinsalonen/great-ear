import {
  DEGREE_LEVELS,
  DEGREE_DRILLS,
  atDegreePlace,
  degreePlaceOf,
  degreesAt,
  drillRules,
  finalDegreePlace,
  finalDegreeStep,
  goToDegreeStep,
  isDegreeLevel,
  levelProgress,
  newestAt,
  nextDegreeLevel,
  previousDegreeLevel,
  recordDegreeAnswer,
  withLevelProgress,
  type DegreeLevel,
  type DegreeProgress,
  type DegreeStepProgress,
} from "./degreeProgress";
import {
  ALL_DEGREES,
  DEGREE_SCALES,
  MIN_DEGREES,
  REGISTERS,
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
  type Register,
  type StatDegree,
} from "./degrees";
import { pickOther } from "./intervals";
import { NEWEST_ANSWERS, TO_MOVE_UP } from "./progress";
import { ROTATIONS, newestBoost, type Rotation } from "./quiz";
import { HISTORY, recordInHistory, weightOf, type History } from "./weighting";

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
  /** The octave the note asked sounds in (#156). */
  octave: Register;
  /** How often the octave changes by itself. */
  octaveRotation: Rotation;
}

export const DEFAULT_SETTINGS: DegreeSettings = {
  scale: "major",
  degrees: STARTING_DEGREES,
  keyRotation: 1,
  cadence: "every",
  resolution: true,
  octave: "middle",
  octaveRotation: "manual",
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

/**
 * Each degree's last answers (weighting.ts): what was picked for it. One
 * way only: a degree is a degree in any octave.
 */
export type DegreeHistory = History<"degrees", Degree>;

export interface DegreeQuizState {
  settings: DegreeSettings;
  question: DegreeQuestion;
  /** Whether the question plays the cadence before its note. */
  withCadence: boolean;
  /** Questions asked in this key so far, the current one included. */
  inKey: number;
  /** Questions asked in this octave so far, the current one included. */
  inOctave: number;
  /** The first answer to the current question, or null before it. */
  lastResult: DegreeResult | null;
  tally: DegreeTallies;
  /**
   * Progressive practice (#156): the scale is a level of the course, and
   * its degrees, key and octave changes follow the current step and drill.
   */
  progressive: boolean;
  /** Where you are in each level. */
  progress: DegreeProgress;
  /**
   * The degree the last answer brought in, or that the level just entered
   * is new for: introduced before the next question, and named until the
   * next answer. Null otherwise.
   */
  introduced: Degree | null;
  /**
   * The drill the last answer moved on to (from 1; see `DEGREE_DRILLS`), or
   * "complete" when it completed the level, until the next answer.
   */
  reached: number | "complete" | null;
  /** The level the course moves on to at Next, after completing one. */
  courseNext: DegreeLevel | null;
  /** The level the course just moved on to, until the next answer. */
  enteredLevel: DegreeLevel | null;
  history: DegreeHistory;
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

/** What a course's progress, history and mode start as. */
export interface DegreeCourse {
  progressive: boolean;
  progress: DegreeProgress;
  history: DegreeHistory;
}

const NO_COURSE: DegreeCourse = {
  progressive: false,
  progress: {},
  history: {},
};

/** The first question, in a random key, always with its cadence. */
export function startDegreeQuiz(
  random: () => number = Math.random,
  settings: DegreeSettings = DEFAULT_SETTINGS,
  tally: DegreeTallies = emptyTallies(),
  course: DegreeCourse = NO_COURSE,
): DegreeQuizState {
  const { scale, degrees, octave } = settings;
  const tonic = newKey(undefined, scale, random);
  const state: DegreeQuizState = {
    settings,
    question: degreeQuestion(tonic, degrees, random, undefined, scale, octave),
    withCadence: true,
    inKey: 1,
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
  if (!course.progressive) return state;
  const started = setDegreeProgressive(state, true, random);
  // A level completed before a reload moves on at the next Next, as it
  // would have without one: answers can't complete it again, so without
  // this the course would be stuck there (found in Codex's review of the
  // chords course, #162).
  const level = currentLevel(started);
  const done =
    level !== null &&
    levelProgress(started.progress, level).step >= finalDegreeStep(level);
  return done ? { ...started, courseNext: nextDegreeLevel(level) } : started;
}

/**
 * A first visit, with nothing saved: progressive practice, at Major's
 * first step (#156), as the interval page opens.
 */
export function startDegreeCourse(
  random: () => number = Math.random,
): DegreeQuizState {
  return startDegreeQuiz(random, DEFAULT_SETTINGS, emptyTallies(), {
    ...NO_COURSE,
    progressive: true,
  });
}

/** The level being practised, in progressive practice; else null. */
export function currentLevel(state: DegreeQuizState): DegreeLevel | null {
  const { scale } = state.settings;
  return state.progressive && isDegreeLevel(scale) ? scale : null;
}

/** Where the course is in the current level, in progressive practice. */
export function currentStep(state: DegreeQuizState): DegreeStepProgress | null {
  const level = currentLevel(state);
  return level ? levelProgress(state.progress, level) : null;
}

/** The degree the current step is new for, in progressive practice. */
export function currentNewest(state: DegreeQuizState): Degree | null {
  const level = currentLevel(state);
  const step = currentStep(state);
  return level && step ? newestAt(level, step.step) : null;
}

/**
 * How likely each degree is to be asked next (weighting.ts): degrees you
 * miss, or pick by mistake, come up more often, and in progressive
 * practice the step's newest about a third of the time (`newestBoost`), as
 * for intervals.
 */
function weights(state: DegreeQuizState): (degree: Degree) => number {
  const newest = currentNewest(state);
  const boost = newestBoost(state.settings.degrees.length);
  return (degree) =>
    weightOf(state.history, "degrees", degree) *
    (degree === newest ? boost : 1);
}

/** A new question in a key and octave, after `previous`. */
function ask(
  state: DegreeQuizState,
  tonic: string,
  octave: Register,
  random: () => number,
  previous?: Degree,
): DegreeQuestion {
  const { degrees, scale } = state.settings;
  return degreeQuestion(
    tonic,
    degrees,
    random,
    previous,
    scale,
    octave,
    weights(state),
  );
}

/**
 * Answers the question. Only the first answer counts, in the stats too:
 * after it, the answers play their degree instead (the page's job). In
 * progressive practice it counts towards the drill too.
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
  const answered: DegreeQuizState = {
    ...state,
    lastResult: { chosen, correct },
    tally: {
      ...state.tally,
      [row]: {
        answered: before.answered + 1,
        correct: before.correct + (correct ? 1 : 0),
      },
    },
    history: recordInHistory(state.history, "degrees", asked, chosen),
    introduced: null,
    reached: null,
    enteredLevel: null,
  };
  const level = currentLevel(state);
  if (!level) return answered;
  const result = recordDegreeAnswer(
    levelProgress(state.progress, level),
    level,
    {
      degree: asked,
      correct,
    },
  );
  // The answered question stays, with its feedback.
  return followCourse({
    ...answered,
    progress: withLevelProgress(state.progress, level, result.progress),
    introduced: result.added,
    reached: result.completed ? "complete" : result.drillReached,
    courseNext: result.completed ? nextDegreeLevel(level) : state.courseNext,
  });
}

/**
 * The next question. The key changes once it has been asked
 * `keyRotation` times, and the octave after `octaveRotation`; a new key
 * brings the cadence again even when it's set to play only on key
 * changes. In progressive practice, a completed level first moves on to
 * the next, in a new key.
 */
export function nextDegreeQuestion(
  state: DegreeQuizState,
  random: () => number = Math.random,
): DegreeQuizState {
  const from = state.courseNext ? moveOn(state, state.courseNext) : state;
  const { settings, question, inKey, inOctave } = from;
  const { keyRotation, octaveRotation, scale } = settings;
  const changeKey =
    from !== state || (keyRotation !== "manual" && inKey >= keyRotation);
  const changeOctave =
    octaveRotation !== "manual" && inOctave >= octaveRotation;
  const tonic = changeKey
    ? newKey(question.tonic, scale, random)
    : keyTonic(question.tonic, scale);
  const octave = changeOctave
    ? pickOther(REGISTERS, settings.octave, random)
    : settings.octave;
  const next: DegreeQuizState = {
    ...from,
    settings: { ...settings, octave },
    inKey: changeKey ? 1 : inKey + 1,
    inOctave: changeOctave ? 1 : inOctave + 1,
    lastResult: null,
    withCadence: changeKey || settings.cadence === "every",
  };
  return {
    ...next,
    question: ask(next, tonic, octave, random, question.place.degree),
  };
}

/**
 * In progressive practice, sets the degrees, how often the key and octave
 * change, and the octave, to the current step and drill's. An unanswered
 * question that's no longer one of them is replaced in the same key, with
 * its cadence; an answered one keeps its feedback, and the next question
 * follows the drill. Free practice, or a group that isn't a level, is
 * returned unchanged.
 */
function followCourse(
  state: DegreeQuizState,
  random: () => number = Math.random,
): DegreeQuizState {
  const level = currentLevel(state);
  if (!level) return state;
  const at = levelProgress(state.progress, level);
  const rules = drillRules(level, at);
  const settings: DegreeSettings = {
    ...state.settings,
    degrees: degreesAt(level, at.step),
    keyRotation: rules.keyRotation,
    octave: rules.register ?? state.settings.octave,
    octaveRotation: rules.register === null ? 1 : "manual",
  };
  const followed = { ...state, settings };
  const { question } = state;
  const fits =
    settings.degrees.includes(question.place.degree) &&
    (rules.register === null ||
      (question.register ?? "middle") === rules.register);
  if (state.lastResult || fits) return followed;
  return {
    ...followed,
    question: ask(followed, question.tonic, settings.octave, random),
    withCadence: true,
    inOctave: 1,
  };
}

/**
 * Moves the course on to a level, where you'd left it, in the same key
 * spelled for it. The degree its step is new for is introduced.
 */
function moveOn(state: DegreeQuizState, level: DegreeLevel): DegreeQuizState {
  const at = levelProgress(state.progress, level);
  return followCourse({
    ...state,
    settings: { ...state.settings, scale: level },
    question: {
      ...state.question,
      tonic: keyTonic(state.question.tonic, level),
      scale: level,
    },
    courseNext: null,
    enteredLevel: level,
    introduced: newestAt(level, at.step),
  });
}

/**
 * Turns progressive practice on or off. On, the scale becomes a level of
 * the course (Major, if it wasn't one), and the degrees, key and octave
 * changes follow its step; off, the settings stay as they are.
 */
export function setDegreeProgressive(
  state: DegreeQuizState,
  on: boolean,
  random: () => number = Math.random,
): DegreeQuizState {
  if (on === state.progressive) return state;
  const cleared: DegreeQuizState = {
    ...state,
    progressive: on,
    introduced: null,
    reached: null,
    courseNext: null,
    enteredLevel: null,
  };
  if (!on) return cleared;
  const { scale } = state.settings;
  if (isDegreeLevel(scale)) return followCourse(cleared, random);
  // Not a level: Major, with a new question and its chords.
  const tonic = keyTonic(state.question.tonic, "major");
  const placed = followCourse(
    {
      ...cleared,
      settings: { ...state.settings, scale: "major" },
      lastResult: null,
    },
    random,
  );
  return {
    ...placed,
    question: ask(placed, tonic, placed.settings.octave, random),
    withCadence: true,
    inKey: 1,
    inOctave: 1,
  };
}

/**
 * ‹ and ›: one drill down or up the level, from no answers. Past complete,
 * › moves on to the next level; below the first drill, ‹ goes back to the
 * previous level, where you left it. A new question follows, with its
 * chords. Only in progressive practice.
 */
export function stepDegreeBy(
  state: DegreeQuizState,
  by: 1 | -1,
  random: () => number = Math.random,
): DegreeQuizState {
  const level = currentLevel(state);
  if (!level) return state;
  const place = degreePlaceOf(levelProgress(state.progress, level), level) + by;
  let moved: DegreeQuizState;
  if (place > finalDegreePlace(level) || place < 1) {
    const other = by > 0 ? nextDegreeLevel(level) : previousDegreeLevel(level);
    if (!other) return state;
    moved = { ...moveOn(state, other), introduced: null };
  } else {
    moved = followCourse({
      ...state,
      progress: withLevelProgress(
        state.progress,
        level,
        atDegreePlace(level, place),
      ),
      enteredLevel: null,
    });
  }
  const cleared: DegreeQuizState = {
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
      cleared.question.tonic,
      cleared.settings.octave,
      random,
      state.question.place.degree,
    ),
    withCadence: true,
    inKey: 1,
    inOctave: 1,
  };
}

/** What leaving progressive practice clears; the progress stays. */
function leftCourse(state: DegreeQuizState): Partial<DegreeQuizState> {
  if (!state.progressive) return {};
  return {
    progressive: false,
    introduced: null,
    reached: null,
    courseNext: null,
    enteredLevel: null,
  };
}

/**
 * Switches a degree on or off, keeping at least MIN_DEGREES on and the
 * degrees in order. If the question's degree goes, an unanswered question
 * is replaced in the same key, with its cadence. Choosing degrees by hand
 * leaves progressive practice, keeping its progress.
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
  const changed: DegreeQuizState = {
    ...state,
    ...leftCourse(state),
    settings: { ...state.settings, degrees: next },
  };
  const asked = state.question.place.degree;
  if (next.includes(asked) || state.lastResult) return changed;
  return {
    ...changed,
    question: ask(changed, state.question.tonic, state.settings.octave, random),
    withCadence: true,
  };
}

/**
 * Switches the scale group (#155). The degrees carry over as far as the
 * new group has them, with its own note added (`switchDegrees`). The key
 * stays on the same piano key, spelled for the group, and a new question
 * comes with its chords, which change with the group, whatever the chords
 * setting says. Choosing a group by hand leaves progressive practice.
 */
export function changeScale(
  state: DegreeQuizState,
  scale: DegreeScale,
  random: () => number = Math.random,
): DegreeQuizState {
  if (scale === state.settings.scale) return state;
  const degrees = switchDegrees(state.settings.degrees, scale);
  const tonic = keyTonic(state.question.tonic, scale);
  const changed: DegreeQuizState = {
    ...state,
    ...leftCourse(state),
    settings: { ...state.settings, scale, degrees },
    withCadence: true,
    inKey: 1,
    lastResult: null,
  };
  return {
    ...changed,
    question: ask(changed, tonic, state.settings.octave, random),
  };
}

/**
 * Changes the other settings; each takes effect from the next question.
 * Choosing how often the key or octave changes, or the octave itself,
 * leaves progressive practice, as each drill sets them.
 */
export function changeDegreeSettings(
  state: DegreeQuizState,
  change: Partial<Omit<DegreeSettings, "degrees" | "scale">>,
): DegreeQuizState {
  const course =
    "keyRotation" in change || "octave" in change || "octaveRotation" in change;
  return {
    ...state,
    ...(course ? leftCourse(state) : {}),
    settings: { ...state.settings, ...change },
    ...("octave" in change && { inOctave: 1 }),
  };
}

/**
 * Resets the stats: the tallies, and the recent answers that decide which
 * degrees come up more often, as the interval page's reset does (they're
 * stats too). The course's progress stays.
 */
export function resetDegreeTally(state: DegreeQuizState): DegreeQuizState {
  return { ...state, tally: emptyTallies(), history: {} };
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
 * scale group and count as Major, and their stats are its rows 1 to 7;
 * saves from before #156 have no course and stay in free practice; so the
 * version stays 1.
 */
export interface SavedDegrees {
  version: 1;
  settings: DegreeSettings;
  tally: DegreeTallies;
  progressive: boolean;
  progress: DegreeProgress;
  history: DegreeHistory;
}

export const SAVED_DEGREES_VERSION = 1;

export function toSavedDegrees(state: DegreeQuizState): SavedDegrees {
  return {
    version: SAVED_DEGREES_VERSION,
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

/** Each level's saved progress, kept within its steps and drills. */
function savedProgress(data: unknown): DegreeProgress {
  let progress: DegreeProgress = {};
  for (const level of DEGREE_LEVELS) {
    const entry = field(data, level);
    if (typeof entry !== "object" || entry === null) continue;
    const at = goToDegreeStep(
      level,
      Math.min(count(field(entry, "step")) || 1, finalDegreeStep(level)),
      Math.min(count(field(entry, "drill")), DEGREE_DRILLS.length - 1),
    );
    const done = at.step >= finalDegreeStep(level);
    progress = withLevelProgress(progress, level, {
      ...at,
      points: done ? 0 : Math.min(count(field(entry, "points")), TO_MOVE_UP),
      newest: done
        ? 0
        : Math.min(count(field(entry, "newest")), NEWEST_ANSWERS),
    });
  }
  return progress;
}

/** The saved answers per degree, known degrees only, the last HISTORY. */
function savedHistory(data: unknown): DegreeHistory {
  const answers = field(data, "degrees");
  const kept: Partial<Record<Degree, readonly Degree[]>> = {};
  for (const degree of ALL_DEGREES) {
    const picks = field(answers, String(degree));
    if (!Array.isArray(picks)) continue;
    const known = picks.filter((p): p is Degree =>
      ALL_DEGREES.some((d) => d === p),
    );
    if (known.length) kept[degree] = known.slice(-HISTORY);
  }
  return Object.keys(kept).length ? { degrees: kept } : {};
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
  const octave = field(saved, "octave");
  const octaveRotation = field(saved, "octaveRotation");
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
    octave: REGISTERS.find((r) => r === octave) ?? DEFAULT_SETTINGS.octave,
    octaveRotation:
      ROTATIONS.find((r) => r === octaveRotation) ??
      DEFAULT_SETTINGS.octaveRotation,
  };

  const savedTally = field(data, "tally");
  const tally = emptyTallies();
  for (const degree of STAT_DEGREES) {
    const entry = field(savedTally, String(degree));
    const answered = count(field(entry, "answered"));
    const correct = Math.min(count(field(entry, "correct")), answered);
    tally[degree] = { answered, correct };
  }
  return startDegreeQuiz(random, settings, tally, {
    progressive: field(data, "progressive") === true,
    progress: savedProgress(field(data, "progress")),
    history: savedHistory(field(data, "history")),
  });
}
