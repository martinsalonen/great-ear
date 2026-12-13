/** The pitch classes of the white keys, C to B. */
const WHITE = [0, 2, 4, 5, 7, 9, 11];

export function isWhite(midi: number): boolean {
  return WHITE.includes(((midi % 12) + 12) % 12);
}

/**
 * How many white keys the keyboard shows, always: enough for a key's notes
 * from the do an octave below the tonic to the do above it, in any key. The
 * same number every time, so the keyboard never changes size, or moves the
 * page, as it follows the key.
 */
export const WHITE_KEYS = 16;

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
