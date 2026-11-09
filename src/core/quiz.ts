import {
  ALL_INTERVALS,
  DEFAULT_KEY,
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
  NEWEST_ANSWERS,
  goToStep,
  newIn,
  finalStep,
  masteredIntervals,
  nextInCourse,
  progressFor,
  recordAnswer,
  rotationAt,
  stageOf,
  startingStep,
  stepIntervals,
  stepNewest,
  trackOf,
  withProgress,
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
   * The intervals picked from the group to practise, smallest first, or
   * null for all of it. Always at least two, and never the whole group.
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
   * The variety stage the last answer reached (1 to 4, or 5 when the group
   * is complete; see progress.ts), shown until the next answer, or null.
   */
  reachedStage: number | null;
  /**
   * The group progressive practice moves on to at the next question,
   * because the last answer completed this one (#120), or null.
   */
  courseNext: Scale | null;
  /** The group the course just moved on to, shown until the next answer. */
  enteredGroup: Scale | null;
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

/** The intervals asked: the chosen ones, or the whole group. */
export function askedIntervals(
  scale: Scale,
  chosen: readonly IntervalName[] | null,
): readonly Interval[] {
  const group = SCALE_INTERVALS[scale];
  return chosen ? group.filter(({ name }) => chosen.includes(name)) : group;
}

/**
 * A choice of intervals as `QuizState.chosen` keeps it, for the group: the
 * group's intervals among `names`, smallest first. The whole group, or
 * fewer than two, is null: all of the group is asked.
 */
export function fitChoice(
  scale: Scale,
  names: readonly IntervalName[] | null,
): readonly IntervalName[] | null {
  if (!names) return null;
  const group = SCALE_INTERVALS[scale];
  const kept = group
    .filter(({ name }) => names.includes(name))
    .map(({ name }) => name);
  return kept.length < MIN_CHOSEN || kept.length === group.length ? null : kept;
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
 * How likely each interval is to be asked next (weighting.ts), and in
 * progressive practice double for the step's newest interval until it has
 * the answers it needs to move up: so it's heard sooner.
 */
function weights(state: QuizState): (name: IntervalName, way: Way) => number {
  const progress = currentProgress(state);
  const boosted =
    state.progressive && progress.newest < NEWEST_ANSWERS
      ? stepNewest(progress, state.scale)
      : null;
  return (name, way) =>
    weightOf(state.history, way, name) * (name === boosted ? 2 : 1);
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
  const picked = fitChoice(scale, chosen);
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
    reachedStage: null,
    courseNext: null,
    enteredGroup: null,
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
    reachedStage: null,
    // A move to the next group still waits for Next, even after a reload
    // has asked another question first.
    courseNext: state.courseNext,
    enteredGroup: null,
    history: recordInHistory(state.history, direction, asked, chosen),
  };
  if (!state.progressive) return answered;

  // Progressive practice counts the answer towards the next step.
  const track = trackOf(state.sound, state.mode);
  const stepBefore = currentProgress(state).step;
  const { progress, added } = recordAnswer(
    currentProgress(state),
    state.scale,
    { interval: asked, correct },
  );
  const stage = stageOf(state.scale, progress.step);
  // Moving up only adds an interval or variety, so the answered question
  // stays.
  return followLadder({
    ...answered,
    progress: withProgress(state.progress, state.scale, track, progress),
    introduced: added,
    reachedStage: progress.step > stepBefore && stage > 0 ? stage : null,
    // Completing the group: on to the next in the course, at Next.
    courseNext:
      progress.step > stepBefore && progress.step >= finalStep(state.scale)
        ? nextInCourse(state.scale)
        : state.courseNext,
  });
}

/**
 * Moves progressive practice on to the next group in the course: it starts
 * where what you've mastered takes you (`startingStep`), or where you'd
 * already got to in it, whichever is further.
 */
function moveOn(
  state: QuizState,
  scale: Scale,
  random: () => number,
): QuizState {
  const track = trackOf(state.sound, state.mode);
  const existing = progressFor(state.progress, scale, track);
  const known = masteredIntervals(state.progress, track);
  const start = startingStep(scale, known);
  // The step's new interval, if it has one, may not be its last: Minor
  // starts at P5, P8, m3, P4, M2, new for its minor 3rd.
  const focus =
    newIn(scale, known).find((name) =>
      stepIntervals(scale, start).includes(name),
    ) ?? null;
  const progress =
    existing.step >= start
      ? state.progress
      : withProgress(state.progress, scale, track, {
          ...goToStep(scale, start),
          focus,
        });
  return followLadder(
    { ...state, scale, progress, courseNext: null, enteredGroup: scale },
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
 * In progressive practice, sets the chosen intervals and how often the root
 * and octave change to the current step's. The current question stays if
 * its interval is still asked; otherwise a new one replaces it. Free
 * practice is returned unchanged.
 */
function followLadder(
  given: QuizState,
  random: () => number = Math.random,
): QuizState {
  if (!given.progressive) return given;
  const { step } = currentProgress(given);
  const state = withRotation(given, rotationAt(given.scale, step));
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
      reachedStage: null,
      courseNext: null,
      enteredGroup: null,
    },
    random,
  );
}

/**
 * Goes to another step of the current group's ladder, practising the
 * current way, and starts counting its answers afresh. Only in
 * progressive practice.
 */
export function changeStep(
  state: QuizState,
  step: number,
  random: () => number = Math.random,
): QuizState {
  if (!state.progressive) return state;
  const next = goToStep(state.scale, step);
  if (next.step === currentProgress(state).step) return state;
  const track = trackOf(state.sound, state.mode);
  return followLadder(
    {
      ...state,
      progress: withProgress(state.progress, state.scale, track, next),
      introduced: null,
      reachedStage: null,
      courseNext: null,
      enteredGroup: null,
    },
    random,
  );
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
        reachedStage: null,
        courseNext: null,
        enteredGroup: null,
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
      reachedStage: null,
      courseNext: null,
      enteredGroup: null,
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
  return followLadder(
    {
      ...state,
      sound,
      autoChange: null,
      question: newQuestion(
        state.mode,
        state.key,
        askedIntervals(state.scale, state.chosen),
        random,
        state.question.interval,
        sound,
      ),
      lastResult: null,
      introduced: null,
      reachedStage: null,
      courseNext: null,
      enteredGroup: null,
    },
    random,
  );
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
  // In progressive practice, the new group's own step decides instead.
  const chosen = state.progressive
    ? fitChoice(
        scale,
        stepIntervals(scale, currentProgress({ ...state, scale }).step),
      )
    : fitChoice(scale, state.chosen);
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
    reachedStage: null,
    courseNext: null,
    enteredGroup: null,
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
  const chosen = fitChoice(state.scale, names);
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
          reachedStage: null,
          courseNext: null,
          enteredGroup: null,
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
      reachedStage: null,
      courseNext: null,
      enteredGroup: null,
    };
  }
  return {
    ...state,
    chosen,
    progressive: false,
    introduced: null,
    reachedStage: null,
    courseNext: null,
    enteredGroup: null,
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
        reachedStage: null,
        courseNext: null,
        enteredGroup: null,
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
