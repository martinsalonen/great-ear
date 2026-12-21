/**
 * A piano keyboard that shows what's sounding (#153): the lit key carries
 * the note's degree name, so it doesn't rely on colour alone. The
 * scale-degree, interval and chord (#23) exercises show it only after an
 * answer, or as a new degree is introduced, so it can never give the
 * answer away, and then in the button bar, next to Replay and Compare, so
 * it's in view while they play (#29).
 *
 * After an answer in Intervals and Scale degrees its keys can be played
 * (#31): each is a button named with its note, such as "E♭4". As a
 * picture only, during an introduction or in Chords, screen readers skip
 * it, and the page says the same in words.
 */

import { useState, type KeyboardEvent } from "react";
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
 * page just above the bar (#29). The page is then as tall before an
 * answer as after, so the bar, and its buttons, never move when it comes.
 * The listening indicator is independent of the pitches in the question.
 */
export function KeyboardRoom({ playing }: { playing: boolean }) {
  return (
    <div className="keyboard-room" aria-hidden="true">
      <div className="keyboard-shape" style={{ aspectRatio: ASPECT }}>
        <div className={playing ? "sound-wave playing" : "sound-wave"}>
          {[
            18, 32, 24, 46, 74, 42, 27, 64, 92, 55, 30, 57, 79, 43, 22, 44, 68,
            92, 56, 30, 18, 42, 68, 39, 23, 30, 16,
          ].map((height, i) => (
            <span
              key={i}
              style={{ height: height + "%", animationDelay: -i * 0.19 + "s" }}
            />
          ))}
        </div>
      </div>
      <p className="now-playing" />
    </div>
  );
}

export interface LitKey {
  midi: number;
  /** The name shown on the key: a degree's syllable, such as "ti". */
  label: string;
}

/** What makes the keys playable (#31). */
export interface Playable {
  /** A key's note with its octave, as its button is named: "E♭4". */
  name: (midi: number) => string;
  play: (midi: number) => void;
  /** The key last played while its note sounds, or null. */
  pressed: number | null;
}

export function Keyboard({
  low,
  lit,
  marked = [],
  playable,
}: {
  /**
   * The lowest note to show, as MIDI: the keyboard starts on the white key
   * at or below it and always shows the same number of keys (keyboardLayout).
   */
  low: number;
  lit: readonly LitKey[];
  /** Keys with a small dot, such as the tonic once a question is answered. */
  marked?: readonly number[];
  /** Given after an answer only: the keys can then be played. */
  playable?: Playable;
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

  // One tab stop for the whole keyboard (a roving tabindex): the key last
  // focused, or else the one played, the first lit or the lowest.
  const inPitchOrder = [...whites, ...keys.blacks].sort((a, b) => a - b);
  const [focused, setFocused] = useState<number | null>(null);
  const tabStop =
    [focused, playable?.pressed, lit[0]?.midi].find(
      (midi): midi is number => midi != null && inPitchOrder.includes(midi),
    ) ?? whites[0];

  /** Props that make a key a button, when the keys can be played. */
  const asButton = (midi: number) =>
    playable && {
      role: "button",
      tabIndex: midi === tabStop ? 0 : -1,
      "aria-label": playable.name(midi),
      onClick: () => playable.play(midi),
      onFocus: () => setFocused(midi),
    };

  /**
   * ← and → move to the next key down or up, black keys included, and Home
   * and End to the ends; Enter and Space play the key. They stop here, so
   * Space and Enter never reach the page's shortcut for Next.
   */
  function onKeyDown(event: KeyboardEvent<SVGSVGElement>) {
    if (!playable || event.altKey || event.ctrlKey || event.metaKey) return;
    const at = Number(
      (event.target as Element).closest<SVGGElement>("[data-midi]")?.dataset
        .midi,
    );
    const index = inPitchOrder.indexOf(at);
    if (index < 0) return;
    const to = {
      ArrowLeft: inPitchOrder[Math.max(index - 1, 0)],
      ArrowRight: inPitchOrder[Math.min(index + 1, inPitchOrder.length - 1)],
      Home: inPitchOrder[0],
      End: inPitchOrder[inPitchOrder.length - 1],
    }[event.key];
    if (to !== undefined) {
      event.currentTarget
        .querySelector<SVGGElement>(`[data-midi="${to}"]`)
        ?.focus();
    } else if (event.key === "Enter" || event.key === " ") {
      if (!event.repeat) playable.play(at);
    } else {
      return;
    }
    event.preventDefault();
  }

  const className = (color: string, midi: number) =>
    [
      color,
      label(midi) ? "lit" : "",
      playable?.pressed === midi ? "pressed" : "",
    ]
      .filter(Boolean)
      .join(" ");

  return (
    <svg
      className="keyboard"
      viewBox={`-1 -1 ${width + 2} ${KEY_HEIGHT + 2}`}
      focusable="false"
      {...(playable
        ? { role: "group", "aria-label": "Piano", onKeyDown }
        : { "aria-hidden": true })}
    >
      {whites.map((midi, index) => {
        const name = label(midi);
        const x = index * KEY_WIDTH;
        return (
          <g
            key={midi}
            className={className("white", midi)}
            data-midi={midi}
            {...asButton(midi)}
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
            className={className("black", midi)}
            data-midi={midi}
            {...asButton(midi)}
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
