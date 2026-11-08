import type { IntervalQuestion } from "./intervals";

/** One note for the audio layer to play. Times are in seconds. */
export interface NoteEvent {
  /** Scientific pitch notation, e.g. "C4". */
  note: string;
  /** Start, relative to when playback begins. */
  time: number;
  duration: number;
}

/** How long each note sounds. */
export const NOTE_DURATION = 0.9;
/** Time from the start of one note to the start of the next. */
export const NOTE_SPACING = 1;

/**
 * A melodic interval: one note after the other. Ascending plays the lower
 * note first, descending the higher one.
 */
export function melodicEvents(question: IntervalQuestion): NoteEvent[] {
  const { root, top, direction } = question;
  const [first, second] = direction === "ascending" ? [root, top] : [top, root];
  return [
    { note: first, time: 0, duration: NOTE_DURATION },
    { note: second, time: NOTE_SPACING, duration: NOTE_DURATION },
  ];
}
