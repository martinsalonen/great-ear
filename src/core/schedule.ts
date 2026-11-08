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

/** A melodic interval: the lower note, then the higher one. */
export function melodicEvents(question: IntervalQuestion): NoteEvent[] {
  return [
    { note: question.root, time: 0, duration: NOTE_DURATION },
    { note: question.top, time: NOTE_SPACING, duration: NOTE_DURATION },
  ];
}
