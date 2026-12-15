/**
 * A piano keyboard that shows what's sounding (#153): the lit key carries
 * the note's degree name, so it doesn't rely on colour alone. It's a
 * picture, not something to play: screen readers skip it, and the page
 * says the same in words. The scale-degree and interval exercises light
 * it only after an answer, so it can never give the answer away.
 */

import { keysFrom } from "./keyboardLayout";

/** The width and height of a white key, in the drawing's units. */
const KEY_WIDTH = 20;
const KEY_HEIGHT = 84;
const BLACK_WIDTH = 12;
const BLACK_HEIGHT = 52;

export interface LitKey {
  midi: number;
  /** The name shown on the key: a degree's syllable, such as "ti". */
  label: string;
}

export function Keyboard({
  low,
  lit,
  marked = [],
}: {
  /**
   * The lowest note to show, as MIDI: the keyboard starts on the white key
   * at or below it and always shows the same number of keys (keyboardLayout).
   */
  low: number;
  lit: readonly LitKey[];
  /** Keys with a small dot, such as the tonic once a question is answered. */
  marked?: readonly number[];
}) {
  const keys = keysFrom(low);
  const whites = keys.whites;
  // Each black key sits over the gap after the white key just below it.
  const blacks = keys.blacks.map((midi) => ({
    midi,
    x: (whites.indexOf(midi - 1) + 1) * KEY_WIDTH - BLACK_WIDTH / 2,
  }));
  const width = whites.length * KEY_WIDTH;
  const label = (midi: number) => lit.find((key) => key.midi === midi)?.label;

  return (
    <svg
      className="keyboard"
      viewBox={`-1 -1 ${width + 2} ${KEY_HEIGHT + 2}`}
      aria-hidden="true"
      focusable="false"
    >
      {whites.map((midi, index) => {
        const name = label(midi);
        const x = index * KEY_WIDTH;
        return (
          <g
            key={midi}
            className={name ? "white lit" : "white"}
            data-midi={midi}
          >
            <rect x={x} y={0} width={KEY_WIDTH} height={KEY_HEIGHT} rx={2} />
            {marked.includes(midi) && (
              <circle
                className="mark"
                cx={x + KEY_WIDTH / 2}
                cy={KEY_HEIGHT - 8}
                r={2.5}
              />
            )}
            {name && (
              <text x={x + KEY_WIDTH / 2} y={KEY_HEIGHT - 18}>
                {name}
              </text>
            )}
          </g>
        );
      })}
      {blacks.map(({ midi, x }) => {
        const name = label(midi);
        return (
          <g
            key={midi}
            className={name ? "black lit" : "black"}
            data-midi={midi}
          >
            <rect
              x={x}
              y={0}
              width={BLACK_WIDTH}
              height={BLACK_HEIGHT}
              rx={1.5}
            />
            {marked.includes(midi) && (
              <circle
                className="mark"
                cx={x + BLACK_WIDTH / 2}
                cy={BLACK_HEIGHT - 7}
                r={2}
              />
            )}
            {name && (
              <text x={x + BLACK_WIDTH / 2} y={BLACK_HEIGHT - 14}>
                {name}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
