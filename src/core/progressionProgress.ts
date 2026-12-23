import { NEWEST_ANSWERS, RIGHT_POINTS } from "./progress";
import {
  LEVEL_NUMERALS,
  MODES,
  type Length,
  type Numeral,
  type ProgressionLevel,
} from "./progressions";
import type { Speed } from "./progressionSchedule";
import type { Rotation } from "./quiz";

/**
 * Each step goes from short progressions in one key to longer ones in a
 * new key every question. Each question has several answers, so the
 * target is higher and the penalty smaller than in the other courses.
 */

/** The levels in course order. */
export const PROGRESSION_LEVELS: readonly ProgressionLevel[] = [
  ...MODES,
  "borrowed",
];

/**
 * What each step adds. Major (#164): I, IV and V first, one of each
 * function (tonic, predominant, dominant); then ii, which does IV's job,
 * vi, iii, and vii°, which does V's; iii and vii° are the least common.
 * Minor (#167), in an order chosen for this course: i, ♭VI and ♭VII, the
 * core minor pop/rock sound; then ♭III, completing the i–♭VI–♭III–♭VII
 * loop; iv; v, the modal dominant; and V, the major dominant, one note
 * from v.
 */
export const STEP_CHORDS: Record<
  ProgressionLevel,
  readonly (readonly Numeral[])[]
> = {
  major: [["I", "IV", "V"], ["ii"], ["vi"], ["iii"], ["vii"]],
  minor: [["i", "VI", "VII"], ["III"], ["iv"], ["v"], ["V"]],
  borrowed: [["I", "IV", "V", "VII"], ["iv"], ["vi", "VI"]],
};

/** The steps with something new; the one after is "complete". */
export function lastProgressionStep(level: ProgressionLevel): number {
  return STEP_CHORDS[level].length;
}

export function finalProgressionStep(level: ProgressionLevel): number {
  return lastProgressionStep(level) + 1;
}

/**
 * Points to move on: the other courses' 12, doubled, since one question
 * has 2 to 4 answers here (#164's review).
 */
export const TO_MOVE_ON = 24;

/**
 * Points a wrong chord takes off (#170): 2, where the other courses take 3
 * (WRONG_POINTS, progress.ts). Points then rise once more than 2 chords in
 * 3 are right, at every question length, rather than 3 in 4; at 4 in 5
 * right a drill takes about half as many questions. It is only this
 * course's because only here does a question have several answers.
 */
export const PROGRESSION_WRONG_POINTS = 2;

/** A drill's rules. */
export interface ProgressionDrill {
  length: Length;
  keyRotation: Rotation;
  /** How fast the chords come (#170). */
  speed: Speed;
}

/**
 * Each step's drills (#164's review): 3 chords with the key kept for 5
 * questions, then a new key every question, at 3 chords and at 4, so a
 * remembered pitch can't stand in for hearing the key. The last step adds
 * 5 chords. Each step starts slow and speeds up through its drills (#170),
 * as the length grows.
 */
export const PROGRESSION_DRILLS: readonly ProgressionDrill[] = [
  { length: 3, keyRotation: 5, speed: "slow" },
  { length: 3, keyRotation: 1, speed: "medium" },
  { length: 4, keyRotation: 1, speed: "fast" },
];

const LAST_STEP_DRILL: ProgressionDrill = {
  length: 5,
  keyRotation: 1,
  speed: "fast",
};

function clampStep(level: ProgressionLevel, step: number): number {
  return Math.min(Math.max(1, Math.round(step)), finalProgressionStep(level));
}

/** How many drills a step has. */
export function drillsAt(level: ProgressionLevel, step: number): number {
  return clampStep(level, step) === lastProgressionStep(level)
    ? PROGRESSION_DRILLS.length + 1
    : PROGRESSION_DRILLS.length;
}

function clampDrill(
  level: ProgressionLevel,
  step: number,
  drill: number,
): number {
  return Math.min(Math.max(0, Math.round(drill)), drillsAt(level, step) - 1);
}

/** The chords a step asks, in the answers' order. */
export function chordsAt(level: ProgressionLevel, step: number): Numeral[] {
  const upTo = Math.min(clampStep(level, step), lastProgressionStep(level));
  const asked = STEP_CHORDS[level].slice(0, upTo).flat();
  return LEVEL_NUMERALS[level].filter((n) => asked.includes(n));
}

/** Recognition targets can include a familiar chord alongside a new one. */
const BORROWED_TARGETS: readonly Numeral[][] = [
  ["VII"],
  ["IV", "iv"],
  ["vi", "VI"],
];

export function newestAt(level: ProgressionLevel, step: number): Numeral[] {
  const at = clampStep(level, step);
  if (level === "borrowed") return [...(BORROWED_TARGETS[at - 1] ?? [])];
  const added = [...(STEP_CHORDS[level][at - 1] ?? [])];
  return level === "minor" && added.includes("V") ? ["v", "V"] : added;
}

/**
 * Each step's introduction (#164's review): the new chord next to the one
 * it's easiest to mistake it for, in a short phrase, then the same phrase
 * with the new chord. Major and Minor start by playing their three chords.
 */
export const INTRODUCTIONS: Record<
  ProgressionLevel,
  readonly { phrases: readonly (readonly Numeral[])[]; text: string }[]
> = {
  major: [
    {
      phrases: [["I", "IV", "V", "I"]],
      text: "I, IV and V: the chords on do, fa and so. Listen to the bass.",
    },
    {
      phrases: [
        ["I", "IV", "V"],
        ["I", "ii", "V"],
      ],
      text: "IV, then ii: the chord on re. It's minor, and leads to V as IV does.",
    },
    {
      phrases: [
        ["I", "ii", "V"],
        ["I", "vi", "V"],
      ],
      text: "ii, then vi: the chord on la. Both are minor, so listen to the bass.",
    },
    {
      phrases: [
        ["I", "vi", "IV"],
        ["I", "iii", "IV"],
      ],
      text: "vi, then iii: the chord on mi. It's minor too.",
    },
    {
      phrases: [
        ["I", "IV", "V", "I"],
        ["I", "IV", "vii", "I"],
      ],
      text: "V, then vii°: the chord on ti. It's diminished, and leads home as V does.",
    },
  ],
  minor: [
    {
      phrases: [["i", "VI", "VII", "i"]],
      text: "i, ♭VI and ♭VII: the minor home chord and the two major chords below it, the sound of much minor-key pop and rock.",
    },
    {
      phrases: [
        ["i", "VI", "VII", "i"],
        ["i", "III", "VII", "i"],
      ],
      text: "♭VI, then ♭III: the major chord a minor 3rd above home.",
    },
    {
      phrases: [
        ["i", "VI", "VII", "i"],
        ["i", "iv", "VII", "i"],
      ],
      text: "♭VI, then iv: the minor chord on the 4th.",
    },
    {
      phrases: [
        ["i", "iv", "VII"],
        ["i", "iv", "v"],
      ],
      text: "♭VII, then v: the minor chord on the 5th.",
    },
    {
      phrases: [
        ["i", "iv", "v", "i"],
        ["i", "iv", "V", "i"],
      ],
      text: "v, then V: the same chord made major. Only its middle note differs, and it pulls home.",
    },
  ],
  borrowed: [
    {
      phrases: [
        ["I", "V", "IV", "I"],
        ["I", "VII", "IV", "I"],
      ],
      text: "V, then ♭VII. Listen for the bass a whole step below home.",
    },
    {
      phrases: [
        ["I", "IV", "I"],
        ["I", "iv", "I"],
      ],
      text: "IV, then iv. The bass stays the same and the third drops a semitone.",
    },
    {
      phrases: [
        ["I", "vi", "I"],
        ["I", "VI", "I"],
      ],
      text: "vi returns. New: ♭VI. The bass drops a semitone and the chord turns major.",
    },
  ],
};

/** A step's introduction, or undefined past the last step. */
export function introductionAt(
  level: ProgressionLevel,
  step: number,
): { phrases: readonly (readonly Numeral[])[]; text: string } | undefined {
  return INTRODUCTIONS[level][step - 1];
}

/** Where you are in a level. */
export interface ProgressionStepProgress {
  step: number;
  drill: number;
  points: number;
  /** Net recognitions for each target in this drill. */
  newest: Partial<Record<Numeral, number>>;
}

export type ProgressionProgress = Partial<
  Record<ProgressionLevel, ProgressionStepProgress>
>;

export function goToProgressionStep(
  level: ProgressionLevel,
  step: number,
  drill = 0,
): ProgressionStepProgress {
  const at = clampStep(level, step);
  return {
    step: at,
    drill: at >= finalProgressionStep(level) ? 0 : clampDrill(level, at, drill),
    points: 0,
    newest: {},
  };
}

export function levelProgress(
  progress: ProgressionProgress,
  level: ProgressionLevel,
): ProgressionStepProgress {
  return progress[level] ?? goToProgressionStep(level, 1);
}

export function withLevelProgress(
  progress: ProgressionProgress,
  level: ProgressionLevel,
  value: ProgressionStepProgress,
): ProgressionProgress {
  return { ...progress, [level]: value };
}

export function nextProgressionLevel(
  level: ProgressionLevel,
): ProgressionLevel | null {
  return PROGRESSION_LEVELS[PROGRESSION_LEVELS.indexOf(level) + 1] ?? null;
}

export function previousProgressionLevel(
  level: ProgressionLevel,
): ProgressionLevel | null {
  return PROGRESSION_LEVELS[PROGRESSION_LEVELS.indexOf(level) - 1] ?? null;
}

export function progressionDrillRules(
  level: ProgressionLevel,
  progress: ProgressionStepProgress,
): ProgressionDrill {
  if (progress.step >= finalProgressionStep(level)) return LAST_STEP_DRILL;
  // Only the last step has a drill past PROGRESSION_DRILLS.
  return (
    PROGRESSION_DRILLS[clampDrill(level, progress.step, progress.drill)] ??
    LAST_STEP_DRILL
  );
}

/** Places in a level, one per drill, from 1; the last is complete. */
export function finalProgressionPlace(level: ProgressionLevel): number {
  let places = 0;
  for (let step = 1; step <= lastProgressionStep(level); step++) {
    places += drillsAt(level, step);
  }
  return places + 1;
}

export function progressionPlaceOf(
  level: ProgressionLevel,
  progress: ProgressionStepProgress,
): number {
  if (progress.step >= finalProgressionStep(level)) {
    return finalProgressionPlace(level);
  }
  const step = clampStep(level, progress.step);
  let place = 0;
  for (let s = 1; s < step; s++) place += drillsAt(level, s);
  return place + clampDrill(level, step, progress.drill) + 1;
}

export function atProgressionPlace(
  level: ProgressionLevel,
  place: number,
): ProgressionStepProgress {
  const final = finalProgressionPlace(level);
  let left = Math.min(Math.max(1, Math.round(place)), final);
  if (left === final) {
    return goToProgressionStep(level, finalProgressionStep(level));
  }
  for (let step = 1; step <= lastProgressionStep(level); step++) {
    if (left <= drillsAt(level, step)) {
      return goToProgressionStep(level, step, left - 1);
    }
    left -= drillsAt(level, step);
  }
  return goToProgressionStep(level, finalProgressionStep(level));
}

/** Right answers each target still needs; empty when none. */
export function newestStillNeeded(
  level: ProgressionLevel,
  progress: ProgressionStepProgress,
): { numeral: Numeral; needed: number }[] {
  if (progress.step >= finalProgressionStep(level)) return [];
  return newestAt(level, progress.step).map((numeral) => ({
    numeral,
    needed: Math.max(0, NEWEST_ANSWERS - (progress.newest[numeral] ?? 0)),
  }));
}

export function readyToMoveOn(
  level: ProgressionLevel,
  progress: ProgressionStepProgress,
): boolean {
  return (
    progress.step < finalProgressionStep(level) &&
    progress.points >= TO_MOVE_ON &&
    newestStillNeeded(level, progress).every(({ needed }) => needed === 0)
  );
}

/** How far the drill is towards moving on, 0 to 1, for the progress bar. */
export function towardsMoveOn(
  level: ProgressionLevel,
  progress: ProgressionStepProgress,
): number {
  if (progress.step >= finalProgressionStep(level)) return 1;
  const newest = newestStillNeeded(level, progress).reduce(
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
 * Adds a question's answers, one per chord after the given home chord.
 * Each right one is a point and each wrong one takes 2 off; a new chord's
 * right answers count towards its 5, and choosing it when it was another
 * takes one off (#164's review), so calling every minor chord ii doesn't
 * pass. Passing the drill moves to the next; after the step's last, to
 * the next step, with `added` the step whose chord it brings in.
 */
export function recordProgressionAnswers(
  level: ProgressionLevel,
  progress: ProgressionStepProgress,
  answers: readonly ChordAnswer[],
): {
  progress: ProgressionStepProgress;
  added: number | null;
  drillReached: number | null;
  completed: boolean;
} {
  const step = clampStep(level, progress.step);
  const final = finalProgressionStep(level);
  const drill = step >= final ? 0 : clampDrill(level, step, progress.drill);
  const fresh = newestAt(level, step);
  let points = progress.points;
  const newest = { ...progress.newest };
  for (const { asked, chosen } of answers) {
    const correct = asked === chosen;
    points = Math.min(
      Math.max(
        0,
        points + (correct ? RIGHT_POINTS : -PROGRESSION_WRONG_POINTS),
      ),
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
  if (!readyToMoveOn(level, updated)) return { progress: updated, ...none };
  if (drill < drillsAt(level, step) - 1) {
    return {
      progress: goToProgressionStep(level, step, drill + 1),
      ...none,
      drillReached: drill + 1,
    };
  }
  const next = goToProgressionStep(level, step + 1);
  const completed = next.step >= final;
  return {
    progress: next,
    added: completed ? null : next.step,
    drillReached: null,
    completed,
  };
}
