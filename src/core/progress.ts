import {
  SCALE_INTERVALS,
  type DirectionMode,
  type IntervalName,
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

/** How many recent answers count towards moving up. */
export const WINDOW = 20;
/** How many of them must be right to move up. */
export const TO_MOVE_UP = 18;
/**
 * How many answers the newest interval needs of its own to move up, counted
 * from the start of the step. Questions are picked at random, so on a big
 * step the newest comes up only a few times in any 20 answers.
 */
export const NEWEST_ANSWERS = 5;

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
  /** From 1, which asks the ladder's first two intervals. */
  step: number;
  /** The answers since this step began, oldest first, at most WINDOW. */
  recent: readonly RecentAnswer[];
  /** Answers on the step's newest interval since the step began. */
  newest: number;
}

/** Every group's progress, each way. Anything missing is at step 1. */
export type Progress = Partial<
  Record<Scale, Partial<Record<Track, StepProgress>>>
>;

const START: StepProgress = { step: 1, recent: [], newest: 0 };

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

/** The top step, which asks the whole group. */
export function lastStep(scale: Scale): number {
  return ladder(scale).length - 1;
}

/** The intervals a step asks: the ladder's first two, plus one per step. */
export function stepIntervals(scale: Scale, step: number): IntervalName[] {
  return ladder(scale).slice(0, clampStep(scale, step) + 1);
}

/** The interval a step adds: the last one it asks. */
export function newestInterval(scale: Scale, step: number): IntervalName {
  const asked = stepIntervals(scale, step);
  const newest = asked[asked.length - 1];
  if (!newest) throw new RangeError(`no intervals in ${scale}`);
  return newest;
}

function clampStep(scale: Scale, step: number): number {
  return Math.min(Math.max(1, Math.round(step)), lastStep(scale));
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

/** How many of the recent answers were right. */
export function recentRight(progress: StepProgress): number {
  return progress.recent.filter((answer) => answer.correct).length;
}

/**
 * Whether the answers earn the next step: TO_MOVE_UP of the last WINDOW
 * right, and NEWEST_ANSWERS on the step's newest interval since the step
 * began, so a run on the ones you already know isn't enough. Never past
 * the top.
 */
export function readyToMoveUp(progress: StepProgress, scale: Scale): boolean {
  return (
    progress.step < lastStep(scale) &&
    progress.recent.length >= WINDOW &&
    recentRight(progress) >= TO_MOVE_UP &&
    progress.newest >= NEWEST_ANSWERS
  );
}

/**
 * Adds an answer, keeping the last WINDOW. If that earns the next step, the
 * result is the next step with no answers yet, and `added` names the
 * interval it brings in.
 */
export function recordAnswer(
  progress: StepProgress,
  scale: Scale,
  answer: RecentAnswer,
): { progress: StepProgress; added: IntervalName | null } {
  const step = clampStep(scale, progress.step);
  const updated: StepProgress = {
    step,
    recent: [...progress.recent, answer].slice(-WINDOW),
    newest:
      progress.newest +
      (answer.interval === newestInterval(scale, step) ? 1 : 0),
  };
  if (!readyToMoveUp(updated, scale)) {
    return { progress: updated, added: null };
  }
  return {
    progress: goToStep(scale, step + 1),
    added: newestInterval(scale, step + 1),
  };
}

/** Goes to another step, from no answers, staying within the ladder. */
export function goToStep(scale: Scale, step: number): StepProgress {
  return { step: clampStep(scale, step), recent: [], newest: 0 };
}
