import {
  SCALE_DEGREES,
  semitones,
  type Degree,
  type DegreeScale,
  type Register,
} from "./degrees";
import { NEWEST_ANSWERS, TO_MOVE_UP, scored } from "./progress";
import type { Rotation } from "./quiz";

/**
 * Progressive practice for scale degrees (#156): a level's degrees added
 * one a step as you learn them, each step drilled in each octave, as the
 * interval course does (progress.ts). The points rule and its numbers are
 * the interval course's own.
 */

/**
 * The levels, one after another: Major, Minor, Chromatic, as the interval
 * course's groups. The other scale groups stay in free practice.
 */
export const DEGREE_LEVELS = ["major", "minor", "chromatic"] as const;

export type DegreeLevel = (typeof DEGREE_LEVELS)[number];

export function isDegreeLevel(scale: DegreeScale): scale is DegreeLevel {
  return DEGREE_LEVELS.some((level) => level === scale);
}

/**
 * The order each level adds its degrees, Kodály-inspired: the tonic
 * chord first, then the rest of the pentatonic, and the two semitone
 * neighbours last, as they're the easiest to confuse (fa and ti in Major,
 * re and le in Minor). Chromatic adds the altered notes to Major's seven.
 */
export const DEGREE_LADDERS: Record<DegreeLevel, readonly Degree[]> = {
  major: [1, 3, 5, 6, 2, 4, 7],
  minor: [1, "b3", 5, "b7", 4, 2, "b6"],
  chromatic: [1, 2, 3, 4, 5, 6, 7, "b7", "b3", "b6", "b5", "b2"],
};

/**
 * How many degrees a level's step 1 asks, and the one it's new for: none
 * in Major, where all three are; me in Minor; te in Chromatic, the first
 * altered note next to Major's seven.
 */
const FIRST_STEP: Record<DegreeLevel, { size: number; newest: Degree | null }> =
  {
    major: { size: 3, newest: null },
    minor: { size: 3, newest: "b3" },
    chromatic: { size: 8, newest: "b7" },
  };

/** The top step, which asks the whole level. */
export function lastDegreeStep(level: DegreeLevel): number {
  return DEGREE_LADDERS[level].length - FIRST_STEP[level].size + 1;
}

/** One past the top step: the level is complete. */
export function finalDegreeStep(level: DegreeLevel): number {
  return lastDegreeStep(level) + 1;
}

function clampStep(level: DegreeLevel, step: number): number {
  return Math.min(Math.max(1, Math.round(step)), finalDegreeStep(level));
}

/** The degrees a step asks, low to high; all of them once complete. */
export function degreesAt(level: DegreeLevel, step: number): Degree[] {
  const upTo = Math.min(clampStep(level, step), lastDegreeStep(level));
  const asked = DEGREE_LADDERS[level].slice(
    0,
    FIRST_STEP[level].size + upTo - 1,
  );
  return SCALE_DEGREES[level].filter((d) => asked.includes(d));
}

/** The degree a step is new for, or null (Major's step 1, complete). */
export function newestAt(level: DegreeLevel, step: number): Degree | null {
  const at = clampStep(level, step);
  if (at > lastDegreeStep(level)) return null;
  if (at === 1) return FIRST_STEP[level].newest;
  return DEGREE_LADDERS[level][FIRST_STEP[level].size + at - 2] ?? null;
}

/** A drill's rules: how often the key changes, and in which octave. */
export interface DegreeDrill {
  keyRotation: Rotation;
  /** The octave the note asked sounds in, or null: a new one each time. */
  register: Register | null;
}

/**
 * Each step's drills, as the interval course's (#137): the middle octave
 * with the key changing every 5 questions, to settle into each degree's
 * sound; the low and high octaves, with a new key every question; then the
 * key and octave both changing every question. The chords stay in the
 * middle; only the note asked moves.
 */
export const DEGREE_DRILLS: readonly DegreeDrill[] = [
  { keyRotation: 5, register: "middle" },
  { keyRotation: 1, register: "low" },
  { keyRotation: 1, register: "high" },
  { keyRotation: 1, register: null },
];

/** Where you are in a level. */
export interface DegreeStepProgress {
  /** From 1 to the top step; one more once the level is complete. */
  step: number;
  /** Which of the step's drills, from 0; complete is always 0. */
  drill: number;
  /** Points towards moving on since this drill began, 0 to TO_MOVE_UP. */
  points: number;
  /** Right answers on the step's newest degree since this drill began. */
  newest: number;
}

/** Every level's progress. A missing one is at its start. */
export type DegreeProgress = Partial<Record<DegreeLevel, DegreeStepProgress>>;

const START: DegreeStepProgress = { step: 1, drill: 0, points: 0, newest: 0 };

export function levelProgress(
  progress: DegreeProgress,
  level: DegreeLevel,
): DegreeStepProgress {
  return progress[level] ?? START;
}

export function withLevelProgress(
  progress: DegreeProgress,
  level: DegreeLevel,
  value: DegreeStepProgress,
): DegreeProgress {
  return { ...progress, [level]: value };
}

function clampDrill(drill: number): number {
  return Math.min(Math.max(0, Math.round(drill)), DEGREE_DRILLS.length - 1);
}

/** Goes to a step's drill, the first by default, from no answers. */
export function goToDegreeStep(
  level: DegreeLevel,
  step: number,
  drill = 0,
): DegreeStepProgress {
  const at = clampStep(level, step);
  return {
    step: at,
    drill: at >= finalDegreeStep(level) ? 0 : clampDrill(drill),
    points: 0,
    newest: 0,
  };
}

/** The drill's rules; complete keeps the last drill's. */
export function drillRules(
  level: DegreeLevel,
  progress: DegreeStepProgress,
): DegreeDrill {
  const last = DEGREE_DRILLS[DEGREE_DRILLS.length - 1] as DegreeDrill;
  if (progress.step >= finalDegreeStep(level)) return last;
  return DEGREE_DRILLS[clampDrill(progress.drill)] ?? last;
}

/** The places on a level, counted from 1: each step's drills, then complete. */
export function finalDegreePlace(level: DegreeLevel): number {
  return lastDegreeStep(level) * DEGREE_DRILLS.length + 1;
}

export function degreePlaceOf(
  progress: DegreeStepProgress,
  level: DegreeLevel,
): number {
  if (progress.step >= finalDegreeStep(level)) return finalDegreePlace(level);
  const step = clampStep(level, progress.step);
  return (step - 1) * DEGREE_DRILLS.length + clampDrill(progress.drill) + 1;
}

/** The step and drill at a place, from no answers, kept within the level. */
export function atDegreePlace(
  level: DegreeLevel,
  place: number,
): DegreeStepProgress {
  const final = finalDegreePlace(level);
  const at = Math.min(Math.max(1, Math.round(place)), final);
  if (at === final) return goToDegreeStep(level, finalDegreeStep(level));
  return goToDegreeStep(
    level,
    Math.floor((at - 1) / DEGREE_DRILLS.length) + 1,
    (at - 1) % DEGREE_DRILLS.length,
  );
}

/**
 * Whether the drill is passed: TO_MOVE_UP points and, if the step is new
 * for a degree, NEWEST_ANSWERS right on it, as for intervals.
 */
export function readyToMoveOn(
  progress: DegreeStepProgress,
  level: DegreeLevel,
): boolean {
  return (
    progress.step < finalDegreeStep(level) &&
    progress.points >= TO_MOVE_UP &&
    (newestAt(level, progress.step) === null ||
      progress.newest >= NEWEST_ANSWERS)
  );
}

/** How many more right answers the newest degree needs; 0 if none. */
export function newestStillNeeded(
  progress: DegreeStepProgress,
  level: DegreeLevel,
): number {
  if (progress.step >= finalDegreeStep(level)) return 0;
  if (newestAt(level, progress.step) === null) return 0;
  return Math.max(0, NEWEST_ANSWERS - progress.newest);
}

/**
 * How far the drill is towards moving on, 0 to 1, for the progress bar: by
 * whichever rule needs more right answers, as for intervals.
 */
export function towardsMoveOn(
  progress: DegreeStepProgress,
  level: DegreeLevel,
): number {
  if (progress.step >= finalDegreeStep(level)) return 1;
  const left = Math.max(
    TO_MOVE_UP - progress.points,
    newestStillNeeded(progress, level),
  );
  return 1 - Math.min(Math.max(0, left), TO_MOVE_UP) / TO_MOVE_UP;
}

/**
 * Adds an answer. If that passes the drill, the result is the next drill
 * from no answers; after the step's last drill, the next step's first,
 * with `added` the degree it brings in. `completed` says the level is.
 */
export function recordDegreeAnswer(
  progress: DegreeStepProgress,
  level: DegreeLevel,
  answer: { degree: Degree; correct: boolean },
): {
  progress: DegreeStepProgress;
  added: Degree | null;
  drillReached: number | null;
  completed: boolean;
} {
  const step = clampStep(level, progress.step);
  const drill = step >= finalDegreeStep(level) ? 0 : clampDrill(progress.drill);
  const updated: DegreeStepProgress = {
    step,
    drill,
    points: scored(progress.points, answer.correct),
    newest:
      progress.newest +
      (answer.correct && answer.degree === newestAt(level, step) ? 1 : 0),
  };
  const none = { added: null, drillReached: null, completed: false };
  if (!readyToMoveOn(updated, level)) return { progress: updated, ...none };
  if (drill < DEGREE_DRILLS.length - 1) {
    return {
      progress: goToDegreeStep(level, step, drill + 1),
      ...none,
      drillReached: drill + 1,
    };
  }
  const next = goToDegreeStep(level, step + 1);
  return {
    progress: next,
    added: newestAt(level, next.step),
    drillReached: null,
    completed: next.step >= finalDegreeStep(level),
  };
}

/** The level after this one in the course, or null after the last. */
export function nextDegreeLevel(level: DegreeLevel): DegreeLevel | null {
  return DEGREE_LEVELS[DEGREE_LEVELS.indexOf(level) + 1] ?? null;
}

/** The level before this one, or null before the first. */
export function previousDegreeLevel(level: DegreeLevel): DegreeLevel | null {
  return DEGREE_LEVELS[DEGREE_LEVELS.indexOf(level) - 1] ?? null;
}

/** "Level 2 of 3". */
export function degreeLevelNumber(level: DegreeLevel): {
  number: number;
  of: number;
} {
  return {
    number: DEGREE_LEVELS.indexOf(level) + 1,
    of: DEGREE_LEVELS.length,
  };
}

/**
 * The degree a new one is introduced next to (#156's review): the nearest
 * one already learnt, as a neighbour figure to listen to and sing (mi fa
 * mi, do ti do). Do counts above as well as below, so ti's neighbour is
 * the do above. On a tie, the lower one.
 */
export function neighbourOf(added: Degree, known: readonly Degree[]): Degree {
  const pitch = semitones(added);
  let best: { degree: Degree; distance: number; at: number } | null = null;
  for (const degree of known) {
    if (degree === added) continue;
    const places = degree === 1 ? [semitones(degree), 12] : [semitones(degree)];
    for (const at of places) {
      const distance = Math.abs(at - pitch);
      if (
        best === null ||
        distance < best.distance ||
        (distance === best.distance && at < best.at)
      ) {
        best = { degree, distance, at };
      }
    }
  }
  if (best === null) throw new RangeError("no degree learnt yet");
  return best.degree;
}
