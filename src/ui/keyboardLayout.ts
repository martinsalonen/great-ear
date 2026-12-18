import { Midi } from "tonal";

/** The pitch classes of the white keys, C to B. */
const WHITE = [0, 2, 4, 5, 7, 9, 11];

export function isWhite(midi: number): boolean {
  return WHITE.includes(Midi.chroma(midi));
}

/**
 * How many white keys the keyboard shows, always (#29): enough for every
 * note an answered question can play, from the lowest of them, in every
 * exercise with a keyboard: an interval up to a major 9th from any root, a
 * scale degree's path and every degree tapped or compared, or every chord
 * of a group in the question's place (#23). The same number every time and
 * in each, so it never changes size, and few enough that the keys are big
 * enough to see, and later to play, on a phone. keyboardLayout's tests
 * check every case.
 */
export const WHITE_KEYS = 10;

/**
 * The keys to draw: `count` white keys from the white key at or just below
 * `low`, and the black keys between them.
 */
export function keysFrom(
  low: number,
  count = WHITE_KEYS,
): { whites: number[]; blacks: number[] } {
  const whites: number[] = [];
  const blacks: number[] = [];
  let midi = isWhite(low) ? low : low - 1;
  while (whites.length < count) {
    if (isWhite(midi)) whites.push(midi);
    // A black key only between two white keys shown.
    else if (whites.length > 0) blacks.push(midi);
    midi++;
  }
  return { whites, blacks };
}
