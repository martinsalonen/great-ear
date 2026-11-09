import {
  ALL_INTERVALS,
  DEFAULT_KEY,
  OCTAVES,
  SCALES,
  SOUNDS,
  TONICS,
  WAYS,
  type DirectionMode,
  type IntervalName,
  type Key,
} from "./intervals";
import {
  TRACKS,
  WINDOW,
  goToStep,
  ladder,
  withProgress,
  type Progress,
  type RecentAnswer,
} from "./progress";
import { HISTORY, type History } from "./weighting";
import {
  ROTATIONS,
  emptyTally,
  setProgressive,
  startQuiz,
  type QuizState,
  type Rotations,
  type Tally,
} from "./quiz";

/**
 * What the app remembers between visits: the settings and the stats, saved
 * in the browser on this device only (src/ui/storage.ts). Not the current
 * question: a visit starts with a new one.
 *
 * `version` changes if the shape ever does, so an old save is never misread.
 * Adding a field doesn't need a new version: a save from before it simply
 * lacks it, and loads with its default.
 */
export interface SavedQuiz {
  version: typeof SAVED_VERSION;
  settings: {
    sound: QuizState["sound"];
    mode: DirectionMode;
    scale: QuizState["scale"];
    /** The intervals picked from the group, or null for all of it. */
    intervals: QuizState["chosen"];
    key: Key;
    rotation: Rotations;
    /** Progressive practice on or off. Saves from before it lack it. */
    progressive: boolean;
  };
  tally: Tally;
  /** Progressive practice's steps. Saves from before it lack them. */
  progress: Progress;
  /** Recent answers that make weak intervals likelier. Older saves lack them. */
  history: History;
  /**
   * The group progressive practice moves on to at the next question, if a
   * group was just completed. Older saves lack it.
   */
  courseNext: QuizState["courseNext"];
}

export const SAVED_VERSION = 1;

const MODES: readonly DirectionMode[] = ["ascending", "descending", "both"];

/** The part of the quiz worth keeping. */
export function toSaved(state: QuizState): SavedQuiz {
  return {
    version: SAVED_VERSION,
    settings: {
      sound: state.sound,
      mode: state.mode,
      scale: state.scale,
      intervals: state.chosen,
      key: state.key,
      rotation: state.rotation,
      progressive: state.progressive,
    },
    tally: state.tally,
    progress: state.progress,
    history: state.history,
    courseNext: state.courseNext,
  };
}

function field(data: unknown, key: string): unknown {
  return typeof data === "object" && data !== null
    ? (data as Record<string, unknown>)[key]
    : undefined;
}

/** The value if it's one of `allowed`, otherwise `fallback`. */
function oneOf<T>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.find((item) => item === value) ?? fallback;
}

/** A whole number from 0 up, or 0. */
function count(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : 0;
}

/**
 * The saved choice of intervals: the known names in it, or null for all.
 * Saves from before it existed have none, so they ask the whole group.
 */
function savedChoice(data: unknown): IntervalName[] | null {
  if (!Array.isArray(data)) return null;
  return ALL_INTERVALS.filter(({ name }) => data.includes(name)).map(
    ({ name }) => name,
  );
}

/** Every interval and way from the save, each count checked; 0 otherwise. */
function savedTally(data: unknown): Tally {
  const tally = emptyTally();
  for (const way of WAYS) {
    for (const { name } of ALL_INTERVALS) {
      const saved = field(field(data, way), name);
      const answered = count(field(saved, "answered"));
      const correct = count(field(saved, "correct"));
      // More right than asked can't happen: count neither.
      if (correct <= answered) tally[way][name] = { answered, correct };
    }
  }
  return tally;
}

/**
 * Each group's and way's step from the save, kept within its ladder, with
 * its recent answers on the group's intervals; anything else is left out,
 * which means step 1.
 */
function savedProgress(data: unknown): Progress {
  let progress: Progress = {};
  for (const scale of SCALES) {
    const names = ladder(scale);
    for (const track of TRACKS) {
      const saved = field(field(data, scale), track);
      const step = count(field(saved, "step"));
      if (step < 1) continue;
      const answers = field(saved, "recent");
      const recent: RecentAnswer[] = Array.isArray(answers)
        ? answers.flatMap((answer: unknown) => {
            const interval = names.find(
              (name) => name === field(answer, "interval"),
            );
            const correct = field(answer, "correct");
            return interval && typeof correct === "boolean"
              ? [{ interval, correct }]
              : [];
          })
        : [];
      // A focus is kept if it's one of the group's intervals, or null.
      const focus = field(saved, "focus");
      const known = names.find((name) => name === focus);
      progress = withProgress(progress, scale, track, {
        ...goToStep(scale, step),
        recent: recent.slice(-WINDOW),
        newest: count(field(saved, "newest")),
        ...(known ? { focus: known } : focus === null && { focus: null }),
      });
    }
  }
  return progress;
}

/**
 * The recent answers from the save: for each way and interval, the known
 * interval names picked, the last HISTORY of them. Anything else is left
 * out.
 */
function savedHistory(data: unknown): History {
  const history: History = {};
  for (const way of WAYS) {
    for (const { name } of ALL_INTERVALS) {
      const saved = field(field(data, way), name);
      if (!Array.isArray(saved)) continue;
      const picks = saved.flatMap((pick: unknown) => {
        const known = ALL_INTERVALS.find((i) => i.name === pick);
        return known ? [known.name] : [];
      });
      if (picks.length === 0) continue;
      history[way] = { ...history[way], [name]: picks.slice(-HISTORY) };
    }
  }
  return history;
}

/**
 * The quiz to continue from a save, with a new question. Each setting is
 * checked: one that's missing or unknown (from an older version, or edited
 * by hand) takes its default, and the rest are kept. Anything that isn't a
 * save of this version gives null, and the app starts afresh.
 *
 * `fallback` is the key to use if the saved one is unusable: the app passes
 * a random root, as for a first visit.
 */
export function fromSaved(
  data: unknown,
  random: () => number = Math.random,
  fallback?: Key,
): QuizState | null {
  if (field(data, "version") !== SAVED_VERSION) return null;
  const settings = field(data, "settings");
  const defaultKey = fallback ?? DEFAULT_KEY;
  const savedKey = field(settings, "key");
  const key: Key = {
    root: oneOf(field(savedKey, "root"), TONICS, defaultKey.root),
    octave: oneOf(field(savedKey, "octave"), OCTAVES, defaultKey.octave),
  };
  const savedRotation = field(settings, "rotation");
  const rotation: Rotations = {
    root: oneOf(field(savedRotation, "root"), ROTATIONS, "manual"),
    octave: oneOf(field(savedRotation, "octave"), ROTATIONS, "manual"),
  };
  // The same defaults as a first visit's.
  const state = startQuiz(
    random,
    oneOf(field(settings, "mode"), MODES, "ascending"),
    key,
    oneOf(field(settings, "scale"), SCALES, "major"),
    oneOf(field(settings, "sound"), SOUNDS, "melodic"),
    // Checked against the group: see fitChoice.
    savedChoice(field(settings, "intervals")),
  );
  const restored: QuizState = {
    ...state,
    rotation,
    tally: savedTally(field(data, "tally")),
    progress: savedProgress(field(data, "progress")),
    history: savedHistory(field(data, "history")),
  };
  // Progressive practice picks the intervals from its step, not the save,
  // and may have a move to the next group waiting: that only means
  // something with it on.
  if (field(settings, "progressive") !== true) return restored;
  return {
    ...setProgressive(restored, true, random),
    courseNext: oneOf(field(data, "courseNext"), SCALES, null),
  };
}
