import { ALL_INTERVALS, type IntervalName, type Way } from "./intervals";

/**
 * Asking what you get wrong more often (#110). Each interval's recent
 * answers, per way of playing, decide how likely it is to be asked next.
 */

/** How many recent answers per interval and way are remembered. */
export const HISTORY = 10;
/** The most an interval's weight can grow to, against 1 for one you know. */
export const MAX_WEIGHT = 4;
/**
 * What a wrong pick adds to the interval picked: answering the 5th for the
 * 4th makes the 5th worth hearing again too, but less than the 4th.
 */
export const CONFUSED_WEIGHT = 0.5;

/**
 * For each way and interval asked, what was picked in its last answers,
 * oldest first: the interval itself when right.
 */
export type History = Partial<
  Record<Way, Partial<Record<IntervalName, readonly IntervalName[]>>>
>;

/** The history with one more answer, keeping the last HISTORY for it. */
export function recordInHistory(
  history: History,
  way: Way,
  asked: IntervalName,
  chosen: IntervalName,
): History {
  const answers = [...(history[way]?.[asked] ?? []), chosen].slice(-HISTORY);
  return { ...history, [way]: { ...history[way], [asked]: answers } };
}

/**
 * How likely an interval is to be asked, played this way, against 1 for
 * one with no recent mistakes: 1 more for each of its own recent mistakes,
 * and half for each time it was picked by mistake for another, up to
 * MAX_WEIGHT.
 */
export function weightOf(
  history: History,
  way: Way,
  name: IntervalName,
): number {
  const answers = history[way] ?? {};
  const missed = (answers[name] ?? []).filter((chosen) => chosen !== name);
  let picked = 0;
  for (const { name: other } of ALL_INTERVALS) {
    if (other === name) continue;
    picked += (answers[other] ?? []).filter((chosen) => chosen === name).length;
  }
  return Math.min(MAX_WEIGHT, 1 + missed.length + CONFUSED_WEIGHT * picked);
}
