import { Interval } from "tonal";
import { keyNote, midiOf, type Voicing } from "./degrees";

/**
 * Voicing chords in a key, as a pianist would play them: the scale-degree
 * exercise's chords that set the key (#153) and the chord-progressions
 * exercise (#164) share it.
 */

/**
 * A chord of the key: its root and three upper notes, as intervals above
 * the tonic, and how many beats it lasts if not one (the scale-degree
 * cadence uses that; its last chord always lasts two).
 */
export interface Chord {
  root: string;
  upper: readonly [string, string, string];
  beats?: number;
}

/** An interval within the octave: "4P" for "11P", "1P" for "8P". */
export function simple(interval: string): string {
  const reduced = Interval.simplify(interval);
  return reduced === "8P" ? "1P" : reduced;
}

/**
 * The first chord's upper notes in a voicing: root, 3rd and 5th upwards
 * with so on top (0), 3rd, 5th and root with do on top (1), or 5th, root
 * and 3rd with mi on top (2), for a tonic chord.
 */
function opening(tonic: string, chord: Chord, voicing: Voicing): string[] {
  const [root, third, fifth] = chord.upper;
  const placed: [string, number][][] = [
    [
      [root, 0],
      [third, 0],
      [fifth, 0],
    ],
    [
      [third, 0],
      [fifth, 0],
      [root, 1],
    ],
    [
      [fifth, 0],
      [root, 1],
      [third, 1],
    ],
  ];
  return (placed[voicing] ?? []).map(([interval, octave]) =>
    keyNote(tonic, interval, octave),
  );
}

/**
 * The upper notes of the chord after `previous` (its upper notes, low to
 * high): each voice moves as little as it can, as a pianist would play it.
 * The placement with the least movement in all wins, then the one with
 * the smallest single move. No two voices share a key, so a chord that
 * doubles a note (#164's vii°) has it in two octaves. With `range` (MIDI
 * numbers), every note stays within it, so a long progression can't
 * drift out of the piano's samples.
 */
export function voiceNext(
  tonic: string,
  previous: readonly string[],
  chord: Chord,
  range?: { low: number; high: number },
): string[] {
  const before = previous.map(midiOf);
  // Each voice's choices, with their MIDI numbers worked out once (#168:
  // parsing them in the loop made a long test slow on CI).
  const options = chord.upper.map((interval) =>
    [-1, 0, 1, 2].map((octave) => {
      const note = keyNote(tonic, interval, octave);
      return { note, midi: midiOf(note) };
    }),
  );
  let best: string[] = [];
  let bestCost = [Infinity, Infinity];
  for (const a of options[0] ?? []) {
    for (const b of options[1] ?? []) {
      for (const c of options[2] ?? []) {
        const placed = [a, b, c].sort((x, y) => x.midi - y.midi);
        const notes = placed.map((p) => p.note);
        const midis = placed.map((p) => p.midi);
        if (new Set(midis).size < midis.length) continue;
        if (range && midis.some((m) => m < range.low || m > range.high)) {
          continue;
        }
        const moves = midis.map((m, v) => Math.abs(m - (before[v] ?? m)));
        const cost = [moves.reduce((sum, m) => sum + m, 0), Math.max(...moves)];
        const better =
          (cost[0] ?? 0) < (bestCost[0] ?? 0) ||
          (cost[0] === bestCost[0] && (cost[1] ?? 0) < (bestCost[1] ?? 0));
        if (better) {
          best = notes;
          bestCost = cost;
        }
      }
    }
  }
  // Can't happen with three voices and a range over an octave, which every
  // caller's is; a chord that played silently would hide it.
  if (best.length === 0) throw new RangeError("no voicing within the range");
  return best;
}

/**
 * The upper notes of each chord, as notes. The first chord is voiced as
 * `voicing` says; after it, each follows from the one before (`voiceNext`),
 * within `range` if given.
 */
export function voiceLead(
  tonic: string,
  chords: readonly Chord[],
  voicing: Voicing,
  range?: { low: number; high: number },
): string[][] {
  const [first, ...rest] = chords;
  if (!first) return [];
  const result = [opening(tonic, first, voicing)];
  for (const chord of rest) {
    result.push(
      voiceNext(tonic, result[result.length - 1] ?? [], chord, range),
    );
  }
  return result;
}
