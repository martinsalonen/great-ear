import {
  SCALES,
  SCALE_INTERVALS,
  type DirectionMode,
  type IntervalName,
  type Octave,
  type Scale,
  type Sound,
} from "./intervals";

/**
 * Progressive practice: a group's intervals, added a few at a time as you
 * learn them. Each group has its own ladder, from this one order: intervals
 * that sound very different come first, close or rarer ones later. See
 * `ladder` for how a group without some of them follows it.
 */
export const LADDER_ORDER: readonly IntervalName[] = [
  "5P",
  "8P",
  "3M",
  "4P",
  "2M",
  "6M",
  "3m",
  "7m",
  "7M",
  "6m",
  "2m",
  "4A",
];

/**
 * Moving up a drill takes points (#137): RIGHT_POINTS for a right answer,
 * minus WRONG_POINTS for a wrong one, never below 0, until there are
 * TO_MOVE_UP. Only getting more than 3 in 4 right makes headway, so it lets
 * through someone who knows the step (9 in 10 right moves up in about 16
 * answers, 4 in 5 in about 29) but hardly guessing (6 in 10 takes about
 * 390). Unlike the last 12 answers it replaced, every answer visibly
 * counts. A mistake took 4 at first, which made a step with a hard new
 * interval drag on.
 */
export const TO_MOVE_UP = 12;
export const RIGHT_POINTS = 1;
export const WRONG_POINTS = 3;
/**
 * How many right answers the newest interval needs of its own to move up,
 * counted from the start of the drill. Questions are picked at random, so
 * on a big step the newest comes up only a few times in 12 answers.
 */
export const NEWEST_ANSWERS = 5;
/**
 * The share of the weight a step's newest interval gets: at least double
 * the weight of the others, and on a big step more, so the newest of 12 is
 * asked about as often as the newest of 5. Its share of the questions is a
 * little lower on a big step, because the interval just asked doesn't come
 * straight back: about 0.32 with 7 intervals and 0.31 with 12, against a
 * third or more with 5 or fewer (#193).
 */
export const NEWEST_SHARE = 1 / 3;

/** The three old direction tracks are kept for version 1 saves. */
export type Track = Sound | DirectionMode;

/** One answer, as progress remembers it. */
export interface RecentAnswer {
  interval: IntervalName;
  correct: boolean;
}

/** Where you are on one group's ladder, practising one way. */
export interface StepProgress {
  /**
   * From 1, which asks the ladder's first two intervals, to lastStep, which
   * asks them all; one more once the group is complete.
   */
  step: number;
  /**
   * Which of the step's drills (`drillsFor`) it's at, from 0 (#137).
   * Missing is 0; complete is always 0.
   */
  drill?: number;
  /** Points towards moving up since this drill began, 0 to TO_MOVE_UP. */
  points: number;
  /**
   * Right answers on the step's newest interval since this drill began. A
   * wrong one doesn't count (#137): it's a mistake on the very interval
   * being learned.
   */
  newest: number;
  /**
   * The interval that's new at this step, when it isn't the step's last
   * one: set when the course moves you into a group partway up its ladder
   * (#120), as Minor's step 4 (P5, P8, m3, P4, M2) is new for its minor
   * 3rd, not its major 2nd. Null when nothing at the step is new. Left out
   * on an ordinary step. It lasts through the step's drills.
   */
  focus?: IntervalName | null;
  /** A migrated learner may have passed the descending drill first. */
  skipDescending?: boolean;
}

/** Every group's progress, each way. Anything missing is at step 1. */
export type Progress = Partial<
  Record<Scale, Partial<Record<Track, StepProgress>>>
>;

const START: StepProgress = { step: 1, drill: 0, points: 0, newest: 0 };

/**
 * The group's intervals in the order the ladder adds them: LADDER_ORDER,
 * where an interval the group doesn't have is replaced by the group's
 * other one with the same number. So Minor, with no major 3rd, gets its
 * minor 3rd third, as Major gets its major 3rd: a group's 3rd gives it its
 * colour, so it comes early.
 */
export function ladder(scale: Scale): IntervalName[] {
  const names = SCALE_INTERVALS[scale].map(({ name }) => name);
  const order: IntervalName[] = [];
  for (const entry of LADDER_ORDER) {
    const pick = names.includes(entry)
      ? entry
      : names.find(
          (name) => number(name) === number(entry) && !order.includes(name),
        );
    if (pick && !order.includes(pick)) order.push(pick);
  }
  return order;
}

/** An interval's number: 3 for both thirds. */
function number(name: IntervalName): number {
  return Number.parseInt(name, 10);
}

/** The top interval step, which asks the whole group. */
export function lastStep(scale: Scale): number {
  return ladder(scale).length - 1;
}

/**
 * How often the root and the octave change by themselves in a drill, and
 * the octave it's practised in: a fixed one, or null where the octave
 * changes by itself.
 */
export interface Drill {
  root: 1 | 5;
  octave: "manual" | 1;
  register: Octave | null;
  /** Only melodic drills set a direction. */
  mode?: DirectionMode;
}

/** Harmonic practice and the original course use one drill per register. */
const middle = { root: 5, octave: "manual", register: 3 } as const;
const low = { root: 1, octave: "manual", register: 2 } as const;
const high = { root: 1, octave: "manual", register: 4 } as const;
const all = { root: 1, octave: 1, register: null } as const;

export const DRILLS: readonly Drill[] = [middle, low, high, all];

// Introduce both directions before changing register. The opening pair
// keeps its four rounds so the third interval comes just as soon (#5).
const directions: readonly Drill[] = [
  { ...middle, mode: "ascending" },
  { ...middle, mode: "descending" },
  { ...middle, mode: "both" },
];
const varied = { ...all, mode: "both" } as const;
const opening = [...directions, varied];
const melodic: readonly Drill[] = [
  ...directions,
  { ...low, mode: "both" },
  { ...high, mode: "both" },
  varied,
];

export function drillsFor(sound: Sound, step: number): readonly Drill[] {
  if (sound === "harmonic") return DRILLS;
  return step === 1 ? opening : melodic;
}

/**
 * The last step of a group's ladder: complete, after the top interval
 * step's last drill.
 */
export function finalStep(scale: Scale): number {
  return lastStep(scale) + 1;
}

/** The drill a step's progress is at: 0 if it's missing, or complete. */
export function drillOf(
  progress: StepProgress,
  scale: Scale,
  sound: Sound,
): number {
  if (progress.step >= finalStep(scale)) return 0;
  const last = drillsFor(sound, progress.step).length - 1;
  return Math.min(Math.max(0, Math.round(progress.drill ?? 0)), last);
}

/** A completed group keeps the last round, with all registers mixed. */
export function rotationAt(
  scale: Scale,
  progress: StepProgress,
  sound: Sound,
): Drill {
  const drills = drillsFor(sound, progress.step);
  return progress.step >= finalStep(scale)
    ? drills[drills.length - 1]!
    : drills[drillOf(progress, scale, sound)]!;
}

/** Places count from one, with a final place for the completed group. */
export function finalPlace(scale: Scale, sound: Sound): number {
  return placeOf({ ...START, step: finalStep(scale) }, scale, sound);
}

export function placeOf(
  progress: StepProgress,
  scale: Scale,
  sound: Sound,
): number {
  const step = clampStep(scale, progress.step);
  let place = 1;
  for (let i = 1; i < step; i++) place += drillsFor(sound, i).length;
  return place + drillOf({ ...progress, step }, scale, sound);
}

/** The inverse of placeOf, including the shorter opening step. */
export function atPlace(
  scale: Scale,
  place: number,
  sound: Sound,
): { step: number; drill: number } {
  let left = Math.max(0, Math.round(place) - 1);
  const end = finalStep(scale);
  for (let step = 1; step < end; step++) {
    const count = drillsFor(sound, step).length;
    if (left < count) return { step, drill: left };
    left -= count;
  }
  return { step: end, drill: 0 };
}

/**
 * The intervals a step asks: the ladder's first two, plus one per step; the
 * whole group once it's complete.
 */
export function stepIntervals(scale: Scale, step: number): IntervalName[] {
  const upTo = Math.min(Math.max(1, Math.round(step)), lastStep(scale));
  return ladder(scale).slice(0, upTo + 1);
}

/** The interval a step adds, or null once the group is complete. */
export function newestInterval(
  scale: Scale,
  step: number,
): IntervalName | null {
  if (Math.max(1, Math.round(step)) > lastStep(scale)) return null;
  const asked = stepIntervals(scale, step);
  return asked[asked.length - 1] ?? null;
}

/**
 * The interval that's new at this point on the ladder: the step's own
 * `focus` if it has one, otherwise the step's last interval. It gets extra
 * practice, and its answers count towards moving up.
 */
export function stepNewest(
  progress: StepProgress,
  scale: Scale,
): IntervalName | null {
  return progress.focus !== undefined
    ? progress.focus
    : newestInterval(scale, progress.step);
}

function clampStep(scale: Scale, step: number): number {
  return Math.min(Math.max(1, Math.round(step)), finalStep(scale));
}

/** Where you are in a group, practising one way. */
export function progressFor(
  progress: Progress,
  scale: Scale,
  track: Track,
): StepProgress {
  return progress[scale]?.[track] ?? START;
}

/** The progress with one group and way replaced. */
export function withProgress(
  progress: Progress,
  scale: Scale,
  track: Track,
  value: StepProgress,
): Progress {
  return { ...progress, [scale]: { ...progress[scale], [track]: value } };
}

/** The points after one more answer, kept from 0 to TO_MOVE_UP. */
export function scored(points: number, correct: boolean): number {
  const next = points + (correct ? RIGHT_POINTS : -WRONG_POINTS);
  return Math.min(Math.max(0, next), TO_MOVE_UP);
}

/**
 * Whether the answers earn the next drill or step: TO_MOVE_UP points, and
 * NEWEST_ANSWERS right on the step's newest interval since the drill
 * began, so a run on the ones you already know isn't enough. Never past
 * complete.
 */
export function readyToMoveUp(progress: StepProgress, scale: Scale): boolean {
  const newest = stepNewest(progress, scale);
  return (
    progress.step < finalStep(scale) &&
    progress.points >= TO_MOVE_UP &&
    (newest === null || progress.newest >= NEWEST_ANSWERS)
  );
}

/**
 * How many more right answers the points need to move up: each right one
 * counts it down by one, and a wrong one adds WRONG_POINTS back. 0 once
 * the group is complete.
 */
export function rightToMoveUp(progress: StepProgress, scale: Scale): number {
  if (progress.step >= finalStep(scale)) return 0;
  return Math.max(0, TO_MOVE_UP - progress.points);
}

/**
 * How many more answers the step's newest interval needs to move up: 0 when
 * nothing at the step is new, and once the group is complete.
 */
export function newestToMoveUp(progress: StepProgress, scale: Scale): number {
  if (progress.step >= finalStep(scale)) return 0;
  if (stepNewest(progress, scale) === null) return 0;
  return Math.max(0, NEWEST_ANSWERS - progress.newest);
}

/**
 * How far a drill is towards moving up, from 0 to 1, for the progress bar
 * (#137): the share of right answers it no longer needs, by whichever rule
 * needs more of them, the points or the newest interval's. So every answer
 * that counts moves it, and a mistake moves it back; once only the newest
 * interval's are missing, only those move it. 1 once the group is
 * complete.
 */
export function towardsMoveUp(progress: StepProgress, scale: Scale): number {
  if (progress.step >= finalStep(scale)) return 1;
  const left = Math.max(
    rightToMoveUp(progress, scale),
    newestToMoveUp(progress, scale),
  );
  return 1 - Math.min(left, TO_MOVE_UP) / TO_MOVE_UP;
}

/** A learner who previously passed descending first can go straight
 * from ascending to mixed practice on this step. */
export function nextDrill(
  progress: StepProgress,
  scale: Scale,
  sound: Sound,
): number {
  const drill = drillOf(progress, scale, sound);
  return sound === "melodic" && drill === 0 && progress.skipDescending
    ? 2
    : drill + 1;
}

/**
 * Adds an answer to the points. If that earns the next drill,
 * the result is that drill of the same step with no answers yet; after the
 * step's last drill, the next step's first unfinished drill. `added` names the interval
 * it brings in, if it brings one (complete doesn't).
 */
export function recordAnswer(
  progress: StepProgress,
  scale: Scale,
  answer: RecentAnswer,
  sound: Sound,
  groups: Progress = {},
): { progress: StepProgress; added: IntervalName | null } {
  const step = clampStep(scale, progress.step);
  const drill = drillOf({ ...progress, step }, scale, sound);
  const updated: StepProgress = {
    ...progress,
    step,
    drill,
    points: scored(progress.points, answer.correct),
    newest:
      progress.newest +
      (answer.correct && answer.interval === stepNewest(progress, scale)
        ? 1
        : 0),
  };
  if (!readyToMoveUp(updated, scale)) {
    return { progress: updated, added: null };
  }
  const next = nextDrill(updated, scale, sound);
  if (next < drillsFor(sound, step).length) {
    return {
      progress: {
        ...goToStep(scale, step, sound, next),
        ...(progress.focus !== undefined && { focus: progress.focus }),
      },
      added: null,
    };
  }
  const advanced = courseRound(groups, scale, sound, step + 1);
  return { progress: advanced, added: stepNewest(advanced, scale) };
}

/** Start at the first unfinished round unless the learner chose one
 * explicitly. Version 1 recorded the two directions separately, so one
 * can be several steps ahead. Revisiting ascending still gives credit
 * for a previously passed descending round. */
export function startStep(
  scale: Scale,
  step: number,
  sound: Sound,
  group: Progress[Scale],
  manualDrill?: number,
): StepProgress {
  const first = goToStep(scale, step, sound, manualDrill);
  if (
    sound !== "melodic" ||
    !group ||
    first.drill ||
    first.step >= finalStep(scale)
  )
    return first;
  const passedMiddle = (at?: StepProgress) =>
    at &&
    (at.step > first.step || (at.step === first.step && (at.drill ?? 0) > 0));
  const downDone = passedMiddle(group.descending);
  if (manualDrill === undefined && passedMiddle(group.ascending)) {
    return { ...first, drill: downDone ? 2 : 1 };
  }
  return downDone ? { ...first, skipDescending: true } : first;
}

/**
 * Goes to a step's drill, the first by default, from no answers, within
 * the ladder.
 */
export function goToStep(
  scale: Scale,
  step: number,
  sound: Sound,
  drill = 0,
): StepProgress {
  const at = clampStep(scale, step);
  return {
    step: at,
    drill: drillOf({ ...START, step: at, drill }, scale, sound),
    points: 0,
    newest: 0,
  };
}

/**
 * The groups progressive practice moves through, one after another (#120,
 * #137). Each adds a few intervals, ending with all 12. Other groups can
 * still be picked by hand.
 */
export const COURSE_GROUPS: readonly Scale[] = ["major", "minor", "chromatic"];

/** The direction of a melodic question comes from its drill, not its level. */
export interface Level {
  scale: Scale;
  track: Sound;
}

export function courseFor(track: Sound): Level[] {
  return COURSE_GROUPS.map((scale) => ({ scale, track }));
}

/**
 * The melodic level a group and way is, as "level 2 of 3", or null: off
 * the course, or harmonic, where the groups need no numbers.
 */
export function levelOf(
  scale: Scale,
  track: Sound,
): { number: number; of: number } | null {
  if (track === "harmonic") return null;
  const at = COURSE_GROUPS.indexOf(scale);
  return at >= 0 ? { number: at + 1, of: COURSE_GROUPS.length } : null;
}

/** The level after this one in the course, or null after the last or off it. */
export function nextLevel(scale: Scale, track: Sound): Level | null {
  const at = COURSE_GROUPS.indexOf(scale);
  return at >= 0 ? (courseFor(track)[at + 1] ?? null) : null;
}

/** The level before this one in the course, or null at the first or off it. */
export function previousLevel(scale: Scale, track: Sound): Level | null {
  const at = COURSE_GROUPS.indexOf(scale);
  return at > 0 ? (courseFor(track)[at - 1] ?? null) : null;
}

/**
 * The intervals mastered practising one way: those of every group whose
 * ladder is complete.
 */
export function masteredIntervals(
  progress: Progress,
  track: Track,
): IntervalName[] {
  const known = new Set<IntervalName>();
  for (const scale of SCALES) {
    if (progressFor(progress, scale, track).step >= finalStep(scale)) {
      for (const name of ladder(scale)) known.add(name);
    }
  }
  return LADDER_ORDER.filter((name) => known.has(name));
}

/**
 * The intervals known well enough to start a group high on its ladder,
 * practising one way: those mastered that way, and for both mixed, also
 * those mastered going up and going down (#137). Mixing them is new, but
 * the intervals aren't.
 */
export function knownIntervals(
  progress: Progress,
  track: Track,
): IntervalName[] {
  const known = new Set(masteredIntervals(progress, track));
  if (track === "both") {
    const down = masteredIntervals(progress, "descending");
    for (const name of masteredIntervals(progress, "ascending")) {
      if (down.includes(name)) known.add(name);
    }
  }
  return LADDER_ORDER.filter((name) => known.has(name));
}

/**
 * Where a group starts for someone who knows `known`: the longest start of
 * its ladder with at most one interval they don't, so there's never more
 * than one new interval at a time. Minor, after Major, starts at step 4
 * (P5, P8, m3, P4, M2), with only the minor 3rd new.
 */
export function startingStep(
  scale: Scale,
  known: readonly IntervalName[],
): number {
  let step = 1;
  let unknown = 0;
  for (const [i, name] of ladder(scale).entries()) {
    if (!known.includes(name)) unknown += 1;
    if (unknown > 1) break;
    step = Math.max(step, i);
  }
  return Math.min(step, lastStep(scale));
}

/**
 * The groups mastered practising one way, each as its ladder: complete
 * that way, or for both mixed, also complete going up and going down.
 * Each group's intervals were heard together; two groups' weren't (#137).
 */
export function masteredGroups(
  progress: Progress,
  track: Track,
): IntervalName[][] {
  const done = (scale: Scale, way: Track) =>
    progressFor(progress, scale, way).step >= finalStep(scale);
  return SCALES.filter(
    (scale) =>
      done(scale, track) ||
      (track === "both" &&
        done(scale, "ascending") &&
        done(scale, "descending")),
  ).map(ladder);
}

/**
 * Where the course starts a group, and the interval that's new there: as
 * far up its ladder as any one mastered group takes it (`startingStep`),
 * since only a group's own intervals were heard together (#137). After
 * Major and Minor, Chromatic starts at step 6 (Major's first six and the
 * minor 3rd) rather than at step 10, which mixed the major and minor 3rds,
 * 6ths and 7ths all at once. The new interval is the step's focus: null
 * when nothing is new, and left out when more than one is, as on the
 * opening step.
 */
export function startOf(
  scale: Scale,
  groups: readonly (readonly IntervalName[])[],
): { step: number; focus?: IntervalName | null } {
  let step = startingStep(scale, []);
  let from: readonly IntervalName[] = [];
  for (const group of groups) {
    const at = startingStep(scale, group);
    if (at > step) {
      step = at;
      from = group;
    }
  }
  const fresh = newIn(scale, from).filter((name) =>
    stepIntervals(scale, step).includes(name),
  );
  return fresh.length > 1 ? { step } : { step, focus: fresh[0] ?? null };
}

/** The group's intervals not in `known`: what moving to it adds. */
export function newIn(
  scale: Scale,
  known: readonly IntervalName[],
): IntervalName[] {
  return ladder(scale).filter((name) => !known.includes(name));
}

/** Entry is earned from other groups. When revisiting an earlier step,
 * completing this same group mustn't change the entry interval. */
export function courseEntry(
  progress: Progress,
  scale: Scale,
  track: Sound,
): StepProgress {
  const others = { ...progress };
  delete others[scale];
  const { step, ...focus } = startOf(scale, masteredGroups(others, track));
  return { ...startStep(scale, step, track, progress[scale]), ...focus };
}

/** Whether earned, browsed or previewed, a round at the course entry step
 * teaches the interval carried into that group. Manual jumps reset points. */
export function courseRound(
  progress: Progress,
  scale: Scale,
  sound: Sound,
  step: number,
  drill?: number,
): StepProgress {
  const round = startStep(scale, step, sound, progress[scale], drill);
  const saved = progressFor(progress, scale, sound);
  const source =
    saved.step === step ? saved : courseEntry(progress, scale, sound);
  if (source.step === step && source.focus !== undefined) {
    return { ...round, focus: source.focus };
  }
  return round;
}
