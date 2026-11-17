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

/**
 * Progress is kept apart for each way of practising: ascending,
 * descending, both mixed, and harmonic. Hearing intervals go up doesn't
 * mean hearing them go down.
 */
export type Track = DirectionMode | "harmonic";

export const TRACKS: readonly Track[] = [
  "ascending",
  "descending",
  "both",
  "harmonic",
];

/** The track that practising this way counts towards. */
export function trackOf(sound: Sound, mode: DirectionMode): Track {
  return sound === "harmonic" ? "harmonic" : mode;
}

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
   * Which of the step's octave drills (`DRILLS`) it's at, from 0 (#137).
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
export interface DrillRotation {
  root: 1 | 5;
  octave: "manual" | 1;
  register: Octave | null;
}

/**
 * Every interval step is drilled in each octave before the next interval
 * comes in (#137): the middle one, with the root changing every 5
 * questions (#125), too often to learn the notes and answer by how high
 * the second one is, but a few in a row to settle into each interval's
 * sound; then the low and high ones, with the root changing every
 * question; then the root and octave both changing every question. An
 * interval sounds different in each register, so each is drilled on its
 * own before they're mixed, as the directions are. Each drill is passed
 * like a step used to be.
 */
export const DRILLS: readonly DrillRotation[] = [
  { root: 5, octave: "manual", register: 3 },
  { root: 1, octave: "manual", register: 2 },
  { root: 1, octave: "manual", register: 4 },
  { root: 1, octave: 1, register: null },
];

/**
 * The last step of a group's ladder: complete, after the top interval
 * step's last drill.
 */
export function finalStep(scale: Scale): number {
  return lastStep(scale) + 1;
}

/** The drill a step's progress is at: 0 if it's missing, or complete. */
export function drillOf(progress: StepProgress, scale: Scale): number {
  if (progress.step >= finalStep(scale)) return 0;
  return clampDrill(progress.drill ?? 0);
}

/**
 * How often the root and octave change, and in which octave: as the drill
 * says. Complete keeps the last drill's, everything changing.
 */
export function rotationAt(
  scale: Scale,
  progress: StepProgress,
): DrillRotation {
  const last = DRILLS[DRILLS.length - 1] as DrillRotation;
  if (progress.step >= finalStep(scale)) return last;
  return DRILLS[drillOf(progress, scale)] ?? last;
}

/**
 * The places on a group's ladder, counted from 1: each step's drills in
 * turn, then complete. ‹ and › move one place at a time.
 */
export function finalPlace(scale: Scale): number {
  return lastStep(scale) * DRILLS.length + 1;
}

/** Where a step's progress is on the ladder, from 1 to `finalPlace`. */
export function placeOf(progress: StepProgress, scale: Scale): number {
  if (progress.step >= finalStep(scale)) return finalPlace(scale);
  const step = Math.max(1, Math.round(progress.step));
  return (step - 1) * DRILLS.length + drillOf(progress, scale) + 1;
}

/** The step and drill at a place on the ladder, kept within it. */
export function atPlace(
  scale: Scale,
  place: number,
): { step: number; drill: number } {
  const at = Math.min(Math.max(1, Math.round(place)), finalPlace(scale));
  if (at === finalPlace(scale)) return { step: finalStep(scale), drill: 0 };
  return {
    step: Math.floor((at - 1) / DRILLS.length) + 1,
    drill: (at - 1) % DRILLS.length,
  };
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

function clampDrill(drill: number): number {
  return Math.min(Math.max(0, Math.round(drill)), DRILLS.length - 1);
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

/**
 * Adds an answer to the points. If that earns the next drill,
 * the result is that drill of the same step with no answers yet; after the
 * step's last drill, the next step's first, and `added` names the interval
 * it brings in, if it brings one (complete doesn't).
 */
export function recordAnswer(
  progress: StepProgress,
  scale: Scale,
  answer: RecentAnswer,
): { progress: StepProgress; added: IntervalName | null } {
  const step = clampStep(scale, progress.step);
  const drill = drillOf({ ...progress, step }, scale);
  const updated: StepProgress = {
    step,
    drill,
    points: scored(progress.points, answer.correct),
    newest:
      progress.newest +
      (answer.correct && answer.interval === stepNewest(progress, scale)
        ? 1
        : 0),
    // A focus lasts through its step's drills.
    ...(progress.focus !== undefined && { focus: progress.focus }),
  };
  if (!readyToMoveUp(updated, scale)) {
    return { progress: updated, added: null };
  }
  if (drill < DRILLS.length - 1) {
    return {
      progress: {
        ...goToStep(scale, step, drill + 1),
        ...(progress.focus !== undefined && { focus: progress.focus }),
      },
      added: null,
    };
  }
  return {
    progress: goToStep(scale, step + 1),
    added: newestInterval(scale, step + 1),
  };
}

/**
 * Goes to a step's drill, the first by default, from no answers, within
 * the ladder.
 */
export function goToStep(scale: Scale, step: number, drill = 0): StepProgress {
  const at = clampStep(scale, step);
  return {
    step: at,
    drill: at >= finalStep(scale) ? 0 : clampDrill(drill),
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

/**
 * Melodically, each group is practised going up, then down, then both
 * mixed, before the next group (#137): hearing intervals go down, and
 * telling up from down, are skills of their own.
 */
export const COURSE_DIRECTIONS: readonly DirectionMode[] = [
  "ascending",
  "descending",
  "both",
];

/** One level of the course: a group, practised one way. */
export interface Level {
  scale: Scale;
  track: Track;
}

/**
 * The course's levels, in order, for practising melodically (any direction)
 * or harmonically. Harmonic has no direction, so its levels are the groups.
 */
export function courseFor(track: Track): Level[] {
  if (track === "harmonic") {
    return COURSE_GROUPS.map((scale) => ({ scale, track }));
  }
  return COURSE_GROUPS.flatMap((scale) =>
    COURSE_DIRECTIONS.map((direction) => ({ scale, track: direction })),
  );
}

/** Where a group and way is in its course, from 0, or -1 if it isn't. */
function levelIndex(scale: Scale, track: Track): number {
  return courseFor(track).findIndex(
    (level) => level.scale === scale && level.track === track,
  );
}

/**
 * The melodic level a group and way is, as "level 2 of 9", or null: off
 * the course, or harmonic, where the groups need no numbers.
 */
export function levelOf(
  scale: Scale,
  track: Track,
): { number: number; of: number } | null {
  if (track === "harmonic") return null;
  const at = levelIndex(scale, track);
  return at >= 0 ? { number: at + 1, of: courseFor(track).length } : null;
}

/** The level after this one in the course, or null after the last or off it. */
export function nextLevel(scale: Scale, track: Track): Level | null {
  const at = levelIndex(scale, track);
  return at >= 0 ? (courseFor(track)[at + 1] ?? null) : null;
}

/** The level before this one in the course, or null at the first or off it. */
export function previousLevel(scale: Scale, track: Track): Level | null {
  const at = levelIndex(scale, track);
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
 * when nothing is new, and left out when more than one is, as on a
 * direction's step 1.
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
