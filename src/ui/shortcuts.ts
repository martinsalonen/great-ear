import { DEGREES, type Degree } from "../core/degrees";
import { ALL_INTERVALS, type IntervalName } from "../core/intervals";
import { MELODY_DEGREES, type MelodyDegree } from "../core/melodies";

/**
 * Keyboard shortcuts for the quiz, by a key's place on the keyboard
 * (`KeyboardEvent.code`) rather than the letter it types, so they sit in
 * the same place on any layout.
 *
 * The number row gives an interval's number: 3 is a major 3rd, 5 a perfect
 * 5th, 8 the octave. The letter just below a number flattens it: E, under
 * 3, is a minor 3rd. T, under 5, is the flattened 5th, which is the
 * tritone. The number pad gives the major and perfect ones too.
 */
const INTERVAL_KEYS: Record<IntervalName, { codes: string[]; label: string }> =
  {
    "2m": { codes: ["KeyW"], label: "W" },
    "2M": { codes: ["Digit2", "Numpad2"], label: "2" },
    "3m": { codes: ["KeyE"], label: "E" },
    "3M": { codes: ["Digit3", "Numpad3"], label: "3" },
    "4P": { codes: ["Digit4", "Numpad4"], label: "4" },
    "4A": { codes: ["KeyT"], label: "T" },
    "5P": { codes: ["Digit5", "Numpad5"], label: "5" },
    "6m": { codes: ["KeyY"], label: "Y" },
    "6M": { codes: ["Digit6", "Numpad6"], label: "6" },
    "7m": { codes: ["KeyU"], label: "U" },
    "7M": { codes: ["Digit7", "Numpad7"], label: "7" },
    "8P": { codes: ["Digit8", "Numpad8"], label: "8" },
    "9m": { codes: ["KeyO"], label: "O" },
    "9M": { codes: ["Digit9", "Numpad9"], label: "9" },
  };

/** Each interval key's code, and the interval it gives. */
const BY_CODE = new Map<string, IntervalName>(
  ALL_INTERVALS.flatMap(({ name }) =>
    INTERVAL_KEYS[name].codes.map((code) => [code, name] as const),
  ),
);

/** What a key asks the quiz to do. */
export type Shortcut =
  | { kind: "interval"; interval: IntervalName }
  | { kind: "play" }
  | { kind: "split" }
  | { kind: "next" }
  | { kind: "compare" };

/** The parts of a key press the shortcuts look at. */
export interface KeyPress {
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  /** True when the key is held down and repeating. */
  repeat: boolean;
}

/**
 * Ignoring a repeated shortcut still lets the browser click a focused
 * button, which may have changed from an answer to Next on the first press.
 */
export function preventRepeatedActivation(event: KeyboardEvent): boolean {
  if (!event.repeat || (event.key !== "Enter" && event.code !== "Space"))
    return false;
  event.preventDefault();
  return true;
}

/** Escape restores focus to a dialog launcher even when it was clicked. */
export function keepButtonActivation(
  target: Element | null,
  tabbed: boolean,
): boolean {
  return (
    !!target?.closest('a,[aria-haspopup="dialog"]') ||
    (tabbed && !!target?.closest("button"))
  );
}

const OTHER_KEYS: Record<string, Shortcut> = {
  KeyA: { kind: "play" },
  KeyS: { kind: "split" },
  Space: { kind: "next" },
  Enter: { kind: "next" },
  NumpadEnter: { kind: "next" },
  KeyC: { kind: "compare" },
};

/**
 * The shortcut for a key press, or null. With Ctrl, Cmd or Alt held, the
 * key belongs to the browser or the system (Cmd+1 switches tabs), and a
 * held-down key doesn't repeat the shortcut. Shift is allowed: some
 * layouts need it for the number row.
 */
export function shortcutFor(press: KeyPress): Shortcut | null {
  if (press.ctrlKey || press.metaKey || press.altKey || press.repeat) {
    return null;
  }
  const interval = BY_CODE.get(press.code);
  if (interval) return { kind: "interval", interval };
  return OTHER_KEYS[press.code] ?? null;
}

/**
 * The key shown on an interval's answer: "3", or "E" for a minor 3rd. It's
 * also the button's `aria-keyshortcuts`, which tells screen readers.
 */
export function keyLabel(interval: IntervalName): string {
  return INTERVAL_KEYS[interval].label;
}

/** What a key asks the scale-degree exercise to do. */
export type DegreeShortcut =
  | { kind: "degree"; degree: Degree }
  | { kind: "play" }
  | { kind: "note" }
  | { kind: "next" }
  | { kind: "compare" };

const DEGREE_OTHER_KEYS: Record<string, DegreeShortcut> = {
  KeyA: { kind: "play" },
  KeyN: { kind: "note" },
  Space: { kind: "next" },
  Enter: { kind: "next" },
  NumpadEnter: { kind: "next" },
  KeyC: { kind: "compare" },
};

/**
 * The keys for degrees (#155), as for intervals: the number row or pad
 * gives the plain degree (1 to 7), and the letter just below a number its
 * lowered one: W ♭2, E ♭3, T ♭5, Y ♭6, U ♭7. T is also ♯4, the same piano
 * key, in the groups that name it so (Lydian).
 */
const DEGREE_LETTERS: Record<string, Degree> = {
  KeyW: "b2",
  KeyE: "b3",
  KeyT: "b5",
  KeyY: "b6",
  KeyU: "b7",
};

/** The key shown on a degree's answer, and its `aria-keyshortcuts`. */
export function degreeKey(degree: Degree): string {
  if (typeof degree === "number") return String(degree);
  if (degree === "#4") return "T";
  const code = Object.keys(DEGREE_LETTERS).find(
    (c) => DEGREE_LETTERS[c] === degree,
  );
  return code ? code.slice(3) : "";
}

/**
 * The degree a key gives among the ones being asked: T is ♭5, or ♯4 where
 * the group has that instead. Null if it isn't asked.
 */
export function askedDegree(
  degree: Degree,
  asked: readonly Degree[],
): Degree | null {
  if (asked.includes(degree)) return degree;
  if (degree === "b5" && asked.includes("#4")) return "#4";
  return null;
}

/**
 * The scale-degree exercise's shortcut for a key press, or null: the
 * number row or pad gives the degree (1 to 7), the letters below the
 * lowered ones, the other keys as in the interval exercise, N plays the
 * note alone. The same keys are left to the browser
 * and don't repeat, as there.
 */
export function degreeShortcutFor(press: KeyPress): DegreeShortcut | null {
  if (press.ctrlKey || press.metaKey || press.altKey || press.repeat) {
    return null;
  }
  const digit = /^(?:Digit|Numpad)([1-7])$/.exec(press.code)?.[1];
  const degree =
    DEGREES.find((d) => String(d) === digit) ?? DEGREE_LETTERS[press.code];
  if (degree !== undefined) return { kind: "degree", degree };
  return DEGREE_OTHER_KEYS[press.code] ?? null;
}

/** What a key asks the chords exercise to do (#161). */
export type ChordShortcut =
  | { kind: "answer"; index: number }
  | { kind: "play" }
  | { kind: "next" }
  | { kind: "compare" };

const CHORD_OTHER_KEYS: Record<string, ChordShortcut> = {
  KeyA: { kind: "play" },
  Space: { kind: "next" },
  Enter: { kind: "next" },
  NumpadEnter: { kind: "next" },
  KeyC: { kind: "compare" },
};

/**
 * The chords exercise's shortcut for a key press, or null: number keys 1
 * to 5 answer in the buttons' order, the others as on the interval page.
 */
export function chordShortcutFor(press: KeyPress): ChordShortcut | null {
  if (press.ctrlKey || press.metaKey || press.altKey || press.repeat) {
    return null;
  }
  const digit = /^(?:Digit|Numpad)([1-5])$/.exec(press.code)?.[1];
  if (digit) return { kind: "answer", index: Number(digit) - 1 };
  return CHORD_OTHER_KEYS[press.code] ?? null;
}

/** The controls shared by Chord progressions and Melodies. */
type SequenceControl =
  { kind: "back" } | { kind: "play" } | { kind: "next" } | { kind: "compare" };

export type ProgressionShortcut =
  { kind: "answer"; index: number } | SequenceControl;

const SEQUENCE_KEYS: Record<string, SequenceControl> = {
  Backspace: { kind: "back" },
  KeyA: { kind: "play" },
  Space: { kind: "next" },
  Enter: { kind: "next" },
  NumpadEnter: { kind: "next" },
  KeyC: { kind: "compare" },
};

/**
 * The chord-progressions exercise's shortcut for a key press, or null:
 * number keys 1 to 7 enter a chord in the buttons' order, Backspace takes
 * the last back, the others as on the interval page.
 */
export function progressionShortcutFor(
  press: KeyPress,
): ProgressionShortcut | null {
  if (press.ctrlKey || press.metaKey || press.altKey || press.repeat) {
    return null;
  }
  const digit = /^(?:Digit|Numpad)([1-7])$/.exec(press.code)?.[1];
  if (digit) return { kind: "answer", index: Number(digit) - 1 };
  return SEQUENCE_KEYS[press.code] ?? null;
}

/** Match the degree itself. Upper do stays on 8 even before la and ti. */
export function melodyShortcutFor(
  press: KeyPress,
): { kind: "degree"; degree: MelodyDegree } | SequenceControl | null {
  if (press.ctrlKey || press.metaKey || press.altKey || press.repeat) {
    return null;
  }
  const digit = /^(?:Digit|Numpad)([1-8])$/.exec(press.code)?.[1];
  const degree = MELODY_DEGREES.find((d) => String(d) === digit);
  if (degree !== undefined) return { kind: "degree", degree };
  return SEQUENCE_KEYS[press.code] ?? null;
}
