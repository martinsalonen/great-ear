import {
  GROUP_QUALITIES,
  type ChordGroup,
  type ChordOctave,
  type ChordQuality,
  type ChordSound,
} from "./chords";
import { NEWEST_ANSWERS, TO_MOVE_UP, scored } from "./progress";
import type { Rotation } from "./quiz";

/**
 * Progressive practice for chords (#161): a level's qualities added one a
 * step, each step drilled four ways, as the interval and scale-degree
 * courses are. The points rule and its numbers are the interval course's.
 */

/**
 * The levels, one after the other: Triads and Sevenths. The groups behind
 * More stay in free practice, as the interval course leaves some out.
 */
export const CHORD_LEVELS = [
  "triads",
  "sevenths",
] as const satisfies readonly ChordGroup[];

export type ChordLevel = (typeof CHORD_LEVELS)[number];

export function isChordLevel(group: ChordGroup): group is ChordLevel {
  return CHORD_LEVELS.some((level) => level === group);
}

/**
 * The order each level adds its qualities: the commonest first, then
 * each new one a note away from one known. Triads: major and minor, then
 * diminished (far more common in music than augmented), then augmented.
 * Sevenths: dominant 7th and minor 7th, the commonest (every V7, every
 * ii7), apart only in the 3rd, which Triads has trained; then major 7th
 * (the dominant's 7th raised), half-diminished (the minor 7th's 5th
 * lowered), diminished 7th (the half-diminished's 7th lowered). The
 * dominant 7th comes first in Kostka and Payne's Tonal Harmony and in the
 * Royal Conservatory's ear-training exams.
 */
export const CHORD_LADDERS: Record<ChordLevel, readonly ChordQuality[]> = {
  triads: ["M", "m", "dim", "aug"],
  sevenths: ["7", "m7", "maj7", "m7b5", "dim7"],
};

/** Step 1 asks the first two, both new; each later step adds one. */
const FIRST_STEP = 2;

/**
 * The quality each new one is introduced after: the one it's a single
 * note away from (#161).
 */
export const INTRODUCED_AFTER: Partial<Record<ChordQuality, ChordQuality>> = {
  // Each level's first two, introduced together before its first question.
  m: "M",
  m7: "7",
  dim: "m",
  aug: "M",
  maj7: "7",
  m7b5: "m7",
  dim7: "m7b5",
};

export function lastChordStep(level: ChordLevel): number {
  return CHORD_LADDERS[level].length - FIRST_STEP + 1;
}

export function finalChordStep(level: ChordLevel): number {
  return lastChordStep(level) + 1;
}

function clampStep(level: ChordLevel, step: number): number {
  return Math.min(Math.max(1, Math.round(step)), finalChordStep(level));
}

/** The qualities a step asks, in the group's answer order. */
export function qualitiesAt(level: ChordLevel, step: number): ChordQuality[] {
  const upTo = Math.min(clampStep(level, step), lastChordStep(level));
  const asked = CHORD_LADDERS[level].slice(0, FIRST_STEP + upTo - 1);
  return GROUP_QUALITIES[level].filter((q) => asked.includes(q));
}

/**
 * The qualities a step is new for: both of step 1's (#161's review), so
 * knowing one well can't carry the other; one after; none once complete.
 */
export function newestAt(level: ChordLevel, step: number): ChordQuality[] {
  const at = clampStep(level, step);
  if (at > lastChordStep(level)) return [];
  if (at === 1) return CHORD_LADDERS[level].slice(0, FIRST_STEP);
  const added = CHORD_LADDERS[level][FIRST_STEP + at - 2];
  return added ? [added] : [];
}

/**
 * The quality a step introduces, after the one it's a note from: a later
 * step's new one, or for step 1 the second of its two, after the first
 * (Minor after Major), so a beginner hears both named before the first
 * question. Null once the level is complete.
 */
export function introducedAt(
  level: ChordLevel,
  step: number,
): ChordQuality | null {
  const added = newestAt(level, step);
  return added[added.length - 1] ?? null;
}

/** A drill's rules. */
export interface ChordDrill {
  sound: ChordSound;
  /** The inversions asked: root position only, or all of them. */
  inversions: readonly number[];
  rootRotation: Rotation;
  /** The octave, or null: it changes every question. */
  octave: ChordOctave | null;
}

/**
 * Each step's drills, from hearing each note to the real-music skill:
 * broken in root position with the root kept for 5 questions; together;
 * together in any inversion; and with the octave changing too.
 */
export const CHORD_DRILLS: readonly ChordDrill[] = [
  { sound: "broken", inversions: [0], rootRotation: 5, octave: 3 },
  { sound: "together", inversions: [0], rootRotation: 1, octave: 3 },
  { sound: "together", inversions: [0, 1, 2, 3], rootRotation: 1, octave: 3 },
  {
    sound: "together",
    inversions: [0, 1, 2, 3],
    rootRotation: 1,
    octave: null,
  },
];

/** Where you are in a level. */
export interface ChordStepProgress {
  step: number;
  drill: number;
  points: number;
  /** Right answers on each of the step's new qualities in this drill. */
  newest: Partial<Record<ChordQuality, number>>;
}

export type ChordProgress = Partial<Record<ChordLevel, ChordStepProgress>>;

export function levelProgress(
  progress: ChordProgress,
  level: ChordLevel,
): ChordStepProgress {
  return progress[level] ?? goToChordStep(level, 1);
}

export function withLevelProgress(
  progress: ChordProgress,
  level: ChordLevel,
  value: ChordStepProgress,
): ChordProgress {
  return { ...progress, [level]: value };
}

function clampDrill(drill: number): number {
  return Math.min(Math.max(0, Math.round(drill)), CHORD_DRILLS.length - 1);
}

export function goToChordStep(
  level: ChordLevel,
  step: number,
  drill = 0,
): ChordStepProgress {
  const at = clampStep(level, step);
  return {
    step: at,
    drill: at >= finalChordStep(level) ? 0 : clampDrill(drill),
    points: 0,
    newest: {},
  };
}

export function chordDrillRules(
  level: ChordLevel,
  progress: ChordStepProgress,
): ChordDrill {
  const last = CHORD_DRILLS[CHORD_DRILLS.length - 1] as ChordDrill;
  if (progress.step >= finalChordStep(level)) return last;
  return CHORD_DRILLS[clampDrill(progress.drill)] ?? last;
}

export function finalChordPlace(level: ChordLevel): number {
  return lastChordStep(level) * CHORD_DRILLS.length + 1;
}

export function chordPlaceOf(
  progress: ChordStepProgress,
  level: ChordLevel,
): number {
  if (progress.step >= finalChordStep(level)) return finalChordPlace(level);
  const step = clampStep(level, progress.step);
  return (step - 1) * CHORD_DRILLS.length + clampDrill(progress.drill) + 1;
}

export function atChordPlace(
  level: ChordLevel,
  place: number,
): ChordStepProgress {
  const final = finalChordPlace(level);
  const at = Math.min(Math.max(1, Math.round(place)), final);
  if (at === final) return goToChordStep(level, finalChordStep(level));
  return goToChordStep(
    level,
    Math.floor((at - 1) / CHORD_DRILLS.length) + 1,
    (at - 1) % CHORD_DRILLS.length,
  );
}

/** Right answers each new quality still needs; empty when none. */
export function newestStillNeeded(
  progress: ChordStepProgress,
  level: ChordLevel,
): { quality: ChordQuality; needed: number }[] {
  if (progress.step >= finalChordStep(level)) return [];
  return newestAt(level, progress.step).map((quality) => ({
    quality,
    needed: Math.max(0, NEWEST_ANSWERS - (progress.newest[quality] ?? 0)),
  }));
}

export function readyToMoveOn(
  progress: ChordStepProgress,
  level: ChordLevel,
): boolean {
  return (
    progress.step < finalChordStep(level) &&
    progress.points >= TO_MOVE_UP &&
    newestStillNeeded(progress, level).every(({ needed }) => needed === 0)
  );
}

/** How far the drill is towards moving on, 0 to 1, for the progress bar. */
export function towardsMoveOn(
  progress: ChordStepProgress,
  level: ChordLevel,
): number {
  if (progress.step >= finalChordStep(level)) return 1;
  const newest = newestStillNeeded(progress, level).reduce(
    (sum, { needed }) => sum + needed,
    0,
  );
  const left = Math.max(TO_MOVE_UP - progress.points, newest);
  return 1 - Math.min(Math.max(0, left), TO_MOVE_UP) / TO_MOVE_UP;
}

/**
 * Adds an answer. Passing the drill moves to the next one; after the
 * step's last, to the next step, with `added` the quality it brings in.
 */
export function recordChordAnswer(
  progress: ChordStepProgress,
  level: ChordLevel,
  answer: { quality: ChordQuality; correct: boolean },
): {
  progress: ChordStepProgress;
  added: ChordQuality | null;
  drillReached: number | null;
  completed: boolean;
} {
  const step = clampStep(level, progress.step);
  const drill = step >= finalChordStep(level) ? 0 : clampDrill(progress.drill);
  const isNew = newestAt(level, step).includes(answer.quality);
  const updated: ChordStepProgress = {
    step,
    drill,
    points: scored(progress.points, answer.correct),
    newest:
      answer.correct && isNew
        ? {
            ...progress.newest,
            // Counted up to what's needed, as a save keeps it.
            [answer.quality]: Math.min(
              (progress.newest[answer.quality] ?? 0) + 1,
              NEWEST_ANSWERS,
            ),
          }
        : progress.newest,
  };
  const none = { added: null, drillReached: null, completed: false };
  if (!readyToMoveOn(updated, level)) return { progress: updated, ...none };
  if (drill < CHORD_DRILLS.length - 1) {
    return {
      progress: goToChordStep(level, step, drill + 1),
      ...none,
      drillReached: drill + 1,
    };
  }
  const next = goToChordStep(level, step + 1);
  const added = newestAt(level, next.step);
  return {
    progress: next,
    added: added.length === 1 ? (added[0] ?? null) : null,
    drillReached: null,
    completed: next.step >= finalChordStep(level),
  };
}

export function nextChordLevel(level: ChordLevel): ChordLevel | null {
  return CHORD_LEVELS[CHORD_LEVELS.indexOf(level) + 1] ?? null;
}

export function previousChordLevel(level: ChordLevel): ChordLevel | null {
  return CHORD_LEVELS[CHORD_LEVELS.indexOf(level) - 1] ?? null;
}
