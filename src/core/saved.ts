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
  ROTATIONS,
  emptyTally,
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
  };
  tally: Tally;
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
    },
    tally: state.tally,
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
  return { ...state, rotation, tally: savedTally(field(data, "tally")) };
}
