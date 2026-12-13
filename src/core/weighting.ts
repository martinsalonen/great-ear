import type { IntervalName, Way } from "./intervals";

/**
 * Asking what you get wrong more often (#110). Each interval's recent
 * answers, per way of playing, decide how likely it is to be asked next.
 * The scale-degree exercise uses the same rules for its degrees (#156):
 * the types take what's asked (`K`) and the ways it's practised (`W`),
 * intervals and their directions by default.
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
export type History<
  W extends string = Way,
  K extends string | number = IntervalName,
> = Partial<Record<W, Partial<Record<K, readonly K[]>>>>;

/** The history with one more answer, keeping the last HISTORY for it. */
export function recordInHistory<
  W extends string = Way,
  K extends string | number = IntervalName,
>(history: History<W, K>, way: W, asked: K, chosen: K): History<W, K> {
  const before: Partial<Record<K, readonly K[]>> = history[way] ?? {};
  const answers = [...(before[asked] ?? []), chosen].slice(-HISTORY);
  return { ...history, [way]: { ...before, [asked]: answers } };
}

/**
 * How likely an interval is to be asked, played this way, against 1 for
 * one with no recent mistakes: 1 more for each of its own recent mistakes,
 * and half for each time it was picked by mistake for another, up to
 * MAX_WEIGHT.
 */
export function weightOf<
  W extends string = Way,
  K extends string | number = IntervalName,
>(history: History<W, K>, way: W, name: K): number {
  const answers: Partial<Record<K, readonly K[]>> = history[way] ?? {};
  const missed = (answers[name] ?? []).filter((chosen) => chosen !== name);
  let picked = 0;
  // Every other item asked: what was picked for it by mistake. (Object keys
  // are strings, so a numbered degree's key is compared as one.)
  for (const [other, chosen] of Object.entries(answers) as [
    string,
    readonly K[],
  ][]) {
    if (other === String(name)) continue;
    picked += chosen.filter((c) => c === name).length;
  }
  return Math.min(MAX_WEIGHT, 1 + missed.length + CONFUSED_WEIGHT * picked);
}
