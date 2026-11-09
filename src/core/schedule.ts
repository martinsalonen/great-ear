import { Note } from "tonal";
import type { IntervalQuestion } from "./intervals";

/** One note for the audio layer to play. Times are in seconds. */
export interface NoteEvent {
  /** Scientific pitch notation, spelled for the key, e.g. "E#5". */
  note: string;
  /**
   * The same pitch as a MIDI note number (middle C is 60). The audio layer
   * plays this, so it never has to parse spellings like E♯ or C♭.
   */
  midi: number;
  /** Start, relative to when playback begins. */
  time: number;
  duration: number;
  /**
   * How hard the note is struck, from 0 to 1, if not the piano's default.
   * Notes played together are struck softer, so the sum isn't louder.
   */
  velocity?: number;
}

/** How long each note sounds. */
export const NOTE_DURATION = 0.9;
/** Time from the start of one note to the start of the next. */
export const NOTE_SPACING = 1;

/** How long the two notes of a harmonic interval sound together. */
export const HARMONIC_DURATION = 1.5;

/** How hard each of two notes played together is struck. */
export const HARMONIC_VELOCITY = 0.7;

/**
 * A melodic interval: one note after the other. Ascending plays the lower
 * note first, descending the higher one.
 */
export function melodicEvents(question: IntervalQuestion): NoteEvent[] {
  const { root, top, direction } = question;
  const [first, second] = direction === "ascending" ? [root, top] : [top, root];
  return [
    { note: first, midi: midi(first), time: 0, duration: NOTE_DURATION },
    {
      note: second,
      midi: midi(second),
      time: NOTE_SPACING,
      duration: NOTE_DURATION,
    },
  ];
}

/**
 * A harmonic interval: both notes together, the lower one first in the
 * list, held a little longer than a melodic note, and struck a little
 * softer.
 */
export function harmonicEvents(question: IntervalQuestion): NoteEvent[] {
  return [question.root, question.top].map((note) => ({
    note,
    midi: midi(note),
    time: 0,
    duration: HARMONIC_DURATION,
    velocity: HARMONIC_VELOCITY,
  }));
}

/** The events for a question, however it's played. */
export function questionEvents(question: IntervalQuestion): NoteEvent[] {
  return question.direction === "harmonic"
    ? harmonicEvents(question)
    : melodicEvents(question);
}

function midi(note: string): number {
  const number = Note.midi(note);
  if (number === null) throw new RangeError(`not a note: ${note}`);
  return number;
}
