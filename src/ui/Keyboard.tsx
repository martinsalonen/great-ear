/**
 * A piano keyboard that shows what's sounding (#153): the lit key carries
 * the note's degree name, so it doesn't rely on colour alone. The
 * scale-degree, interval and chord (#23) exercises show it only after an
 * answer or during unscored practice, so it can never give the
 * answer away, and then in the button bar, next to Replay and Compare, so
 * it's in view while they play (#29).
 *
 * In melodic examples and after an answer in Intervals and Scale degrees its keys can be played
 * (#31): each is a button named with its note, such as "E♭4". As a
 * picture only, during an introduction or in Chords, screen readers skip
 * it, and the page says the same in words.
 */

import { useState, type CSSProperties, type KeyboardEvent } from "react";
import { WHITE_KEYS, keysFrom, isWhite } from "./keyboardLayout";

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
  disabled?: (midi: number) => boolean;
}

export interface KeyGuide {
  name: string;
  number: string;
  role?: "reference" | "target" | "mistake";
  sounding: boolean;
  degree?: string;
}

export function Keyboard({
  low,
  lit,
  marked = [],
  playable,
  guide,
  ninths,
}: {
  /**
   * The lowest note to show, as MIDI: the keyboard starts on the white key
   * at or below it and always shows the same number of keys (keyboardLayout).
   */
  low: number;
  lit: readonly LitKey[];
  /** Keys with a small dot, such as the tonic once a question is answered. */
  marked?: readonly number[];
  /** Available after grading or during an unscored melodic example. */
  playable?: Playable;
  guide?: (midi: number) => KeyGuide | undefined;
  ninths?: boolean;
}) {
  const height = guide ? 86 : KEY_HEIGHT;
  const blackHeight = guide ? 48 : BLACK_HEIGHT;
  const blackWidth = guide ? 15 : BLACK_WIDTH;
  // Keep the full octave in view, including the upper black key.
  const keys = keysFrom(
    low,
    guide && !ninths ? (isWhite(low) ? 8 : 9) : WHITE_KEYS,
  );
  const whites = keys.whites;
  // Each black key sits over the gap after the white key just below it.
  const blacks = keys.blacks.map((midi) => ({
    midi,
    x: (whites.indexOf(midi - 1) + 1) * KEY_WIDTH - blackWidth / 2,
  }));
  const width = whites.length * KEY_WIDTH;
  const label = (midi: number) => lit.find((key) => key.midi === midi)?.label;

  // One tab stop for the whole keyboard (a roving tabindex): the key last
  // focused, or else the one played, the first lit or the lowest.
  const inPitchOrder = [...whites, ...keys.blacks].sort((a, b) => a - b);
  const guides =
    guide && new Map(inPitchOrder.map((midi) => [midi, guide(midi)]));
  const [focusOffset, setFocusOffset] = useState<number | null>(null);
  const tabStop =
    [
      focusOffset === null ? null : low + focusOffset,
      playable?.pressed,
      lit[0]?.midi,
    ].find(
      (midi): midi is number => midi != null && inPitchOrder.includes(midi),
    ) ?? whites[0];

  /** Props that make a key a button, when the keys can be played. */
  const asButton = (midi: number) =>
    playable && {
      role: "button",
      tabIndex: midi === tabStop ? 0 : -1,
      "aria-label": playable.name(midi),
      "aria-description": description(midi),
      "aria-disabled": playable.disabled?.(midi),
      onClick: () => {
        if (!playable.disabled?.(midi)) playable.play(midi);
      },
      onFocus: () => setFocusOffset(midi - low),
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
      if (!event.repeat && !playable.disabled?.(at)) playable.play(at);
    } else {
      return;
    }
    event.preventDefault();
  }

  function description(midi: number) {
    const hint = guides?.get(midi);
    if (!hint) return undefined;
    const role =
      hint.role &&
      {
        reference: "Lower note",
        target: "Correct answer",
        mistake: "Your answer",
      }[hint.role];
    return [role, hint.name, hint.number].filter(Boolean).join(" ");
  }
  // Guide labels can remain on a key after its playback highlight fades.
  // Keep the key and its separate label layer on the same colour scheme.
  function guideTone(midi: number) {
    const info = guides?.get(midi);
    if (!info) return;
    if (info.role) return info.role;
    if (!info.degree && midi === low + 12) {
      return label(midi) || info.sounding ? "octave" : "idle-octave";
    }
    if (!isWhite(midi) && !label(midi) && !info.sounding) return "ebony";
  }

  const className = (color: string, midi: number) =>
    [
      color,
      guideTone(midi),
      guides?.get(midi)?.sounding && "ringing",
      label(midi) ? "lit" : "",
      playable?.pressed === midi ? "pressed" : "",
    ]
      .filter(Boolean)
      .join(" ");

  return (
    <svg
      className={guide ? "keyboard guided-keys" : "keyboard"}
      viewBox={
        guide ? `0 0 ${width} ${height}` : `-1 -1 ${width + 2} ${height + 2}`
      }
      style={
        guide
          ? ({ "--key-aspect": width / height } as CSSProperties)
          : undefined
      }
      preserveAspectRatio={guide ? "none" : undefined}
      focusable="false"
      {...(playable
        ? { role: "group", "aria-label": "Piano", onKeyDown }
        : { "aria-hidden": true })}
    >
      {guide && (
        <defs>
          <linearGradient id="ivory" x2="0%" y2="100%">
            <stop stopColor="#e2e3de" />
            <stop offset="8%" stopColor="#fffefa" />
            <stop offset="60%" stopColor="#fffefa" />
            <stop offset="97%" stopColor="#f3f0e4" />
            <stop offset="97%" stopColor="#c5cdc8" />
          </linearGradient>
          <linearGradient id="ebony" x2="100%" y2="25%">
            <stop stopColor="#142d2b" />
            <stop offset="45%" stopColor="#294442" />
            <stop offset="100%" stopColor="#102929" />
          </linearGradient>
          {guides &&
            inPitchOrder.map((midi) => {
              const d = guides.get(midi)?.degree;
              return d && isWhite(midi) ? (
                <linearGradient
                  key={midi}
                  data-degree={d}
                  id={"tint-" + midi}
                  x2="0%"
                  y2="100%"
                >
                  <stop stopColor="#fffefa" offset="24%" />
                  <stop stopColor="var(--paper)" offset="100%" />
                </linearGradient>
              ) : null;
            })}
        </defs>
      )}
      {whites.map((midi, index) => {
        const name = label(midi);
        const x = index * KEY_WIDTH;
        return (
          <g
            key={midi - low}
            className={className("white", midi)}
            style={
              guides?.get(midi)?.degree
                ? ({ "--key-tint": "url(#tint-" + midi + ")" } as CSSProperties)
                : undefined
            }
            data-midi={midi}
            data-degree={guides?.get(midi)?.degree}
            {...asButton(midi)}
          >
            <rect x={x} y={0} width={KEY_WIDTH} height={height} rx={2} />
            {/* Both below the black keys, clear of them. */}
            {marked.includes(midi) && (
              <circle
                className="mark"
                cx={x + KEY_WIDTH / 2}
                cy={guide ? height - 31 : blackHeight + 4}
                r={guide ? 3 : 2.5}
              />
            )}
            {name && (
              <text
                x={
                  guide
                    ? x +
                      KEY_WIDTH / 2 +
                      (isWhite(midi + 1) ? 3 : isWhite(midi - 1) ? -3 : 0)
                    : x + KEY_WIDTH / 2
                }
                y={guide ? 10 : height - 4}
              >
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
            key={midi - low}
            className={className("black", midi)}
            data-midi={midi}
            data-degree={guides?.get(midi)?.degree}
            {...asButton(midi)}
          >
            <rect
              x={x}
              y={0}
              width={blackWidth}
              height={blackHeight}
              rx={1.5}
            />
            {marked.includes(midi) && (
              <circle
                className="mark"
                cx={x + blackWidth / 2}
                cy={5}
                r={guide ? 2.5 : 2}
              />
            )}
            {name && (
              <text x={x + blackWidth / 2} y={guide ? 14 : blackHeight - 4}>
                {name}
              </text>
            )}
            <rect
              className="hit"
              x={x + blackWidth / 2 - BLACK_HIT_WIDTH / 2}
              y={0}
              width={BLACK_HIT_WIDTH}
              height={blackHeight}
            />
          </g>
        );
      })}
      {/* Keep the answer and choice visible as the lit pitches change. */}
      {guides &&
        inPitchOrder.map((midi) => {
          const info = guides.get(midi);
          if (!info) return null;
          const black = blacks.find((k) => k.midi === midi);
          const x = black
            ? black.x + blackWidth / 2
            : (whites.indexOf(midi) + 0.5) * KEY_WIDTH;
          const y = black ? blackHeight : height;
          const mark =
            info.role === "target" ? "✓" : info.role === "mistake" ? "✗" : null;
          return (
            <g
              aria-hidden="true"
              pointerEvents="none"
              key={`guide-${midi - low}`}
              data-degree={info.degree}
              className={[
                "key-guide",
                black ? "on-black" : "",
                guideTone(midi),
                info.sounding ? "ringing" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {black && info.degree && (
                <path
                  d={`M${x - 6.5} ${y - 1.6}h13`}
                  stroke="var(--ink)"
                  strokeWidth="1.8"
                />
              )}
              {!black && (
                <path
                  d={`M${x - 9} ${height - 1.6}h18`}
                  stroke="var(--ink, #405f80)"
                  strokeWidth="2.3"
                />
              )}
              {mark && (
                <>
                  <circle
                    className="stamp"
                    cx={x}
                    cy={black ? 5 : y - 31}
                    r={black ? 3.5 : 4.2}
                  />
                  <text className="outcome" x={x} y={black ? 7.2 : y - 28.6}>
                    {mark}
                  </text>
                </>
              )}
              {info.name && (
                <text
                  className="syllable"
                  x={x}
                  y={y - (info.number ? 16 : 10)}
                >
                  {info.name}
                </text>
              )}
              {info.number && (
                <text x={x} y={y - (info.name ? 6 : 10)}>
                  {info.number}
                </text>
              )}
            </g>
          );
        })}
    </svg>
  );
}
