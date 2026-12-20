import {
  ALL_INTERVALS,
  DEFAULT_KEY,
  NINTHS,
  OCTAVES,
  SCALE_INTERVALS,
  TONICS,
  WAYS,
  createQuestion,
  pickDirection,
  pickOther,
  rootNote,
  type DirectionMode,
  type Interval,
  type IntervalName,
  type IntervalQuestion,
  type Key,
  type Octave,
  type Scale,
  type Sound,
  type Way,
} from "./intervals";
import {
  atPlace,
  drillOf,
  finalPlace,
  goToStep,
  finalStep,
  masteredGroups,
  NEWEST_SHARE,
  nextLevel,
  placeOf,
  previousLevel,
  progressFor,
  recordAnswer,
  rotationAt,
  startOf,
  stepIntervals,
  stepNewest,
  trackOf,
  withProgress,
  type Level,
  type Progress,
  type StepProgress,
} from "./progress";
import { accuracy } from "./stats";
import { recordInHistory, weightOf, type History } from "./weighting";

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
  /**
   * The intervals picked to practise, smallest first, including any 9ths.
   * Always at least two. Null means the whole scale group without 9ths.
   */
  chosen: readonly IntervalName[] | null;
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
  /**
   * Progressive practice (progress.ts): the chosen intervals follow the
   * group's ladder, and more are added as you answer well. Off, you choose
   * them yourself.
   */
  progressive: boolean;
  /** Where you are on each group's ladder, each way of practising. */
  progress: Progress;
  /**
   * The interval the last answer brought in by moving up a step, shown
   * until the next answer, or null.
   */
  introduced: IntervalName | null;
  /**
   * The octave drill the last answer moved on to (from 1; see `DRILLS`), or
   * "complete" when it completed the level. Cleared on the next answer
   * or on entering another level.
   */
  reached: number | "complete" | null;
  /**
   * The level, a group practised one way, that progressive practice moves
   * on to at the next question, because the last answer completed this one
   * (#120, #137), or null.
   */
  courseNext: Level | null;
  /** The level the course just moved on to, shown until the next answer. */
  enteredLevel: Level | null;
  /**
   * Each interval's last answers, each way (weighting.ts): the next
   * question is likelier to be one you've been getting wrong.
   */
  history: History;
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

/** The fewest intervals you can practise: with one, there's no question. */
export const MIN_CHOSEN = 2;

/** The intervals asked, with 9ths only when explicitly chosen. */
export function askedIntervals(
  scale: Scale,
  chosen: readonly IntervalName[] | null,
  sound: Sound = "melodic",
): readonly Interval[] {
  const group = SCALE_INTERVALS[scale];
  if (!chosen) return group;
  const options = sound === "melodic" ? [...group, ...NINTHS] : group;
  return options.filter(({ name }) => chosen.includes(name));
}

/** Whether all of the scale is on, regardless of the optional 9ths. */
export function wholeScaleChosen(
  scale: Scale,
  chosen: readonly IntervalName[] | null,
): boolean {
  return (
    !chosen || SCALE_INTERVALS[scale].every(({ name }) => chosen.includes(name))
  );
}

/** Select a whole scale, keeping any 9ths the learner has added. */
export function wholeScale(
  scale: Scale,
  chosen: readonly IntervalName[] | null,
): QuizState["chosen"] {
  const extra = NINTHS.filter(({ name }) => chosen?.includes(name));
  if (!extra.length) return null;
  return [...SCALE_INTERVALS[scale], ...extra].map(({ name }) => name);
}

/**
 * Keep the choices available in this group and sound. Fall back to the
 * whole scale if fewer than two remain, e.g. after switching to harmonic.
 */
export function fitChoice(
  scale: Scale,
  names: readonly IntervalName[] | null,
  sound: Sound = "melodic",
): readonly IntervalName[] | null {
  if (!names) return null;
  const kept = askedIntervals(scale, names, sound);
  if (kept.length < MIN_CHOSEN) return null;
  if (
    kept.length === SCALE_INTERVALS[scale].length &&
    wholeScaleChosen(scale, names)
  )
    return null;
  return kept.map(({ name }) => name);
}

/**
 * A harmonic question has no direction to pick. The quiz has no key, so
 * notes always get their plain names. `weight` makes some intervals
 * likelier, played in the direction picked; by default all are equal.
 */
function newQuestion(
  mode: DirectionMode,
  key: Key,
  intervals: readonly Interval[],
  random: () => number,
  previous?: IntervalName,
  sound: Sound = "melodic",
  weight?: (name: IntervalName, way: Way) => number,
): IntervalQuestion {
  const direction: Way =
    sound === "harmonic" ? "harmonic" : pickDirection(mode, random);
  return createQuestion(
    random,
    previous,
    direction,
    rootNote(key),
    intervals,
    true,
    weight && ((name) => weight(name, direction)),
  );
}

/**
 * How likely each interval is to be asked next (weighting.ts). In
 * progressive practice the step's newest interval, the one being learned,
 * counts double through all of the step's drills (#137), and on a big step
 * more (`newestBoost`). Its own mistakes still add to that, as anyone's do.
 */
function weights(state: QuizState): (name: IntervalName, way: Way) => number {
  const progress = currentProgress(state);
  const boosted = state.progressive ? stepNewest(progress, state.scale) : null;
  const boost = newestBoost(askedIntervals(state.scale, state.chosen).length);
  return (name, way) =>
    weightOf(state.history, way, name) * (name === boosted ? boost : 1);
}

/**
 * How many times the weight of the others the newest of `count` intervals
 * gets: double, or on a big step enough to be NEWEST_SHARE of the weight
 * when none have recent mistakes. Its share of the questions is a little
 * lower on a big step (see NEWEST_SHARE). At a fixed double, the newest of
 * 12 came up only 1 in 7 times, and its drills mostly waited for its
 * NEWEST_ANSWERS.
 */
export function newestBoost(count: number): number {
  const others = Math.max(0, count - 1);
  return Math.max(2, (others * NEWEST_SHARE) / (1 - NEWEST_SHARE));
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
  chosen: readonly IntervalName[] | null = null,
): QuizState {
  const picked = fitChoice(scale, chosen, sound);
  return {
    sound,
    mode,
    key,
    scale,
    chosen: picked,
    rotation: { root: "manual", octave: "manual" },
    askedInRoot: 1,
    askedInOctave: 1,
    autoChange: null,
    question: newQuestion(
      mode,
      key,
      askedIntervals(scale, picked),
      random,
      undefined,
      sound,
    ),
    tally: emptyTally(),
    lastResult: null,
    progressive: false,
    progress: {},
    introduced: null,
    reached: null,
    courseNext: null,
    enteredLevel: null,
    history: {},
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
  const answered: QuizState = {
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
    introduced: null,
    reached: null,
    // A move to the next group still waits for Next, even after a reload
    // has asked another question first.
    courseNext: state.courseNext,
    enteredLevel: null,
    history: recordInHistory(state.history, direction, asked, chosen),
  };
  if (!state.progressive) return answered;

  // Progressive practice counts the answer towards the next drill.
  const track = trackOf(state.sound, state.mode);
  const was = currentProgress(state);
  const { progress, added } = recordAnswer(was, state.scale, {
    interval: asked,
    correct,
  });
  const completed =
    progress.step > was.step && progress.step >= finalStep(state.scale);
  const drill = drillOf(progress, state.scale);
  // Moving up only adds an interval or variety, so the answered question
  // stays.
  return followLadder({
    ...answered,
    progress: withProgress(state.progress, state.scale, track, progress),
    introduced: added,
    reached: completed
      ? "complete"
      : progress.step === was.step && drill > drillOf(was, state.scale)
        ? drill
        : null,
    // Completing the level: on to the next in the course, at Next.
    courseNext: completed ? nextLevel(state.scale, track) : state.courseNext,
  });
}

/**
 * Moves progressive practice on to the next level in the course: its group,
 * and melodically its direction too. It starts where what you know takes
 * you (`knownIntervals`, `startingStep`), or where you'd already got to
 * in it, whichever is further.
 */
function moveOn(
  state: QuizState,
  level: Level,
  random: () => number,
): QuizState {
  const { scale, track } = level;
  const mode = track === "harmonic" ? state.mode : track;
  const existing = progressFor(state.progress, scale, track);
  // The step's new interval, if it has one, may not be its last: Minor
  // starts at P5, P8, m3, P4, M2, new for its minor 3rd.
  const { step: start, ...focus } = startOf(
    scale,
    masteredGroups(state.progress, track),
  );
  const progress =
    existing.step >= start
      ? state.progress
      : withProgress(state.progress, scale, track, {
          ...goToStep(scale, start),
          ...focus,
        });
  return followLadder(
    {
      ...state,
      scale,
      mode,
      progress,
      introduced: null,
      reached: null,
      courseNext: null,
      enteredLevel: level,
    },
    random,
  );
}

/** Where progressive practice is, for the current group and way. */
export function currentProgress(state: QuizState): StepProgress {
  return progressFor(
    state.progress,
    state.scale,
    trackOf(state.sound, state.mode),
  );
}

/**
 * In progressive practice, sets the chosen intervals, how often the root
 * and octave change, and the octave, to the current step's. The current
 * question stays if its interval is still asked and, unless it's been
 * answered, it's in that octave; otherwise a new one replaces it. An
 * answered one keeps its feedback, and the next question is in the new
 * octave. Free practice is returned unchanged.
 */
function followLadder(
  given: QuizState,
  random: () => number = Math.random,
): QuizState {
  if (!given.progressive) return given;
  const at = currentProgress(given);
  const { step } = at;
  const rotation = rotationAt(given.scale, at);
  const state = withRegister(
    withRotation(given, rotation),
    rotation.register,
    random,
  );
  const chosen = fitChoice(state.scale, stepIntervals(state.scale, step));
  if (String(chosen) === String(state.chosen)) return state;
  const asked = askedIntervals(state.scale, chosen);
  if (asked.some(({ name }) => name === state.question.interval)) {
    return { ...state, chosen };
  }
  return {
    ...state,
    chosen,
    autoChange: null,
    question: newQuestion(
      state.mode,
      state.key,
      asked,
      random,
      state.question.interval,
      state.sound,
    ),
    lastResult: null,
  };
}

/**
 * Turns progressive practice on or off. On, the chosen intervals follow
 * the group's ladder from where you were; off, they stay as they are.
 */
export function setProgressive(
  state: QuizState,
  on: boolean,
  random: () => number = Math.random,
): QuizState {
  if (on === state.progressive) return state;
  return followLadder(
    {
      ...state,
      progressive: on,
      introduced: null,
      reached: null,
      courseNext: null,
      enteredLevel: null,
    },
    random,
  );
}

/**
 * Goes to another step of the current group's ladder, at its first drill,
 * practising the current way, and starts counting its answers afresh. Only
 * in progressive practice.
 */
export function changeStep(
  state: QuizState,
  step: number,
  random: () => number = Math.random,
): QuizState {
  if (!state.progressive) return state;
  return goToPlace(state, goToStep(state.scale, step), random);
}

/**
 * ‹ and ›: one drill down or up the current group's ladder, from no
 * answers. Past complete, › moves on to the course's next level (#137);
 * reaching complete doesn't, as only an answer completes a level. Below
 * the first drill, ‹ goes back to the previous level, where you left it.
 * Either way, a new question follows, in the level's direction. Only in
 * progressive practice.
 */
export function stepBy(
  state: QuizState,
  by: 1 | -1,
  random: () => number = Math.random,
): QuizState {
  if (!state.progressive) return state;
  const track = trackOf(state.sound, state.mode);
  const at = currentProgress(state);
  const place = placeOf(at, state.scale) + by;
  if (place > finalPlace(state.scale)) {
    const level = nextLevel(state.scale, track);
    if (!level) return state;
    const moved = moveOn(state, level, random);
    return withNewQuestion(moved, state.question.interval, random);
  }
  if (place < 1) {
    const level = previousLevel(state.scale, track);
    if (!level) return state;
    const back = followLadder(
      {
        ...state,
        scale: level.scale,
        mode: level.track === "harmonic" ? state.mode : level.track,
        introduced: null,
        reached: null,
        courseNext: null,
        enteredLevel: null,
      },
      random,
    );
    return withNewQuestion(back, state.question.interval, random);
  }
  const { step, drill } = atPlace(state.scale, place);
  const next: StepProgress = {
    ...goToStep(state.scale, step, drill),
    // A focus lasts through its step's drills.
    ...(step === at.step && at.focus !== undefined && { focus: at.focus }),
  };
  return goToPlace(state, next, random);
}

/** Puts the current group and way at this progress, if it's elsewhere. */
function goToPlace(
  state: QuizState,
  next: StepProgress,
  random: () => number,
): QuizState {
  const at = currentProgress(state);
  if (
    next.step === at.step &&
    drillOf(next, state.scale) === drillOf(at, state.scale)
  ) {
    return state;
  }
  const track = trackOf(state.sound, state.mode);
  return followLadder(
    {
      ...state,
      progress: withProgress(state.progress, state.scale, track, next),
      introduced: null,
      reached: null,
      courseNext: null,
      enteredLevel: null,
    },
    random,
  );
}

/**
 * A new question for the state's group, direction and sound, after a move
 * between levels has changed them.
 */
function withNewQuestion(
  state: QuizState,
  previous: IntervalName,
  random: () => number,
): QuizState {
  return {
    ...state,
    autoChange: null,
    question: newQuestion(
      state.mode,
      state.key,
      askedIntervals(state.scale, state.chosen),
      random,
      previous,
      state.sound,
    ),
    lastResult: null,
  };
}

/**
 * Moves to the octave a step's drill is practised in (#137), or keeps it
 * when that's null. The current question is in the old one, so a new one
 * replaces it, unless it's been answered.
 */
function withRegister(
  state: QuizState,
  register: Octave | null,
  random: () => number,
): QuizState {
  if (register === null || register === state.key.octave) return state;
  const key = { ...state.key, octave: register };
  const moved = { ...state, key, askedInOctave: 1 };
  if (state.lastResult) return moved;
  return withNewQuestion(moved, state.question.interval, random);
}

/** Whether a rotation is due after `asked` questions. */
function due(rotation: Rotation, asked: number): boolean {
  return rotation !== "manual" && asked >= rotation;
}

/**
 * Moves on to a new question, not the same interval again unless it needs
 * practice (`createQuestion`). If
 * the key or octave is due to change by itself, the new question is in a
 * different, randomly picked tonic or octave.
 */
export function nextQuestion(
  given: QuizState,
  random: () => number = Math.random,
): QuizState {
  const state = given.courseNext
    ? moveOn(given, given.courseNext, random)
    : given;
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
      askedIntervals(state.scale, state.chosen),
      random,
      state.question.interval,
      state.sound,
      weights(state),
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
    return followLadder(
      {
        ...state,
        mode,
        introduced: null,
        reached: null,
        courseNext: null,
        enteredLevel: null,
      },
      random,
    );
  }
  return followLadder(
    {
      ...state,
      mode,
      autoChange: null,
      question: newQuestion(
        mode,
        state.key,
        askedIntervals(state.scale, state.chosen),
        random,
        state.question.interval,
      ),
      lastResult: null,
      introduced: null,
      reached: null,
      courseNext: null,
      enteredLevel: null,
    },
    random,
  );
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
  const chosen = fitChoice(state.scale, state.chosen, sound);
  return followLadder(
    {
      ...state,
      sound,
      chosen,
      autoChange: null,
      question: newQuestion(
        state.mode,
        state.key,
        askedIntervals(state.scale, chosen),
        random,
        state.question.interval,
        sound,
      ),
      lastResult: null,
      introduced: null,
      reached: null,
      courseNext: null,
      enteredLevel: null,
    },
    random,
  );
}

/**
 * Switches to another octave. The current question is in the old one, so a
 * new one replaces it, even if it was answered. The root and the tally are
 * kept: an interval is the same skill in every octave. Chosen by hand, it
 * switches progressive practice off, keeping its progress, as the root and
 * octave changes do: each drill sets its own octave (#137), and an answer
 * in another octave mustn't count towards it.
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
    ...(state.progressive && {
      progressive: false,
      introduced: null,
      reached: null,
      courseNext: null,
      enteredLevel: null,
    }),
    key,
    // An octave you pick yourself starts the count again.
    askedInOctave: 1,
    autoChange: null,
    question: newQuestion(
      state.mode,
      key,
      askedIntervals(state.scale, state.chosen),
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
 *
 * A choice of intervals carries over where it can: the ones the new group
 * also has stay chosen, so the 4th and 5th of Major stay the 4th and 5th in
 * Minor. If fewer than two are left, or nothing was left out, the new
 * group is asked whole.
 */
export function changeScale(
  state: QuizState,
  scale: Scale,
  random: () => number = Math.random,
): QuizState {
  if (scale === state.scale) return state;
  let chosen: QuizState["chosen"];
  if (state.progressive) {
    const { step } = currentProgress({ ...state, scale });
    chosen = fitChoice(scale, stepIntervals(scale, step));
  } else if (wholeScaleChosen(state.scale, state.chosen)) {
    chosen = wholeScale(scale, state.chosen);
  } else {
    chosen = fitChoice(scale, state.chosen, state.sound);
  }
  const changed: QuizState = {
    ...state,
    scale,
    chosen,
    autoChange: null,
    question: newQuestion(
      state.mode,
      state.key,
      askedIntervals(scale, chosen),
      random,
      state.question.interval,
      state.sound,
    ),
    lastResult: null,
    introduced: null,
    reached: null,
    courseNext: null,
    enteredLevel: null,
  };
  // In progressive practice, the new group's step also sets the rotation.
  return followLadder(changed, random);
}

/**
 * Practises only some of the group's intervals, or all of it with null.
 * Fewer than two can't be chosen: the state is returned unchanged. The
 * current question stays if its interval is still asked; otherwise a new
 * one replaces it. The tally is kept. Choosing by hand switches
 * progressive practice off, keeping its progress for later.
 */
export function changeIntervals(
  state: QuizState,
  names: readonly IntervalName[] | null,
  random: () => number = Math.random,
): QuizState {
  const chosen = fitChoice(state.scale, names, state.sound);
  if (chosen === null && names !== null) {
    // Fewer than two, or the whole group: only the whole group is allowed.
    const group = SCALE_INTERVALS[state.scale];
    const all = group.every(({ name }) => names.includes(name));
    if (!all) return state;
  }
  if (String(chosen) === String(state.chosen)) {
    // The same intervals, but chosen by hand all the same.
    return state.progressive
      ? {
          ...state,
          progressive: false,
          introduced: null,
          reached: null,
          courseNext: null,
          enteredLevel: null,
        }
      : state;
  }
  const asked = askedIntervals(state.scale, chosen);
  if (asked.some(({ name }) => name === state.question.interval)) {
    return {
      ...state,
      chosen,
      progressive: false,
      introduced: null,
      reached: null,
      courseNext: null,
      enteredLevel: null,
    };
  }
  return {
    ...state,
    chosen,
    progressive: false,
    introduced: null,
    reached: null,
    courseNext: null,
    enteredLevel: null,
    autoChange: null,
    question: newQuestion(
      state.mode,
      state.key,
      asked,
      random,
      state.question.interval,
      state.sound,
    ),
    lastResult: null,
  };
}

/**
 * Turns one of the group's intervals on or off. At least two stay on:
 * turning off one of the last two changes nothing.
 */
export function toggleInterval(
  state: QuizState,
  name: IntervalName,
  random: () => number = Math.random,
): QuizState {
  const on = askedIntervals(state.scale, state.chosen).map((i) => i.name);
  const next = on.includes(name) ? on.filter((n) => n !== name) : [...on, name];
  return changeIntervals(state, next, random);
}

/**
 * Sets how often the root and octave change by themselves. The count starts
 * again from the current question for whichever setting changed. Setting
 * them by hand switches progressive practice off, keeping its progress.
 */
export function changeRotation(
  state: QuizState,
  rotation: Partial<Rotations>,
): QuizState {
  const changed = withRotation(state, { ...state.rotation, ...rotation });
  if (changed === state) return state;
  // Chosen by hand: progressive practice, which sets them, is switched off.
  return state.progressive
    ? {
        ...changed,
        progressive: false,
        introduced: null,
        reached: null,
        courseNext: null,
        enteredLevel: null,
      }
    : changed;
}

/** The rotation set, starting the count again for whichever changed. */
function withRotation(state: QuizState, next: Rotations): QuizState {
  if (
    next.root === state.rotation.root &&
    next.octave === state.rotation.octave
  ) {
    return state;
  }
  return {
    ...state,
    rotation: { root: next.root, octave: next.octave },
    askedInRoot: next.root === state.rotation.root ? state.askedInRoot : 1,
    askedInOctave:
      next.octave === state.rotation.octave ? state.askedInOctave : 1,
  };
}

/**
 * Clears every count, and the recent answers that make weak intervals
 * likelier, keeping the settings and the current question. Progressive
 * practice's steps are kept: Step ‹ goes back down.
 */
export function resetTally(state: QuizState): QuizState {
  return { ...state, tally: emptyTally(), history: {} };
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
