import { Chord as TonalChord, Interval, Key } from "tonal";
import { VOICINGS, displayNote, type Voicing } from "./degrees";
import type { Tonic } from "./intervals";
import { simple, type Chord } from "./voicing";

/**
 * Chord progressions (#164): a short progression in a major key, starting
 * on I, and you name each chord after it by its Roman numeral. Root
 * position only, so a chord's numeral is the scale degree in the bass.
 */

/** The chords of a major key, by Roman numeral; "vii" is vii°. */
export const NUMERALS = ["I", "ii", "iii", "IV", "V", "vi", "vii"] as const;

export type Numeral = (typeof NUMERALS)[number];

export type TriadQuality = "major" | "minor" | "diminished";

export const NUMERAL_INFO: Record<
  Numeral,
  {
    /** As shown: upper case major, lower case minor, ° diminished. */
    label: string;
    /** The root, as an interval above the tonic. */
    interval: string;
    quality: TriadQuality;
    /** The root's solfège name, as the scale-degree page says it. */
    syllable: string;
  }
> = {
  I: { label: "I", interval: "1P", quality: "major", syllable: "do" },
  ii: { label: "ii", interval: "2M", quality: "minor", syllable: "re" },
  iii: { label: "iii", interval: "3M", quality: "minor", syllable: "mi" },
  IV: { label: "IV", interval: "4P", quality: "major", syllable: "fa" },
  V: { label: "V", interval: "5P", quality: "major", syllable: "so" },
  vi: { label: "vi", interval: "6M", quality: "minor", syllable: "la" },
  vii: { label: "vii°", interval: "7M", quality: "diminished", syllable: "ti" },
};

export function numeralLabel(numeral: Numeral): string {
  return NUMERAL_INFO[numeral].label;
}

/**
 * Which chord can follow which (#164): the classical phrase model, tonic →
 * predominant → dominant → tonic, with the common pop moves. Every chord
 * has at least two, so the next chord is never certain. A chord can also
 * be struck again (`canFollow`).
 */
export const MOVES: Record<Numeral, readonly Numeral[]> = {
  I: ["ii", "iii", "IV", "V", "vi", "vii"],
  // ii → I is a pop move.
  ii: ["V", "vii", "I"],
  iii: ["vi", "IV", "ii"],
  // IV → I is the plagal cadence.
  IV: ["V", "vii", "ii", "I"],
  // V → vi is the deceptive cadence, V → IV a rock move.
  V: ["I", "vi", "IV"],
  vi: ["ii", "IV", "V"],
  // vii° → iii as in a chain of falling fifths.
  vii: ["I", "iii"],
};

/** How many chords a progression has, the given I included. */
export const LENGTHS = [3, 4, 5, 6] as const;

export type Length = (typeof LENGTHS)[number];

/**
 * Whether `next` can follow the chords so far: the first is always I; then
 * a move from MOVES, or the same chord struck again, but never three times
 * in a row (#164's review: without repeats, a chord could often be worked
 * out from its neighbours).
 */
export function canFollow(before: readonly Numeral[], next: Numeral): boolean {
  const last = before[before.length - 1];
  if (last === undefined) return next === "I";
  if (next === last) return before[before.length - 2] !== last;
  return MOVES[last].includes(next);
}

/**
 * How many ways the chords so far can go on for `remaining` more chords,
 * from `chosen`.
 */
function completions(
  chosen: readonly Numeral[],
  before: readonly Numeral[],
  remaining: number,
): number {
  if (remaining <= 0) return 1;
  let ways = 0;
  for (const next of chosen) {
    if (canFollow(before, next)) {
      // Only the last two chords matter to what follows.
      ways += completions(chosen, [...before.slice(-1), next], remaining - 1);
    }
  }
  return ways;
}

/** How many different progressions of a length the chords can make. */
export function progressionCount(
  chosen: readonly Numeral[],
  length: number,
): number {
  if (!chosen.includes("I")) return 0;
  return completions(chosen, ["I"], length - 1);
}

/**
 * The chords each place of a progression can have, over every progression
 * of the length from `chosen`: place 0 is always I.
 */
export function chordsByPlace(
  chosen: readonly Numeral[],
  length: number,
): Set<Numeral>[] {
  const places = Array.from({ length }, () => new Set<Numeral>());
  const walk = (so: readonly Numeral[]) => {
    if (so.length === length) {
      so.forEach((numeral, index) => places[index]?.add(numeral));
      return;
    }
    for (const next of chosen) {
      if (canFollow(so, next)) walk([...so, next]);
    }
  };
  if (chosen.includes("I")) walk([]);
  return places;
}

/**
 * Whether the chords can make questions of a length: progressions of it,
 * with at least two chords possible in every place answered, so no answer
 * is known before it's heard (Codex's review of #165: I and vi alone at 3
 * chords made only I–I–vi and I–vi–vi, so the last was always vi).
 */
export function canMake(chosen: readonly Numeral[], length: number): boolean {
  if (progressionCount(chosen, length) === 0) return false;
  return chordsByPlace(chosen, length)
    .slice(1)
    .every((place) => place.size >= 2);
}

/** Calls `random` and checks it returned a number in [0, 1). */
function draw(random: () => number): number {
  const value = random();
  if (!(value >= 0 && value < 1)) {
    throw new RangeError("random() must return a number in [0, 1)");
  }
  return value;
}

/** One of `items`, each as likely as its weight. */
function pickWeighted<T>(
  items: readonly T[],
  weight: (item: T) => number,
  random: () => number,
): T {
  const weights = items.map((item) => Math.max(0, weight(item)));
  const total = weights.reduce((sum, w) => sum + w, 0);
  let at = draw(random) * total;
  for (const [index, item] of items.entries()) {
    at -= weights[index] ?? 0;
    if (at < 0) return item;
  }
  const last = items[items.length - 1];
  if (last === undefined) throw new RangeError("nothing to pick");
  return last;
}

/**
 * A progression from I: each next chord at random among those that can
 * follow and still reach the length, as likely as its weight (the ones
 * you miss more often). It can end on any chord, so the last never
 * answers itself.
 */
export function progressionChords(
  chosen: readonly Numeral[],
  length: number,
  random: () => number = Math.random,
  weight: (numeral: Numeral) => number = () => 1,
): Numeral[] {
  if (!canMake(chosen, length)) {
    throw new RangeError(`can't make ${length} chords from ${chosen.join()}`);
  }
  const chords: Numeral[] = ["I"];
  while (chords.length < length) {
    const remaining = length - chords.length - 1;
    const options = chosen.filter(
      (next) =>
        canFollow(chords, next) &&
        completions(chosen, [...chords.slice(-1), next], remaining) > 0,
    );
    chords.push(pickWeighted(options, weight, random));
  }
  return chords;
}

export interface ProgressionQuestion {
  /** The key, by its major-key name. */
  tonic: Tonic;
  /** The chords in order; the first, I, is given. */
  chords: readonly Numeral[];
  /** How the first chord is voiced: so, do or mi on top. */
  voicing: Voicing;
}

export function progressionQuestion(
  tonic: Tonic,
  chosen: readonly Numeral[],
  length: number,
  random: () => number = Math.random,
  weight?: (numeral: Numeral) => number,
): ProgressionQuestion {
  const chords = progressionChords(chosen, length, random, weight);
  const voicing = VOICINGS[Math.floor(draw(random) * VOICINGS.length)] ?? 0;
  return { tonic, chords, voicing };
}

/**
 * A chord's root, 3rd and 5th as intervals above the tonic, for voicing
 * (`voicing.ts`). vii° doubles its 3rd rather than its root (#164's
 * review): the root is the leading note, which isn't doubled.
 */
export function keyChord(numeral: Numeral): Chord {
  const { interval, quality } = NUMERAL_INFO[numeral];
  const third = simple(
    Interval.add(interval, quality === "major" ? "3M" : "3m") ?? "",
  );
  const fifth = simple(
    Interval.add(interval, quality === "diminished" ? "5d" : "5P") ?? "",
  );
  return {
    root: interval,
    upper:
      quality === "diminished"
        ? [third, fifth, third]
        : [simple(interval), third, fifth],
  };
}

/** Tonal's name for a chord of the key: "Am", "Bdim", "E#dim". */
function triadName(tonic: string, numeral: Numeral): string {
  const name = Key.majorKey(tonic).triads[NUMERALS.indexOf(numeral)];
  if (!name) throw new RangeError(`no ${numeral} in ${tonic}`);
  return name;
}

/** A chord's notes in the key, spelled for it, root first: E♯ G♯ B. */
export function triadNotes(tonic: string, numeral: Numeral): string[] {
  return TonalChord.get(triadName(tonic, numeral)).notes;
}

/** A chord's name for reading: "Am", "B°", "F♯". */
export function chordName(tonic: string, numeral: Numeral): string {
  return displayNote(triadName(tonic, numeral).replace(/dim$/, "°"));
}

/** "C major", "F♯ major". */
export function majorKeyName(tonic: string): string {
  return `${displayNote(tonic)} major`;
}
