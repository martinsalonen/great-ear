import { Interval } from "tonal";
import { keyNote, midiOf, tonicNote, type Voicing } from "./degrees";
import {
  HOME,
  NUMERAL_INFO,
  keyChord,
  spelledTonic,
  type Numeral,
  type ProgressionQuestion,
} from "./progressions";
import type { NoteEvent } from "./schedule";
import { voiceLead, voiceNext } from "./voicing";

/**
 * What the chord-progressions exercise plays (#164). Times are in seconds
 * from the start of each playback.
 */

/**
 * From one chord to the next: 0.8 s, 75 beats a minute. The plan's pilot
 * setting was a second (#164); a little faster by ear.
 */
export const CHORD_SPACING = 0.8;
/**
 * How long a chord sounds: a little short of the next, so a chord struck
 * again is heard as struck again.
 */
export const CHORD_DURATION = 0.72;
/** The last chord of a phrase rings on (1.6 s at first, by ear). */
export const LAST_CHORD_DURATION = 1.2;
/** Four notes together, each softer than a single note. */
export const CHORD_VELOCITY = 0.5;
/** The silence between two phrases compared. */
export const PHRASE_GAP = 0.8;

/** A chord as it sounds: the bass, and the three notes above it. */
export interface Voiced {
  numeral: Numeral;
  bass: string;
  upper: readonly string[];
}

/**
 * What a playback plays, and when each chord starts, so the page can show
 * which one is sounding. `slot` is the chord's place in the question, if
 * it is one of the question's own; `label` says what's heard, where that
 * changes ("You chose").
 */
export interface Playback {
  events: NoteEvent[];
  chords: {
    start: number;
    numeral: Numeral;
    slot: number | null;
    label: string | null;
  }[];
}

/**
 * The bass: the root an octave below the chords, on the side of the
 * tonic's bass it's nearest, so it moves within a 6th: ii, iii and IV
 * above it, V, vi and vii° below; in minor ♭III and iv above, v, V, ♭VI
 * and ♭VII below.
 */
function bassOf(tonic: string, numeral: Numeral): string {
  const { interval } = NUMERAL_INFO[numeral];
  const above = Interval.semitones(interval) ?? 0;
  return keyNote(tonic, interval, above > 6 ? -2 : -1);
}

/**
 * Where the three upper notes stay: from a 4th below the tonic's note to
 * an octave and a major 3rd above it, the opening voicings' span with
 * room to move. The tonic's note is G3 to F♯4, so this is D3 to A♯5 at
 * the widest, inside the samples (C2 to C6) and above the bass.
 */
function upperRange(tonic: string): { low: number; high: number } {
  const home = midiOf(tonicNote(tonic));
  return { low: home - 5, high: home + 16 };
}

/**
 * The chords voiced in a key: the first as `voicing` says, or, after
 * `after` (a chord's upper notes), following on from it; then each from
 * the one before, as a pianist plays them.
 */
export function voiced(
  tonic: string,
  numerals: readonly Numeral[],
  voicing: Voicing,
  after?: readonly string[],
): Voiced[] {
  const chords = numerals.map(keyChord);
  let upper: string[][];
  if (after) {
    upper = [];
    let previous = after;
    for (const chord of chords) {
      const next = voiceNext(tonic, previous, chord, upperRange(tonic));
      upper.push(next);
      previous = next;
    }
  } else {
    upper = voiceLead(tonic, chords, voicing, upperRange(tonic));
  }
  return numerals.map((numeral, index) => ({
    numeral,
    bass: bassOf(tonic, numeral),
    upper: upper[index] ?? [],
  }));
}

/** The question's key, spelled as the key is (C♯ minor, not D♭). */
function keyOf(question: Pick<ProgressionQuestion, "mode" | "tonic">): string {
  return spelledTonic(question.mode, question.tonic);
}

/** The question's chords as they sound. */
export function questionVoicing(question: ProgressionQuestion): Voiced[] {
  return voiced(keyOf(question), question.chords, question.voicing);
}

function event(note: string, time: number, duration: number): NoteEvent {
  return {
    note,
    midi: midiOf(note),
    time,
    duration,
    velocity: CHORD_VELOCITY,
  };
}

/** One phrase of chords, `start` seconds in. */
interface Part {
  chords: readonly Voiced[];
  /** Each chord's slot in the question, if it is one. */
  slots?: readonly (number | null)[];
  /** What to show as the phrase starts. */
  label?: string;
}

/** Phrases one after another, a pause between them. */
function phrases(parts: readonly Part[]): Playback {
  const events: NoteEvent[] = [];
  const chords: Playback["chords"] = [];
  let time = 0;
  for (const part of parts) {
    part.chords.forEach((chord, index) => {
      const last = index === part.chords.length - 1;
      const start = time + index * CHORD_SPACING;
      const duration = last ? LAST_CHORD_DURATION : CHORD_DURATION;
      for (const note of [chord.bass, ...chord.upper]) {
        events.push(event(note, start, duration));
      }
      chords.push({
        start,
        numeral: chord.numeral,
        slot: part.slots?.[index] ?? null,
        label: index === 0 ? (part.label ?? null) : null,
      });
    });
    time +=
      (part.chords.length - 1) * CHORD_SPACING +
      LAST_CHORD_DURATION +
      PHRASE_GAP;
  }
  return { events, chords };
}

/**
 * The question: its chords, CHORD_SPACING apart. After an answer, Replay
 * says so: "The progression", against "Your answer".
 */
export function questionPlayback(
  question: ProgressionQuestion,
  label?: string,
): Playback {
  return phrases([
    {
      chords: questionVoicing(question),
      slots: question.chords.map((_, index) => index),
      ...(label !== undefined && { label }),
    },
  ]);
}

/**
 * One slot's chord alone: before an answer, the given home chord as the
 * question played it; after one, the chord the slot shows, which is the
 * one you named (#168), voiced as in "Your answer". Martin found the chord
 * before it, and your chord against the right one (#164's and #167's
 * reviews), confusing in use; Replay and "Your answer" compare whole
 * progressions instead.
 */
export function slotPlayback(
  question: ProgressionQuestion,
  slot: number,
  chosen?: readonly Numeral[],
): Playback {
  const chords = chosen
    ? voiced(
        keyOf(question),
        [question.chords[0] ?? HOME[question.mode], ...chosen],
        question.voicing,
      )
    : questionVoicing(question);
  const here = chords[slot];
  if (!here) return { events: [], chords: [] };
  return phrases([{ chords: [here], slots: [slot] }]);
}

/**
 * After an answer: the progression as you answered it, from the same
 * first chord, each chord lighting its slot, which shows your answer.
 */
export function answerPlayback(
  question: ProgressionQuestion,
  chosen: readonly Numeral[],
): Playback {
  const mine = voiced(
    keyOf(question),
    [question.chords[0] ?? HOME[question.mode], ...chosen],
    question.voicing,
  );
  return phrases([
    {
      chords: mine,
      slots: mine.map((_, index) => index),
      label: "Your answer",
    },
  ]);
}

/**
 * Tapping a numeral after an answer: just that chord, in the key, voiced
 * on from the home chord so it sits where the question's chords do.
 */
export function numeralPlayback(
  question: ProgressionQuestion,
  numeral: Numeral,
): Playback {
  const [home] = questionVoicing(question);
  const [chord] = voiced(
    keyOf(question),
    [numeral],
    question.voicing,
    home ? [...home.upper] : undefined,
  );
  if (!chord) return { events: [], chords: [] };
  return phrases([{ chords: [chord], label: NUMERAL_INFO[numeral].label }]);
}

/**
 * Short phrases in the question's key, a pause between: a new chord's
 * introduction in the course. Each chord is named as it sounds.
 */
export function phrasesPlayback(
  question: Pick<ProgressionQuestion, "mode" | "tonic" | "voicing">,
  groups: readonly (readonly Numeral[])[],
): Playback {
  const played = phrases(
    groups.map((numerals) => ({
      chords: voiced(keyOf(question), numerals, question.voicing),
    })),
  );
  return {
    ...played,
    chords: played.chords.map((chord) => ({
      ...chord,
      label: NUMERAL_INFO[chord.numeral].label,
    })),
  };
}

/** When a playback has finished sounding. */
export function endOf(playback: Playback): number {
  return Math.max(0, ...playback.events.map((e) => e.time + e.duration));
}
