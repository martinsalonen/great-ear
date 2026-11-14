import { NEWEST_ANSWERS, RIGHT_POINTS, WRONG_POINTS } from "./progress";
import { NUMERALS, type Length, type Numeral } from "./progressions";
import type { Rotation } from "./quiz";

/**
 * Progressive practice for chord progressions (#164): one level, Major,
 * adding one chord a step, each step drilled from short progressions in
 * one key to longer ones in a new key every question. The points rule is
 * the other courses' (+1 right, −3 wrong), with a higher target, as each
 * question has several answers.
 */

/**
 * What each step adds: I, IV and V first, one of each function (tonic,
 * predominant, dominant); then ii, which does IV's job, vi, iii, and
 * vii°, which does V's. iii and vii° are the least common in music.
 */
export const STEP_CHORDS: readonly (readonly Numeral[])[] = [
  ["I", "IV", "V"],
  ["ii"],
  ["vi"],
  ["iii"],
  ["vii"],
];

/** The steps with something new; the one after is "complete". */
export const LAST_PROGRESSION_STEP = STEP_CHORDS.length;
export const FINAL_PROGRESSION_STEP = LAST_PROGRESSION_STEP + 1;

/**
 * Points to move on: the other courses' 12, doubled, since one question
 * has 2 to 4 answers here (#164's review).
 */
export const TO_MOVE_ON = 24;

/** A drill's rules. */
export interface ProgressionDrill {
  length: Length;
  keyRotation: Rotation;
}

/**
 * Each step's drills (#164's review): 3 chords with the key kept for 5
 * questions, then a new key every question, at 3 chords and at 4, so a
 * remembered pitch can't stand in for hearing the key. The last step adds
 * 5 chords.
 */
export const PROGRESSION_DRILLS: readonly ProgressionDrill[] = [
  { length: 3, keyRotation: 5 },
  { length: 3, keyRotation: 1 },
  { length: 4, keyRotation: 1 },
];

const LAST_STEP_DRILL: ProgressionDrill = { length: 5, keyRotation: 1 };

function clampStep(step: number): number {
  return Math.min(Math.max(1, Math.round(step)), FINAL_PROGRESSION_STEP);
}

/** How many drills a step has. */
export function drillsAt(step: number): number {
  return clampStep(step) === LAST_PROGRESSION_STEP
    ? PROGRESSION_DRILLS.length + 1
    : PROGRESSION_DRILLS.length;
}

function clampDrill(step: number, drill: number): number {
  return Math.min(Math.max(0, Math.round(drill)), drillsAt(step) - 1);
}

/** The chords a step asks, in the answers' order. */
export function chordsAt(step: number): Numeral[] {
  const upTo = Math.min(clampStep(step), LAST_PROGRESSION_STEP);
  const asked = STEP_CHORDS.slice(0, upTo).flat();
  return NUMERALS.filter((n) => asked.includes(n));
}

/** The chords a step is new for: all three of step 1's; none once complete. */
export function newestAt(step: number): Numeral[] {
  const at = clampStep(step);
  if (at > LAST_PROGRESSION_STEP) return [];
  return [...(STEP_CHORDS[at - 1] ?? [])];
}

/**
 * Each step's introduction (#164's review): the new chord next to the one
 * it's easiest to mistake it for, in a short phrase, then the same phrase
 * with the new chord. Step 1 plays its three chords.
 */
export const INTRODUCTIONS: Record<
  number,
  { phrases: readonly (readonly Numeral[])[]; text: string }
> = {
  1: {
    phrases: [["I", "IV", "V", "I"]],
    text: "I, IV and V: the chords on do, fa and so. Listen to the bass.",
  },
  2: {
    phrases: [
      ["I", "IV", "V"],
      ["I", "ii", "V"],
    ],
    text: "IV, then ii: the chord on re. It's minor, and leads to V as IV does.",
  },
  3: {
    phrases: [
      ["I", "ii", "V"],
      ["I", "vi", "V"],
    ],
    text: "ii, then vi: the chord on la. Both are minor, so listen to the bass.",
  },
  4: {
    phrases: [
      ["I", "vi", "IV"],
      ["I", "iii", "IV"],
    ],
    text: "vi, then iii: the chord on mi. It's minor too.",
  },
  5: {
    phrases: [
      ["I", "IV", "V", "I"],
      ["I", "IV", "vii", "I"],
    ],
    text: "V, then vii°: the chord on ti. It's diminished, and leads home as V does.",
  },
};

/** Where you are in the course. */
export interface ProgressionStepProgress {
  step: number;
  drill: number;
  points: number;
  /** Right answers on each of the step's new chords in this drill. */
  newest: Partial<Record<Numeral, number>>;
}

export function goToProgressionStep(
  step: number,
  drill = 0,
): ProgressionStepProgress {
  const at = clampStep(step);
  return {
    step: at,
    drill: at >= FINAL_PROGRESSION_STEP ? 0 : clampDrill(at, drill),
    points: 0,
    newest: {},
  };
}

export const COURSE_START = goToProgressionStep(1);

export function progressionDrillRules(
  progress: ProgressionStepProgress,
): ProgressionDrill {
  if (progress.step >= FINAL_PROGRESSION_STEP) return LAST_STEP_DRILL;
  // Only the last step has a drill past PROGRESSION_DRILLS.
  return (
    PROGRESSION_DRILLS[clampDrill(progress.step, progress.drill)] ??
    LAST_STEP_DRILL
  );
}

/** Places on the course, one per drill, from 1; the last is complete. */
export function finalProgressionPlace(): number {
  let places = 0;
  for (let step = 1; step <= LAST_PROGRESSION_STEP; step++) {
    places += drillsAt(step);
  }
  return places + 1;
}

export function progressionPlaceOf(progress: ProgressionStepProgress): number {
  if (progress.step >= FINAL_PROGRESSION_STEP) return finalProgressionPlace();
  const step = clampStep(progress.step);
  let place = 0;
  for (let s = 1; s < step; s++) place += drillsAt(s);
  return place + clampDrill(step, progress.drill) + 1;
}

export function atProgressionPlace(place: number): ProgressionStepProgress {
  const final = finalProgressionPlace();
  let left = Math.min(Math.max(1, Math.round(place)), final);
  if (left === final) return goToProgressionStep(FINAL_PROGRESSION_STEP);
  for (let step = 1; step <= LAST_PROGRESSION_STEP; step++) {
    if (left <= drillsAt(step)) return goToProgressionStep(step, left - 1);
    left -= drillsAt(step);
  }
  return goToProgressionStep(FINAL_PROGRESSION_STEP);
}

/** Right answers each new chord still needs; empty when none. */
export function newestStillNeeded(
  progress: ProgressionStepProgress,
): { numeral: Numeral; needed: number }[] {
  if (progress.step >= FINAL_PROGRESSION_STEP) return [];
  return newestAt(progress.step).map((numeral) => ({
    numeral,
    needed: Math.max(0, NEWEST_ANSWERS - (progress.newest[numeral] ?? 0)),
  }));
}

export function readyToMoveOn(progress: ProgressionStepProgress): boolean {
  return (
    progress.step < FINAL_PROGRESSION_STEP &&
    progress.points >= TO_MOVE_ON &&
    newestStillNeeded(progress).every(({ needed }) => needed === 0)
  );
}

/** How far the drill is towards moving on, 0 to 1, for the progress bar. */
export function towardsMoveOn(progress: ProgressionStepProgress): number {
  if (progress.step >= FINAL_PROGRESSION_STEP) return 1;
  const newest = newestStillNeeded(progress).reduce(
    (sum, { needed }) => sum + needed,
    0,
  );
  // Each right answer is a point, so both count in right answers.
  const left = Math.max(TO_MOVE_ON - progress.points, newest);
  return 1 - Math.min(Math.max(0, left), TO_MOVE_ON) / TO_MOVE_ON;
}

/** One chord's answer: what it was, and what was chosen. */
export interface ChordAnswer {
  asked: Numeral;
  chosen: Numeral;
}

/**
 * Adds a question's answers, one per chord after the given I. Each right
 * one is a point and each wrong one takes 3 off; a new chord's right
 * answers count towards its 5, and choosing it when it was another takes
 * one off (#164's review), so calling every minor chord ii doesn't pass.
 * Passing the drill moves to the next; after the step's last, to the next
 * step, with `added` the step whose chord it brings in.
 */
export function recordProgressionAnswers(
  progress: ProgressionStepProgress,
  answers: readonly ChordAnswer[],
): {
  progress: ProgressionStepProgress;
  added: number | null;
  drillReached: number | null;
  completed: boolean;
} {
  const step = clampStep(progress.step);
  const drill =
    step >= FINAL_PROGRESSION_STEP ? 0 : clampDrill(step, progress.drill);
  const fresh = newestAt(step);
  let points = progress.points;
  const newest = { ...progress.newest };
  for (const { asked, chosen } of answers) {
    const correct = asked === chosen;
    points = Math.min(
      Math.max(0, points + (correct ? RIGHT_POINTS : -WRONG_POINTS)),
      TO_MOVE_ON,
    );
    if (correct && fresh.includes(asked)) {
      newest[asked] = Math.min((newest[asked] ?? 0) + 1, NEWEST_ANSWERS);
    } else if (!correct && fresh.includes(chosen)) {
      newest[chosen] = Math.max((newest[chosen] ?? 0) - 1, 0);
    }
  }
  const updated: ProgressionStepProgress = { step, drill, points, newest };
  const none = { added: null, drillReached: null, completed: false };
  if (!readyToMoveOn(updated)) return { progress: updated, ...none };
  if (drill < drillsAt(step) - 1) {
    return {
      progress: goToProgressionStep(step, drill + 1),
      ...none,
      drillReached: drill + 1,
    };
  }
  const next = goToProgressionStep(step + 1);
  const completed = next.step >= FINAL_PROGRESSION_STEP;
  return {
    progress: next,
    added: completed ? null : next.step,
    drillReached: null,
    completed,
  };
}
