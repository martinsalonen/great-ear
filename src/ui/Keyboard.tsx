/**
 * A piano keyboard that shows what's sounding (#153): the lit key carries
 * the note's degree name, so it doesn't rely on colour alone. It's a
 * picture, not something to play: screen readers skip it, and the page
 * says the same in words. The scale-degree and interval exercises show it
 * only after an answer, or as a new degree is introduced, so it can never
 * give the answer away, and then in the button bar, next to Replay and
 * Compare, so it's in view while they play (#29).
 */

import { WHITE_KEYS, keysFrom } from "./keyboardLayout";

/**
 * The width and height of a white key, in the drawing's units: short, as
 * the keyboard sits in the button bar (#29), so it takes little height.
 */
const KEY_WIDTH = 20;
const KEY_HEIGHT = 52;
const BLACK_WIDTH = 12;
const BLACK_HEIGHT = 32;
/**
 * The area that belongs to a black key: wider than it's drawn, so it's at
 * least 24 px across on a phone, as a key to tap must be (#29, #31). The
 * white key's own area is the part below the black keys.
 */
const BLACK_HIT_WIDTH = 17;

/**
 * The keyboard's width to its height, as drawn: for the room it keeps
 * before it's shown (`KeyboardRoom`).
 */
const ASPECT = `${WHITE_KEYS * KEY_WIDTH + 2} / ${KEY_HEIGHT + 2}`;

/**
 * Before the keyboard joins the button bar, the room it will take, in the
 * page just above the bar, empty (#29). The page is then as tall before an
 * answer as after, so the bar, and its buttons, never move when it comes.
 */
export function KeyboardRoom() {
  return (
    <div className="keyboard-room" aria-hidden="true">
      <div className="keyboard-shape" style={{ aspectRatio: ASPECT }} />
      <p className="now-playing" />
    </div>
  );
}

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
            {/* Both below the black keys, clear of them. */}
            {marked.includes(midi) && (
              <circle
                className="mark"
                cx={x + KEY_WIDTH / 2}
                cy={BLACK_HEIGHT + 4}
                r={2.5}
              />
            )}
            {name && (
              <text x={x + KEY_WIDTH / 2} y={KEY_HEIGHT - 4}>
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
              <circle className="mark" cx={x + BLACK_WIDTH / 2} cy={5} r={2} />
            )}
            {name && (
              <text x={x + BLACK_WIDTH / 2} y={BLACK_HEIGHT - 4}>
                {name}
              </text>
            )}
            <rect
              className="hit"
              x={x + BLACK_WIDTH / 2 - BLACK_HIT_WIDTH / 2}
              y={0}
              width={BLACK_HIT_WIDTH}
              height={BLACK_HEIGHT}
            />
          </g>
        );
      })}
    </svg>
  );
}
